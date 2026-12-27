import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  envVariables,
  gitConnections,
  pipelineRuns,
  projects,
  releaseSessions,
  signingCredentials,
  workflows,
} from "../db/schema.js";
import { decryptSecret, encryptSecret, maskSecret } from "../lib/crypto.js";
import { inspectLocalFlutterProject } from "../lib/flutterInspector.js";
import { testGitHubConnection } from "../lib/github.js";
import { testGitLabConnection } from "../lib/gitlab.js";

export const projectsRouter = new Hono();

export interface PreflightCheckItem {
  id: string;
  platform: "android" | "ios" | "gitlab";
  title: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export async function evaluateProjectPreflight(
  projectId: string,
  targetPlatforms: ("android" | "ios")[] = ["android", "ios"]
): Promise<{
  checks: PreflightCheckItem[];
  androidReady: boolean;
  iosReady: boolean;
  gitlabReady: boolean;
  allRequiredPassed: boolean;
}> {
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!project) {
    return {
      checks: [],
      androidReady: false,
      iosReady: false,
      gitlabReady: false,
      allRequiredPassed: false,
    };
  }

  const creds = await db
    .select()
    .from(signingCredentials)
    .where(eq(signingCredentials.projectId, projectId));

  const byKind = new Map(creds.map((c) => [c.kind, c]));
  const checks: PreflightCheckItem[] = [];

  // Android checks
  const hasPkg = Boolean(project.androidPackageName?.includes("."));
  const keystore = byKind.get("android_keystore");
  const playJson = byKind.get("google_play_service_account");

  if (targetPlatforms.includes("android")) {
    checks.push({
      id: "android_package",
      platform: "android",
      title: "Android Application ID",
      status: hasPkg ? "pass" : "fail",
      detail: hasPkg
        ? `Package terkonfigurasi: ${project.androidPackageName}`
        : "Android Application ID (contoh: com.company.app) belum valid.",
    });
    checks.push({
      id: "android_keystore",
      platform: "android",
      title: "Android Upload Keystore (.jks)",
      status: keystore ? "pass" : "fail",
      detail: keystore
        ? `${keystore.label} · Alias: ${keystore.metadata.keyAlias || "-"} (${keystore.fingerprint})`
        : "Upload file .jks / .keystore + alias & password di Signing Vault.",
    });
    checks.push({
      id: "google_play_json",
      platform: "android",
      title: "Google Play Service Account JSON",
      status: playJson ? "pass" : "fail",
      detail: playJson
        ? `${playJson.metadata.clientEmail || playJson.label}`
        : "Upload JSON Service Account dari Google Cloud / Play Console API Access.",
    });
  }

  // iOS checks
  const hasBundle = Boolean(project.iosBundleId?.includes("."));
  const hasTeam = Boolean(project.appleTeamId?.trim().length >= 8);
  const ascApi = byKind.get("apple_app_store_connect_api");
  const iosCert = byKind.get("ios_distribution_cert");
  const iosProfile = byKind.get("ios_provisioning_profile");

  if (targetPlatforms.includes("ios")) {
    checks.push({
      id: "ios_bundle_team",
      platform: "ios",
      title: "iOS Bundle ID & Apple Team ID",
      status: hasBundle && hasTeam ? "pass" : hasBundle ? "warn" : "fail",
      detail:
        hasBundle && hasTeam
          ? `Bundle: ${project.iosBundleId} · Team ID: ${project.appleTeamId}`
          : hasBundle
            ? `Bundle: ${project.iosBundleId} — Apple Team ID (10 karakter) belum diisi.`
            : "iOS Bundle ID dan Apple Team ID belum dikonfigurasi.",
    });
    checks.push({
      id: "apple_asc_api",
      platform: "ios",
      title: "App Store Connect API Key (.p8)",
      status: ascApi ? "pass" : "fail",
      detail: ascApi
        ? `Key ID: ${ascApi.metadata.keyId || "-"} · Issuer: ${(ascApi.metadata.issuerId || "").slice(0, 14)}…`
        : "Upload AuthKey_*.p8, Key ID, & Issuer ID dari App Store Connect.",
    });
    checks.push({
      id: "ios_cert_p12",
      platform: "ios",
      title: "Apple Distribution Certificate (.p12)",
      status: iosCert ? "pass" : "fail",
      detail: iosCert
        ? `${iosCert.label} (${iosCert.fileName})`
        : "Upload sertifikat Apple Distribution .p12 + passwordnya.",
    });
    checks.push({
      id: "ios_profile",
      platform: "ios",
      title: "App Store Provisioning Profile (.mobileprovision)",
      status: iosProfile ? "pass" : "fail",
      detail: iosProfile
        ? `${iosProfile.metadata.profileName || iosProfile.label}`
        : "Upload .mobileprovision untuk distribusi App Store / TestFlight.",
    });
  }

