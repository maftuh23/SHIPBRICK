import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { db } from "../db/index.js";
import {
  envVariables,
  pipelineLogs,
  pipelineRuns,
  projects,
  releaseSessions,
  signingCredentials,
  workflows,
  type ReleaseWizardData,
} from "../db/schema.js";
import { decryptSecret } from "../lib/crypto.js";
import { generateCicdFiles } from "../lib/generators.js";
import {
  commitFilesToGitLab,
  triggerGitLabPipeline,
  upsertGitLabCiVariables,
  type GitLabCiVariableInput,
} from "../lib/gitlab.js";
import {
  buildInitialStages,
  startSimulatedPipeline,
} from "../lib/simulator.js";
import { evaluateProjectPreflight } from "./projects.js";

export const releasesRouter = new Hono();

function bumpPatchVersion(version: string): string {
  const parts = version.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
  return version;
}

// GET /api/releases/project/:projectId
releasesRouter.get("/project/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const sessions = await db
    .select()
    .from(releaseSessions)
    .where(eq(releaseSessions.projectId, projectId))
    .orderBy(desc(releaseSessions.updatedAt))
    .limit(20);
  return c.json({ releaseSessions: sessions });
});

// POST /api/releases/project/:projectId — Start a brand-new 6-step Guided Release Wizard session
const createSessionSchema = z.object({
  workflowId: z.string().uuid().optional(),
});

releasesRouter.post(
  "/project/:projectId",
  zValidator("json", createSessionSchema),
  async (c) => {
    const projectId = c.req.param("projectId");
    const body = c.req.valid("json");

    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId));
    if (!project) return c.json({ error: "Project tidak ditemukan" }, 404);

    const projWorkflows = await db
      .select()
      .from(workflows)
      .where(eq(workflows.projectId, projectId))
      .orderBy(desc(workflows.isDefault), desc(workflows.createdAt));

    const selectedWorkflow =
      projWorkflows.find((w) => w.id === body.workflowId) || projWorkflows[0];
    if (!selectedWorkflow) {
      return c.json(
        { error: "Buat minimal satu Flutter Workflow sebelum memulai rilis." },
        400
      );
    }

    const platforms: ("android" | "ios")[] = [];
    if (selectedWorkflow.androidConfig.enabled) platforms.push("android");
    if (selectedWorkflow.iosConfig.enabled) platforms.push("ios");
    if (platforms.length === 0) platforms.push("android");

    const nextBuildNumber = project.lastBuildNumber + 1;
    const suggestedVersion = bumpPatchVersion(project.currentVersionName);
    const preflight = await evaluateProjectPreflight(projectId, platforms);

    const wizardData: ReleaseWizardData = {
      platforms,
      workflowId: selectedWorkflow.id,
      branch: selectedWorkflow.triggerBranch || project.gitlabDefaultBranch,
      flavor: selectedWorkflow.flutterConfig.flavor || "",
      versionName: suggestedVersion,
      buildNumber: nextBuildNumber,
      androidTrack: selectedWorkflow.androidConfig.playTrack,
      androidRolloutPercentage: selectedWorkflow.androidConfig.rolloutPercentage,
      androidReleaseStatus: selectedWorkflow.androidConfig.releaseStatus,
      iosDistributionTarget: selectedWorkflow.iosConfig.distributionTarget,
      iosAutoSubmitReview: selectedWorkflow.iosConfig.autoSubmitForReview,
      releaseNotesId: `Rilis v${suggestedVersion} (Build ${nextBuildNumber}) — Pembaruan fitur dan peningkatan performa.`,
      releaseNotesEn: `Release v${suggestedVersion} (Build ${nextBuildNumber}) — New improvements and stability fixes.`,
      preflightPassed: preflight.allRequiredPassed,
      preflightChecks: preflight.checks,
      flutterVersion:
        selectedWorkflow.flutterConfig.flutterVersion || project.flutterVersion,
      entrypoint: selectedWorkflow.flutterConfig.entrypoint || "lib/main.dart",
      obfuscate: selectedWorkflow.flutterConfig.obfuscate,
      runAnalyze: selectedWorkflow.flutterConfig.runFlutterAnalyze,
      runTests: selectedWorkflow.flutterConfig.runFlutterTest,
      runBuildRunner: selectedWorkflow.flutterConfig.runBuildRunner,
      extraDartDefines: { ...selectedWorkflow.flutterConfig.dartDefines },
      reviewedFiles: false,
      executionMode: project.gitlabConnected ? "gitlab_live" : "simulation",
      syncVariablesToGitlab: true,
      commitPipelineFilesToGitlab: true,
      commitMessage: `ci(shipbrick): publish Flutter v${suggestedVersion}+${nextBuildNumber} (${platforms.join("+")})`,
    };

    const [created] = await db
      .insert(releaseSessions)
      .values({
        projectId,
        workflowId: selectedWorkflow.id,
        currentStep: 1,
        status: "draft",
        wizardData,
      })
      .returning();

    return c.json({ releaseSession: created }, 201);
  }
);