  // Git Provider checks (GitLab or GitHub)
  const providerLabel = project.gitProvider === "github" ? "GitHub Actions" : "GitLab CI/CD";
  const gitlabReady = Boolean(
    project.gitlabProjectId && (project.gitlabAccessTokenEnc || project.gitConnectionId)
  );
  checks.push({
    id: "gitlab_repo",
    platform: "gitlab",
    title: `Koneksi Repository ${providerLabel}`,
    status: project.gitlabConnected ? "pass" : gitlabReady ? "warn" : "warn",
    detail: project.gitlabConnected
      ? `Terhubung ke ${project.gitlabHost}/${project.gitlabProjectId} (branch ${project.gitlabDefaultBranch})`
      : `Belum terhubung ke ${providerLabel} live — tetap bisa menggunakan Simulation Mode atau hubungkan akun lewat Git Plugins (OAuth).`,
  });

  const androidReady = Boolean(hasPkg && keystore && playJson);
  const iosReady = Boolean(hasBundle && hasTeam && ascApi && iosCert && iosProfile);
  const requiredPlatformChecks = checks.filter(
    (c) => c.platform !== "gitlab" && c.status === "fail"
  );

  return {
    checks,
    androidReady,
    iosReady,
    gitlabReady: project.gitlabConnected,
    allRequiredPassed: requiredPlatformChecks.length === 0,
  };
}

function sanitizeProject(p: typeof projects.$inferSelect) {
  const { gitlabAccessTokenEnc, ...rest } = p;
  return {
    ...rest,
    hasGitlabToken: Boolean(gitlabAccessTokenEnc),
  };
}

function toSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || `flutter-app-${Date.now()}`
  );
}

const projectBaseSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(400).optional().default(""),
  projectType: z.enum(["flutter", "kotlin", "java"]).optional().default("flutter"),
  flutterVersion: z.string().min(2).max(40).optional().default("3.29.0"),
  flutterChannel: z.enum(["stable", "beta"]).optional().default("stable"),
  targetPlatforms: z
    .array(z.enum(["android", "ios"]))
    .min(1, "Pilih minimal satu target store (Play Store atau App Store)")
    .optional()
    .default(["android", "ios"]),
  androidPackageName: z.string().max(150).optional().default(""),
  iosBundleId: z.string().max(150).optional().default(""),
  appleTeamId: z.string().max(30).optional().default(""),
  currentVersionName: z.string().min(1).max(30).optional().default("1.0.0"),
  lastBuildNumber: z.number().int().min(1).optional().default(1),
  gitProvider: z.enum(["gitlab", "github"]).optional().default("gitlab"),
  gitConnectionId: z.string().uuid().nullable().optional(),
  gitlabHost: z.string().url().optional().default("https://gitlab.com"),
  gitlabProjectId: z.string().max(200).optional().default(""),
  gitlabRepoUrl: z.string().max(300).optional().default(""),
  gitlabDefaultBranch: z.string().min(1).max(80).optional().default("main"),
  gitlabAccessToken: z.string().optional().default(""),
  gitlabRunnerTagAndroid: z.string().max(80).optional().default("docker"),
  gitlabRunnerTagIos: z
    .string()
    .max(80)
    .optional()
    .default("saas-macos-medium-m1"),
});

const createProjectSchema = projectBaseSchema.superRefine((data, ctx) => {
  if (
    data.targetPlatforms.includes("android") &&
    data.androidPackageName.trim().length < 3
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["androidPackageName"],
      message: "Android Application ID wajib diisi untuk target Play Store",
    });
  }
  if (
    data.targetPlatforms.includes("ios") &&
    data.iosBundleId.trim().length < 3
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["iosBundleId"],
      message: "iOS Bundle Identifier wajib diisi untuk target App Store",
    });
  }
});

// GET /api/projects
projectsRouter.get("/", async (c) => {
  const allProjects = await db
    .select()
    .from(projects)
    .orderBy(desc(projects.updatedAt));

  const enriched = await Promise.all(
    allProjects.map(async (proj) => {
      const targetPlatforms =
        proj.targetPlatforms?.length ? proj.targetPlatforms : (["android", "ios"] as ("android" | "ios")[]);
      const [projWorkflows, preflight, latestRuns] = await Promise.all([
        db.select().from(workflows).where(eq(workflows.projectId, proj.id)),
        evaluateProjectPreflight(proj.id, targetPlatforms),
        db
          .select()
          .from(pipelineRuns)
          .where(eq(pipelineRuns.projectId, proj.id))
          .orderBy(desc(pipelineRuns.startedAt))
          .limit(1),
      ]);
      return {
        ...sanitizeProject(proj),
        targetPlatforms,
        workflowCount: projWorkflows.length,
        androidReady: preflight.androidReady,
        iosReady: preflight.iosReady,
        latestRun: latestRuns[0] ?? null,
      };
    })
  );

  return c.json({ projects: enriched });
});

// POST /api/projects
projectsRouter.post(
  "/",
  zValidator("json", createProjectSchema),
  async (c) => {
    const body = c.req.valid("json");
    let slug = toSlug(body.name);
    const existing = await db
      .select()
      .from(projects)
      .where(eq(projects.slug, slug));
    if (existing.length > 0) {
      slug = `${slug}-${Math.floor(100 + Math.random() * 900)}`;
    }

    let tokenEnc = body.gitlabAccessToken
      ? encryptSecret(body.gitlabAccessToken)
      : "";
    let tokenHint = body.gitlabAccessToken
      ? maskSecret(body.gitlabAccessToken)
      : "";
    let linkedConnectionId: string | null = body.gitConnectionId ?? null;
    let resolvedHost =
      body.gitlabHost ||
      (body.gitProvider === "github"
        ? "https://github.com"
        : "https://gitlab.com");
    let connectedViaPlugin = false;

    if (linkedConnectionId) {
      const [conn] = await db
        .select()
        .from(gitConnections)
        .where(eq(gitConnections.id, linkedConnectionId));
      if (conn) {
        if (!tokenEnc) {
          tokenEnc = conn.accessTokenEnc;
          tokenHint = conn.tokenHint || `OAuth @${conn.accountUsername}`;
        }
        resolvedHost = conn.host || resolvedHost;
        connectedViaPlugin = Boolean(body.gitlabProjectId);
      } else {
        linkedConnectionId = null;
      }
    }

    const projectType = body.projectType || "flutter";
    const gitProvider = body.gitProvider || "gitlab";
    const targetPlatforms = Array.from(new Set(body.targetPlatforms));
    const hasAndroid = targetPlatforms.includes("android");
    const hasIos = targetPlatforms.includes("ios");

    const [created] = await db
      .insert(projects)
      .values({
        name: body.name,
        slug,
        description: body.description,
        projectType,
        flutterVersion: body.flutterVersion,
        flutterChannel: body.flutterChannel,
        targetPlatforms,
        androidPackageName: hasAndroid ? body.androidPackageName.trim() : "",
        iosBundleId: hasIos ? body.iosBundleId.trim() : "",
        appleTeamId: hasIos ? body.appleTeamId.trim() : "",
        currentVersionName: body.currentVersionName,
        lastBuildNumber: body.lastBuildNumber,
        gitProvider,
        gitConnectionId: linkedConnectionId,
        gitlabHost: resolvedHost,
        gitlabProjectId: body.gitlabProjectId,
        gitlabRepoUrl:
          body.gitlabRepoUrl ||
          (body.gitlabProjectId
            ? `${resolvedHost.replace(/\/+$/, "")}/${body.gitlabProjectId}`
            : ""),
        gitlabDefaultBranch: body.gitlabDefaultBranch,
        gitlabAccessTokenEnc: tokenEnc,
        gitlabTokenHint: tokenHint,
        gitlabConnected: connectedViaPlugin,
        gitlabRunnerTagAndroid: body.gitlabRunnerTagAndroid,
        gitlabRunnerTagIos: body.gitlabRunnerTagIos,
      })
      .returning();

    const stackLabel =
      projectType === "kotlin"
        ? "Android Kotlin (Gradle)"
        : projectType === "java"
          ? "Android Java (Gradle)"
          : "Flutter";

    const defaultWorkflowDesc =
      hasAndroid && hasIos
        ? `Workflow default untuk build ${stackLabel} release & publish otomatis ke Google Play Store dan Apple App Store.`
        : hasAndroid
          ? `Workflow default untuk build ${stackLabel} release & publish otomatis ke Google Play Store (Android).`
          : `Workflow default untuk build ${stackLabel} release & publish otomatis ke Apple App Store / TestFlight (iOS).`;

    // Auto-create default Production workflow aligned with selected stack & target platforms
    await db.insert(workflows).values({
      projectId: created.id,
      name: "Production Store Release",
      description: defaultWorkflowDesc,
      isDefault: true,
      triggerBranch: body.gitlabDefaultBranch,
      autoTriggerOnPush: false,
      autoTriggerOnTag: true,
      tagPattern: "v*",
      flutterConfig: {
        flutterVersion: body.flutterVersion,
        flutterChannel: body.flutterChannel,
        entrypoint:
          projectType === "flutter"
            ? "lib/main.dart"
            : "app/src/main/java",
        flavor: "",
        buildMode: "release",
        obfuscate: true,
        splitDebugInfoPath:
          projectType === "flutter"
            ? "build/app/outputs/symbols"
            : "app/build/outputs/mapping/release",
        treeShakeIcons: true,
        runPubGet: projectType === "flutter",
        runBuildRunner: false,
        runGenL10n: false,
        runFlutterAnalyze: true,
        runFlutterTest: true,
        additionalBuildArgs: "",
        preBuildScript: "",
        postBuildScript: "",
        dartDefines: { APP_ENV: "production" },
        versionStrategy: "auto_increment",
      },
      androidConfig: {
        enabled: hasAndroid,
        outputFormat: "aab",
        buildType: "release",
        playTrack: "internal",
        releaseStatus: "completed",
        rolloutPercentage: 100,
        uploadMappingFile: true,
        uploadMetadata: true,
        signingKeystoreName: "upload-keystore.jks",
      },
      iosConfig: {
        enabled: hasIos,
        xcodeVersion: "16.2",
        exportMethod: "app-store-connect",
        signingMethod: "manual_certs",
        matchGitUrl: "",
        distributionTarget: "testflight_internal",
        testflightGroups: ["Internal QA"],
        autoSubmitForReview: false,
        phasedRelease: true,
        podRepoUpdate: true,
        provisioningProfileName: "",
      },
    });

    return c.json({ project: sanitizeProject(created) }, 201);
  }
);