// GET /api/releases/:id — Fetch session + fresh preflight + fresh generated CI/CD files
releasesRouter.get("/:id", async (c) => {
  const id = c.req.param("id");
  const [session] = await db
    .select()
    .from(releaseSessions)
    .where(eq(releaseSessions.id, id));
  if (!session) return c.json({ error: "Sesi rilis tidak ditemukan" }, 404);

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, session.projectId));
  if (!project) return c.json({ error: "Project tidak ditemukan" }, 404);

  const projWorkflows = await db
    .select()
    .from(workflows)
    .where(eq(workflows.projectId, project.id));
  const wf =
    projWorkflows.find((w) => w.id === session.wizardData.workflowId) ||
    projWorkflows[0];

  const [preflight, creds, vars] = await Promise.all([
    evaluateProjectPreflight(project.id, session.wizardData.platforms),
    db
      .select()
      .from(signingCredentials)
      .where(eq(signingCredentials.projectId, project.id)),
    db
      .select()
      .from(envVariables)
      .where(eq(envVariables.projectId, project.id)),
  ]);

  const iosProfile = creds.find((cr) => cr.kind === "ios_provisioning_profile");

  const generatedFiles = wf
    ? generateCicdFiles({
        project,
        flutter: {
          ...wf.flutterConfig,
          flutterVersion: session.wizardData.flutterVersion,
          entrypoint: session.wizardData.entrypoint,
          flavor: session.wizardData.flavor,
          obfuscate: session.wizardData.obfuscate,
          runFlutterAnalyze: session.wizardData.runAnalyze,
          runFlutterTest: session.wizardData.runTests,
          runBuildRunner: session.wizardData.runBuildRunner,
          dartDefines: session.wizardData.extraDartDefines || {},
        },
        android: {
          ...wf.androidConfig,
          enabled: session.wizardData.platforms.includes("android"),
          playTrack: session.wizardData.androidTrack,
          rolloutPercentage: session.wizardData.androidRolloutPercentage,
          releaseStatus: session.wizardData.androidReleaseStatus,
        },
        ios: {
          ...wf.iosConfig,
          enabled: session.wizardData.platforms.includes("ios"),
          distributionTarget: session.wizardData.iosDistributionTarget,
          autoSubmitForReview: session.wizardData.iosAutoSubmitReview,
        },
        release: {
          platforms: session.wizardData.platforms,
          branch: session.wizardData.branch,
          flavor: session.wizardData.flavor,
          versionName: session.wizardData.versionName,
          buildNumber: session.wizardData.buildNumber,
          androidTrack: session.wizardData.androidTrack,
          androidRolloutPercentage: session.wizardData.androidRolloutPercentage,
          androidReleaseStatus: session.wizardData.androidReleaseStatus,
          iosDistributionTarget: session.wizardData.iosDistributionTarget,
          iosAutoSubmitReview: session.wizardData.iosAutoSubmitReview,
          releaseNotesId: session.wizardData.releaseNotesId,
          releaseNotesEn: session.wizardData.releaseNotesEn,
          extraDartDefines: session.wizardData.extraDartDefines,
        },
        envVars: vars.map((v) => ({
          key: v.key,
          isDartDefine: v.isDartDefine,
          isSecret: v.isSecret,
        })),
        provisioningProfileName: iosProfile?.metadata.profileName,
      })
    : [];

  return c.json({
    releaseSession: {
      ...session,
      wizardData: {
        ...session.wizardData,
        preflightPassed: preflight.allRequiredPassed,
        preflightChecks: preflight.checks,
      },
    },
    preflight,
    generatedFiles,
  });
});

// PATCH /api/releases/:id — Save wizard progress step-by-step
const patchSessionSchema = z.object({
  currentStep: z.number().int().min(1).max(6).optional(),
  wizardData: z.record(z.unknown()).optional(),
});