// POST /api/projects/inspect-local
const inspectLocalSchema = z.object({
  directoryPath: z.string().min(1, "Path folder project Flutter wajib diisi"),
});

projectsRouter.post(
  "/inspect-local",
  zValidator("json", inspectLocalSchema),
  async (c) => {
    const { directoryPath } = c.req.valid("json");
    try {
      const inspection = await inspectLocalFlutterProject(directoryPath);
      return c.json({ inspection });
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Gagal membaca folder project Flutter lokal.",
        },
        400
      );
    }
  }
);

// GET /api/projects/:id
projectsRouter.get("/:id", async (c) => {
  const id = c.req.param("id");
  const [proj] = await db.select().from(projects).where(eq(projects.id, id));
  if (!proj) return c.json({ error: "Project tidak ditemukan" }, 404);

  const [projWorkflows, creds, vars, runs, sessions, preflight] =
    await Promise.all([
      db
        .select()
        .from(workflows)
        .where(eq(workflows.projectId, id))
        .orderBy(desc(workflows.isDefault), desc(workflows.createdAt)),
      db
        .select({
          id: signingCredentials.id,
          projectId: signingCredentials.projectId,
          platform: signingCredentials.platform,
          kind: signingCredentials.kind,
          label: signingCredentials.label,
          fileName: signingCredentials.fileName,
          metadata: signingCredentials.metadata,
          fingerprint: signingCredentials.fingerprint,
          isValid: signingCredentials.isValid,
          validationNote: signingCredentials.validationNote,
          createdAt: signingCredentials.createdAt,
          updatedAt: signingCredentials.updatedAt,
        })
        .from(signingCredentials)
        .where(eq(signingCredentials.projectId, id))
        .orderBy(desc(signingCredentials.updatedAt)),
      db
        .select()
        .from(envVariables)
        .where(eq(envVariables.projectId, id))
        .orderBy(desc(envVariables.createdAt)),
      db
        .select()
        .from(pipelineRuns)
        .where(eq(pipelineRuns.projectId, id))
        .orderBy(desc(pipelineRuns.startedAt))
        .limit(15),
      db
        .select()
        .from(releaseSessions)
        .where(eq(releaseSessions.projectId, id))
        .orderBy(desc(releaseSessions.updatedAt))
        .limit(10),
      evaluateProjectPreflight(
        id,
        proj.targetPlatforms?.length
          ? proj.targetPlatforms
          : (["android", "ios"] as ("android" | "ios")[])
      ),
    ]);

  const safeVars = vars.map((v) => ({
    id: v.id,
    projectId: v.projectId,
    key: v.key,
    valuePreview: v.isSecret
      ? maskSecret(decryptSecret(v.valueEnc))
      : decryptSecret(v.valueEnc),
    isSecret: v.isSecret,
    isDartDefine: v.isDartDefine,
    scope: v.scope,
    createdAt: v.createdAt,
  }));

  return c.json({
    project: sanitizeProject(proj),
    workflows: projWorkflows,
    credentials: creds,
    envVariables: safeVars,
    pipelineRuns: runs,
    releaseSessions: sessions,
    preflight,
  });
});

// PATCH /api/projects/:id
const updateProjectSchema = projectBaseSchema.partial().extend({
  slackWebhookUrl: z.string().max(400).optional(),
  discordWebhookUrl: z.string().max(400).optional(),
});

projectsRouter.patch(
  "/:id",
  zValidator("json", updateProjectSchema),
  async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const [existing] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, id));
    if (!existing) return c.json({ error: "Project tidak ditemukan" }, 404);

    const { gitlabAccessToken, ...rest } = body;
    const updateValues: Partial<typeof projects.$inferInsert> = {
      ...rest,
      updatedAt: new Date(),
    };

    if (gitlabAccessToken && gitlabAccessToken.trim().length > 0) {
      updateValues.gitlabAccessTokenEnc = encryptSecret(
        gitlabAccessToken.trim()
      );
      updateValues.gitlabTokenHint = maskSecret(gitlabAccessToken.trim());
    }

    const [updated] = await db
      .update(projects)
      .set(updateValues)
      .where(eq(projects.id, id))
      .returning();

    if (body.targetPlatforms && body.targetPlatforms.length > 0) {
      const uniqueTargets = Array.from(new Set(body.targetPlatforms));
      const defaultWfs = await db
        .select()
        .from(workflows)
        .where(eq(workflows.projectId, id));
      const targetWf = defaultWfs.find((w) => w.isDefault) || defaultWfs[0];
      if (targetWf) {
        await db
          .update(workflows)
          .set({
            androidConfig: {
              ...targetWf.androidConfig,
              enabled: uniqueTargets.includes("android"),
            },
            iosConfig: {
              ...targetWf.iosConfig,
              enabled: uniqueTargets.includes("ios"),
            },
            updatedAt: new Date(),
          })
          .where(eq(workflows.id, targetWf.id));
      }
    }

    return c.json({ project: sanitizeProject(updated) });
  }
);

// DELETE /api/projects/:id
projectsRouter.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const [deleted] = await db
    .delete(projects)
    .where(eq(projects.id, id))
    .returning();
  if (!deleted) return c.json({ error: "Project tidak ditemukan" }, 404);
  return c.json({ deleted: true, id });
});

// GET /api/projects/:id/preflight
projectsRouter.get("/:id/preflight", async (c) => {
  const id = c.req.param("id");
  const platformsParam = c.req.query("platforms");
  const targetPlatforms = platformsParam
    ? (platformsParam
        .split(",")
        .filter((p) => p === "android" || p === "ios") as ("android" | "ios")[])
    : (["android", "ios"] as ("android" | "ios")[]);

  const result = await evaluateProjectPreflight(
    id,
    targetPlatforms.length ? targetPlatforms : ["android", "ios"]
  );
  return c.json(result);
});