releasesRouter.patch(
  "/:id",
  zValidator("json", patchSessionSchema),
  async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const [existing] = await db
      .select()
      .from(releaseSessions)
      .where(eq(releaseSessions.id, id));
    if (!existing) return c.json({ error: "Sesi rilis tidak ditemukan" }, 404);

    const mergedData: ReleaseWizardData = {
      ...existing.wizardData,
      ...(body.wizardData as Partial<ReleaseWizardData>),
    };

    const preflight = await evaluateProjectPreflight(
      existing.projectId,
      mergedData.platforms
    );
    mergedData.preflightPassed = preflight.allRequiredPassed;
    mergedData.preflightChecks = preflight.checks;

    const [updated] = await db
      .update(releaseSessions)
      .set({
        currentStep: body.currentStep ?? existing.currentStep,
        workflowId: mergedData.workflowId || existing.workflowId,
        wizardData: mergedData,
        updatedAt: new Date(),
      })
      .where(eq(releaseSessions.id, id))
      .returning();

    return c.json({ releaseSession: updated, preflight });
  }
);

// POST /api/releases/:id/launch — Step 5 -> Step 6: Sync GitLab + Trigger Real or Simulated Pipeline!
releasesRouter.post("/:id/launch", async (c) => {
  const id = c.req.param("id");
  const [session] = await db
    .select()
    .from(releaseSessions)
    .where(eq(releaseSessions.id, id));
  if (!session) return c.json({ error: "Sesi rilis tidak ditemukan" }, 404);

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, session.projectId));
  if (!project) return c.json({ error: "Project tidak ditemukan" }, 404);

  const projWorkflows = await db
    .select()
    .from(workflows)
    .where(eq(workflows.projectId, project.id));
  const wf =
    projWorkflows.find((w) => w.id === session.wizardData.workflowId) ||
    projWorkflows[0];
  if (!wf) return c.json({ error: "Workflow tidak ditemukan" }, 404);

  const [creds, vars] = await Promise.all([
    db
      .select()
      .from(signingCredentials)
      .where(eq(signingCredentials.projectId, project.id)),
    db
      .select()
      .from(envVariables)
      .where(eq(envVariables.projectId, project.id)),
  ]);

  const wd = session.wizardData;

  // Next run number
  const [{ maxRun }] = await db
    .select({
      maxRun: sql<number>`COALESCE(MAX(${pipelineRuns.runNumber}), 0)`,
    })
    .from(pipelineRuns)
    .where(eq(pipelineRuns.projectId, project.id));
  const runNumber = Math.max(Number(maxRun) + 1, wd.buildNumber);

  const initialStages = buildInitialStages(wd.platforms, project.projectType || "flutter");

  // Branch A: REAL GitLab CI/CD Live Launch
  if (wd.executionMode === "gitlab_live") {
    if (!project.gitlabProjectId || !project.gitlabAccessTokenEnc) {
      return c.json(
        {
          error:
            "GitLab belum terhubung. Lengkapi GitLab Project ID & Access Token atau gunakan Simulation Mode untuk dry-run.",
        },
        400
      );
    }

    const gitlabCfg = {
      host: project.gitlabHost,
      projectId: project.gitlabProjectId,
      accessToken: decryptSecret(project.gitlabAccessTokenEnc),
    };

    const syncReport: string[] = [];

    // 1. Push encrypted signing credentials & env vars as GitLab CI/CD Variables
    if (wd.syncVariablesToGitlab) {
      const ciVars: GitLabCiVariableInput[] = [];
      for (const cred of creds) {
        const raw = JSON.parse(decryptSecret(cred.encryptedPayload)) as Record<
          string,
          string
        >;
        if (cred.kind === "android_keystore") {
          ciVars.push(
            { key: "ANDROID_KEYSTORE_BASE64", value: raw.keystoreBase64 || "", masked: false },
            { key: "ANDROID_KEYSTORE_PASSWORD", value: raw.storePassword || "", masked: true },
            { key: "ANDROID_KEY_ALIAS", value: raw.keyAlias || "", masked: false },
            { key: "ANDROID_KEY_PASSWORD", value: raw.keyPassword || "", masked: true }
          );
        } else if (cred.kind === "google_play_service_account") {
          ciVars.push({
            key: "GOOGLE_PLAY_JSON_BASE64",
            value: Buffer.from(raw.serviceAccountJson || "", "utf8").toString("base64"),
            masked: false,
          });
        } else if (cred.kind === "apple_app_store_connect_api") {
          ciVars.push(
            { key: "ASC_KEY_ID", value: raw.keyId || "", masked: false },
            { key: "ASC_ISSUER_ID", value: raw.issuerId || "", masked: false },
            {
              key: "ASC_KEY_CONTENT_BASE64",
              value: Buffer.from(raw.p8Content || "", "utf8").toString("base64"),
              masked: false,
            }
          );
        } else if (cred.kind === "ios_distribution_cert") {
          ciVars.push(
            { key: "IOS_CERT_P12_BASE64", value: raw.p12Base64 || "", masked: false },
            { key: "IOS_CERT_PASSWORD", value: raw.p12Password || "", masked: true },
            {
              key: "MACOS_KEYCHAIN_PASSWORD",
              value: crypto.randomBytes(16).toString("hex"),
              masked: true,
            }
          );
        } else if (cred.kind === "ios_provisioning_profile") {
          ciVars.push({
            key: "IOS_PROVISION_PROFILE_BASE64",
            value: raw.profileBase64 || "",
            masked: false,
          });
        }
      }

      for (const ev of vars) {
        ciVars.push({
          key: ev.key,
          value: decryptSecret(ev.valueEnc),
          masked: ev.isSecret,
        });
      }

      const varSync = await upsertGitLabCiVariables(gitlabCfg, ciVars);
      syncReport.push(
        `Synced ${varSync.synced.length} CI variables to GitLab (${varSync.errors.length} errors).`
      );
    }

    // 2. Generate & commit .gitlab-ci.yml + Fastfiles + ExportOptions.plist + changelogs
    const iosProfile = creds.find((cr) => cr.kind === "ios_provisioning_profile");
    const files = generateCicdFiles({
      project,
      flutter: {
        ...wf.flutterConfig,
        flutterVersion: wd.flutterVersion,
        entrypoint: wd.entrypoint,
        flavor: wd.flavor,
        obfuscate: wd.obfuscate,
        runFlutterAnalyze: wd.runAnalyze,
        runFlutterTest: wd.runTests,
        runBuildRunner: wd.runBuildRunner,
        dartDefines: wd.extraDartDefines || {},
      },
      android: {
        ...wf.androidConfig,
        enabled: wd.platforms.includes("android"),
        playTrack: wd.androidTrack,
        rolloutPercentage: wd.androidRolloutPercentage,
        releaseStatus: wd.androidReleaseStatus,
      },
      ios: {
        ...wf.iosConfig,
        enabled: wd.platforms.includes("ios"),
        distributionTarget: wd.iosDistributionTarget,
        autoSubmitForReview: wd.iosAutoSubmitReview,
      },
      release: {
        platforms: wd.platforms,
        branch: wd.branch,
        flavor: wd.flavor,
        versionName: wd.versionName,
        buildNumber: wd.buildNumber,
        androidTrack: wd.androidTrack,
        androidRolloutPercentage: wd.androidRolloutPercentage,
        androidReleaseStatus: wd.androidReleaseStatus,
        iosDistributionTarget: wd.iosDistributionTarget,
        iosAutoSubmitReview: wd.iosAutoSubmitReview,
        releaseNotesId: wd.releaseNotesId,
        releaseNotesEn: wd.releaseNotesEn,
        extraDartDefines: wd.extraDartDefines,
      },
      envVars: vars.map((v) => ({
        key: v.key,
        isDartDefine: v.isDartDefine,
        isSecret: v.isSecret,
      })),
      provisioningProfileName: iosProfile?.metadata.profileName,
    });

    if (wd.commitPipelineFilesToGitlab) {
      const commitRes = await commitFilesToGitLab(
        gitlabCfg,
        wd.branch,
        wd.commitMessage || `ci(shipbrick): release v${wd.versionName}+${wd.buildNumber}`,
        files
      );
      if (!commitRes.ok) {
        return c.json({ error: commitRes.error }, 502);
      }
      syncReport.push(
        `Committed ${files.length} CI/CD files to branch '${wd.branch}' (SHA ${commitRes.commitSha?.slice(0, 8)}).`
      );
    }

    // 3. Trigger GitLab Pipeline
    const triggerRes = await triggerGitLabPipeline(gitlabCfg, wd.branch, [
      { key: "APP_VERSION_NAME", value: wd.versionName },
      { key: "APP_BUILD_NUMBER", value: String(wd.buildNumber) },
      { key: "ANDROID_PLAY_TRACK", value: wd.androidTrack },
      { key: "IOS_DISTRIBUTION_TARGET", value: wd.iosDistributionTarget },
    ]);

    if (!triggerRes.ok) {
      return c.json({ error: triggerRes.error }, 502);
    }

    const [run] = await db
      .insert(pipelineRuns)
      .values({
        projectId: project.id,
        workflowId: wf.id,
        releaseSessionId: session.id,
        runNumber,
        executionMode: "gitlab_live",
        status: "running",
        branch: wd.branch,
        flavor: wd.flavor,
        versionName: wd.versionName,
        buildNumber: wd.buildNumber,
        platforms: wd.platforms,
        androidTrack: wd.androidTrack,
        iosTarget: wd.iosDistributionTarget,
        gitlabPipelineId: triggerRes.pipelineId,
        gitlabPipelineUrl: triggerRes.webUrl || "",
        stages: initialStages,
        releaseNotesId: wd.releaseNotesId,
        releaseNotesEn: wd.releaseNotesEn,
      })
      .returning();

    await db.insert(pipelineLogs).values([
      {
        pipelineRunId: run.id,
        seq: 1,
        stageId: "prepare",
        level: "success",
        message: `[GitLab Live] ${syncReport.join(" ")}`,
      },
      {
        pipelineRunId: run.id,
        seq: 2,
        stageId: "prepare",
        level: "info",
        message: `[GitLab Live] Pipeline #${triggerRes.pipelineId} triggered at ${triggerRes.webUrl}`,
      },
    ]);

    await db
      .update(releaseSessions)
      .set({
        currentStep: 6,
        status: "running",
        pipelineRunId: run.id,
        updatedAt: new Date(),
      })
      .where(eq(releaseSessions.id, session.id));

    return c.json({ pipelineRun: run, syncReport }, 201);
  }

  // Branch B: Built-in Live Dry-Run / Simulation Runner
  const [run] = await db
    .insert(pipelineRuns)
    .values({
      projectId: project.id,
      workflowId: wf.id,
      releaseSessionId: session.id,
      runNumber,
      executionMode: "simulation",
      status: "queued",
      branch: wd.branch,
      flavor: wd.flavor,
      versionName: wd.versionName,
      buildNumber: wd.buildNumber,
      platforms: wd.platforms,
      androidTrack: wd.androidTrack,
      iosTarget: wd.iosDistributionTarget,
      stages: initialStages,
      releaseNotesId: wd.releaseNotesId,
      releaseNotesEn: wd.releaseNotesEn,
    })
    .returning();

  await db
    .update(releaseSessions)
    .set({
      currentStep: 6,
      status: "running",
      pipelineRunId: run.id,
      updatedAt: new Date(),
    })
    .where(eq(releaseSessions.id, session.id));

  const keystore = creds.find((cr) => cr.kind === "android_keystore");
  const playSa = creds.find((cr) => cr.kind === "google_play_service_account");
  const asc = creds.find((cr) => cr.kind === "apple_app_store_connect_api");
  const iosProf = creds.find((cr) => cr.kind === "ios_provisioning_profile");

  startSimulatedPipeline({
    runId: run.id,
    projectId: project.id,
    releaseSessionId: session.id,
    projectName: project.name,
    projectSlug: project.slug,
    projectType: project.projectType || "flutter",
    androidPackageName: project.androidPackageName,
    iosBundleId: project.iosBundleId,
    flutterVersion: wd.flutterVersion,
    branch: wd.branch,
    flavor: wd.flavor,
    versionName: wd.versionName,
    buildNumber: wd.buildNumber,
    platforms: wd.platforms,
    androidTrack: wd.androidTrack,
    androidRollout: wd.androidRolloutPercentage,
    iosTarget: wd.iosDistributionTarget,
    iosAutoSubmit: wd.iosAutoSubmitReview,
    obfuscate: wd.obfuscate,
    runAnalyze: wd.runAnalyze,
    runTests: wd.runTests,
    runBuildRunner: wd.runBuildRunner,
    keystoreLabel: keystore?.label || "Demo Upload Keystore",
    playServiceAccountEmail:
      playSa?.metadata.clientEmail || "fastlane-deploy@demo-play.iam.gserviceaccount.com",
    ascKeyId: asc?.metadata.keyId || "DEMO8KEYID",
    iosProfileName:
      iosProf?.metadata.profileName || `${project.slug}_AppStore`,
  });

  return c.json({ pipelineRun: run }, 201);
});