// POST /api/projects/:id/gitlab/test (supports both GitLab & GitHub)
const testGitLabSchema = z.object({
  gitProvider: z.enum(["gitlab", "github"]).optional(),
  gitConnectionId: z.string().uuid().nullable().optional(),
  gitlabHost: z.string().url().optional(),
  gitlabProjectId: z.string().optional(),
  gitlabAccessToken: z.string().optional(),
});

projectsRouter.post(
  "/:id/gitlab/test",
  zValidator("json", testGitLabSchema),
  async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const [proj] = await db.select().from(projects).where(eq(projects.id, id));
    if (!proj) return c.json({ error: "Project tidak ditemukan" }, 404);

    const provider = body.gitProvider || proj.gitProvider || "gitlab";
    const connectionId =
      body.gitConnectionId !== undefined
        ? body.gitConnectionId
        : proj.gitConnectionId;

    let pluginToken = "";
    let pluginHost = "";
    if (connectionId) {
      const [conn] = await db
        .select()
        .from(gitConnections)
        .where(eq(gitConnections.id, connectionId));
      if (conn) {
        pluginToken = decryptSecret(conn.accessTokenEnc);
        pluginHost = conn.host;
      }
    }

    const host =
      body.gitlabHost ||
      pluginHost ||
      (provider === "github" ? "https://github.com" : proj.gitlabHost);
    const projectId = body.gitlabProjectId || proj.gitlabProjectId;
    const token =
      body.gitlabAccessToken?.trim() ||
      pluginToken ||
      (proj.gitlabAccessTokenEnc
        ? decryptSecret(proj.gitlabAccessTokenEnc)
        : "");

    const result =
      provider === "github"
        ? await testGitHubConnection({
            host,
            repoFullName: projectId,
            accessToken: token,
          })
        : await testGitLabConnection({
            host,
            projectId,
            accessToken: token,
          });

    if (result.ok) {
      await db
        .update(projects)
        .set({
          gitProvider: provider,
          gitConnectionId: connectionId ?? null,
          gitlabHost: host,
          gitlabProjectId: projectId,
          gitlabRepoUrl: result.webUrl || proj.gitlabRepoUrl,
          gitlabDefaultBranch: result.defaultBranch || proj.gitlabDefaultBranch,
          ...(body.gitlabAccessToken?.trim()
            ? {
                gitlabAccessTokenEnc: encryptSecret(
                  body.gitlabAccessToken.trim()
                ),
                gitlabTokenHint: maskSecret(body.gitlabAccessToken.trim()),
              }
            : {}),
          gitlabConnected: true,
          gitlabLastSyncedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id));
    }

    return c.json(result, result.ok ? 200 : 400);
  }
);

// Env variables CRUD
const createEnvVarSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Z0-9_]+$/, "Key harus huruf besar, angka, atau underscore"),
  value: z.string().min(1),
  isSecret: z.boolean().optional().default(true),
  isDartDefine: z.boolean().optional().default(true),
  scope: z.string().optional().default("all"),
});

projectsRouter.post(
  "/:id/env-vars",
  zValidator("json", createEnvVarSchema),
  async (c) => {
    const projectId = c.req.param("id");
    const body = c.req.valid("json");
    const [created] = await db
      .insert(envVariables)
      .values({
        projectId,
        key: body.key,
        valueEnc: encryptSecret(body.value),
        isSecret: body.isSecret,
        isDartDefine: body.isDartDefine,
        scope: body.scope,
      })
      .returning();

    return c.json(
      {
        envVariable: {
          id: created.id,
          projectId: created.projectId,
          key: created.key,
          valuePreview: created.isSecret
            ? maskSecret(body.value)
            : body.value,
          isSecret: created.isSecret,
          isDartDefine: created.isDartDefine,
          scope: created.scope,
          createdAt: created.createdAt,
        },
      },
      201
    );
  }
);

projectsRouter.delete("/:id/env-vars/:varId", async (c) => {
  const varId = c.req.param("varId");
  await db.delete(envVariables).where(eq(envVariables.id, varId));
  return c.json({ deleted: true, id: varId });
});
