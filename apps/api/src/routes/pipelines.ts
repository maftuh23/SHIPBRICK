import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  envVariables,
  pipelineLogs,
  pipelineRuns,
  projects,
  signingCredentials,
  workflows,
  type PipelineStageState,
} from "../db/schema.js";
import { decryptSecret } from "../lib/crypto.js";
import { generateCicdFiles } from "../lib/generators.js";
import {
  commitFilesToGitLab,
  fetchGitLabPipelineJobs,
  upsertGitLabCiVariables,
  type GitLabCiVariableInput,
} from "../lib/gitlab.js";
import {
  pipelineEvents,
  requestCancelPipeline,
  type LivePipelineEvent,
} from "../lib/simulator.js";

export const pipelinesRouter = new Hono();

// GET /api/pipelines — Global recent runs across all projects
pipelinesRouter.get("/", async (c) => {
  const runs = await db
    .select({
      run: pipelineRuns,
      projectName: projects.name,
      projectSlug: projects.slug,
    })
    .from(pipelineRuns)
    .innerJoin(projects, eq(pipelineRuns.projectId, projects.id))
    .orderBy(desc(pipelineRuns.startedAt))
    .limit(30);

  return c.json({
    pipelines: runs.map((r) => ({
      ...r.run,
      projectName: r.projectName,
      projectSlug: r.projectSlug,
    })),
  });
});

// GET /api/pipelines/project/:projectId
pipelinesRouter.get("/project/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const runs = await db
    .select()
    .from(pipelineRuns)
    .where(eq(pipelineRuns.projectId, projectId))
    .orderBy(desc(pipelineRuns.startedAt))
    .limit(30);
  return c.json({ pipelines: runs });
});

// GET /api/pipelines/:id — Full run + logs
pipelinesRouter.get("/:id", async (c) => {
  const id = c.req.param("id");
  const [run] = await db
    .select()
    .from(pipelineRuns)
    .where(eq(pipelineRuns.id, id));
  if (!run) return c.json({ error: "Pipeline run tidak ditemukan" }, 404);

  const logs = await db
    .select()
    .from(pipelineLogs)
    .where(eq(pipelineLogs.pipelineRunId, id))
    .orderBy(asc(pipelineLogs.seq));

  return c.json({ pipeline: run, logs });
});

// GET /api/pipelines/:id/stream — Real-time Server-Sent Events (SSE) stream
pipelinesRouter.get("/:id/stream", async (c) => {
  const id = c.req.param("id");
  const [run] = await db
    .select()
    .from(pipelineRuns)
    .where(eq(pipelineRuns.id, id));
  if (!run) return c.json({ error: "Pipeline run tidak ditemukan" }, 404);

  const existingLogs = await db
    .select()
    .from(pipelineLogs)
    .where(eq(pipelineLogs.pipelineRunId, id))
    .orderBy(asc(pipelineLogs.seq));

  return streamSSE(c, async (stream) => {
    await stream.writeSSE({
      event: "snapshot",
      data: JSON.stringify({ pipeline: run, logs: existingLogs }),
    });

    if (["success", "failed", "canceled"].includes(run.status)) {
      await stream.writeSSE({
        event: "done",
        data: JSON.stringify({ status: run.status }),
      });
      return;
    }

    await new Promise<void>((resolve) => {
      let closed = false;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        pipelineEvents.off(`run:${id}`, onEvent);
        clearInterval(heartbeat);
        resolve();
      };

      const onEvent = async (evt: LivePipelineEvent) => {
        if (closed) return;
        try {
          await stream.writeSSE({
            event: evt.type,
            data: JSON.stringify(evt.payload),
          });
          if (evt.type === "status") {
            await stream.writeSSE({
              event: "done",
              data: JSON.stringify(evt.payload),
            });
            cleanup();
          }
        } catch {
          cleanup();
        }
      };

      const heartbeat = setInterval(() => {
        if (closed) return;
        void stream
          .writeSSE({ event: "ping", data: String(Date.now()) })
          .catch(() => cleanup());
      }, 15_000);

      pipelineEvents.on(`run:${id}`, onEvent);
      stream.onAbort(cleanup);
    });
  });
});

// POST /api/pipelines/:id/cancel
pipelinesRouter.post("/:id/cancel", async (c) => {
  const id = c.req.param("id");
  requestCancelPipeline(id);
  return c.json({ cancelRequested: true, id });
});

// POST /api/pipelines/:id/sync-gitlab — Poll real GitLab job status for a live run
pipelinesRouter.post("/:id/sync-gitlab", async (c) => {
  const id = c.req.param("id");
  const [run] = await db
    .select()
    .from(pipelineRuns)
    .where(eq(pipelineRuns.id, id));
  if (!run || !run.gitlabPipelineId) {
    return c.json({ error: "Pipeline ini bukan GitLab live run" }, 400);
  }
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, run.projectId));
  if (!project || !project.gitlabAccessTokenEnc) {
    return c.json({ error: "GitLab token tidak tersedia" }, 400);
  }

  const jobs = await fetchGitLabPipelineJobs(
    {
      host: project.gitlabHost,
      projectId: project.gitlabProjectId,
      accessToken: decryptSecret(project.gitlabAccessTokenEnc),
    },
    run.gitlabPipelineId
  );

  const mappedStatus = (s: string): PipelineStageState["status"] => {
    if (s === "success") return "success";
    if (s === "failed") return "failed";
    if (s === "running") return "running";
    if (s === "skipped" || s === "canceled") return "skipped";
    return "pending";
  };

  const stages: PipelineStageState[] = jobs.map((j) => ({
    id: j.stage,
    name: j.name,
    platform: j.name.includes("android") || j.name.includes("play")
      ? "android"
      : j.name.includes("ios") || j.name.includes("app_store")
        ? "ios"
        : "shared",
    status: mappedStatus(j.status),
    durationSec: j.duration ? Math.round(j.duration) : undefined,
    gitlabJobId: j.id,
  }));

  const overall = stages.some((s) => s.status === "failed")
    ? "failed"
    : stages.length > 0 && stages.every((s) => s.status === "success")
      ? "success"
      : "running";

  const [updated] = await db
    .update(pipelineRuns)
    .set({
      stages: stages.length ? stages : run.stages,
      status: overall,
      ...(overall === "success" || overall === "failed"
        ? { finishedAt: new Date() }
        : {}),
    })
    .where(eq(pipelineRuns.id, id))
    .returning();

  return c.json({ pipeline: updated, gitlabJobsCount: jobs.length });
});

// POST /api/pipelines/webhook/gitlab — Receive real-time GitLab Pipeline Webhook callbacks
pipelinesRouter.post("/webhook/gitlab", async (c) => {
  const token = c.req.header("x-gitlab-token");
  const expected = process.env.GITLAB_WEBHOOK_SECRET;
  if (expected && token !== expected) {
    return c.json({ error: "Invalid X-Gitlab-Token" }, 401);
  }

  const payload = (await c.req.json()) as {
    object_kind?: string;
    object_attributes?: {
      id?: number;
      status?: string;
      duration?: number;
    };
  };

  if (
    payload.object_kind === "pipeline" &&
    payload.object_attributes?.id
  ) {
    const glId = payload.object_attributes.id;
    const glStatus = payload.object_attributes.status || "running";
    const statusMap: Record<string, string> = {
      success: "success",
      failed: "failed",
      canceled: "canceled",
      running: "running",
      pending: "queued",
    };

    const [match] = await db
      .select()
      .from(pipelineRuns)
      .where(eq(pipelineRuns.gitlabPipelineId, glId));

    if (match) {
      await db
        .update(pipelineRuns)
        .set({
          status: statusMap[glStatus] || "running",
          durationSec: payload.object_attributes.duration || match.durationSec,
          ...(glStatus === "success" || glStatus === "failed"
            ? { finishedAt: new Date() }
            : {}),
        })
        .where(eq(pipelineRuns.id, match.id));
    }
  }

  return c.json({ received: true });
});

// GET /api/pipelines/generate/:projectId — Standalone CI/CD files generator preview
pipelinesRouter.get("/generate/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const workflowId = c.req.query("workflowId");

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!project) return c.json({ error: "Project tidak ditemukan" }, 404);

  const projWorkflows = await db
    .select()
    .from(workflows)
    .where(eq(workflows.projectId, projectId))
    .orderBy(desc(workflows.isDefault));
  const wf =
    projWorkflows.find((w) => w.id === workflowId) || projWorkflows[0];
  if (!wf) return c.json({ error: "Workflow tidak ditemukan" }, 404);

  const [creds, vars] = await Promise.all([
    db
      .select()
      .from(signingCredentials)
      .where(eq(signingCredentials.projectId, projectId)),
    db
      .select()
      .from(envVariables)
      .where(eq(envVariables.projectId, projectId)),
  ]);

  const iosProfile = creds.find((cr) => cr.kind === "ios_provisioning_profile");

  const files = generateCicdFiles({
    project,
    flutter: wf.flutterConfig,
    android: wf.androidConfig,
    ios: wf.iosConfig,
    release: {
      platforms: [
        ...(wf.androidConfig.enabled ? (["android"] as const) : []),
        ...(wf.iosConfig.enabled ? (["ios"] as const) : []),
      ],
      branch: wf.triggerBranch || project.gitlabDefaultBranch,
      flavor: wf.flutterConfig.flavor || "",
      versionName: project.currentVersionName,
      buildNumber: project.lastBuildNumber + 1,
      androidTrack: wf.androidConfig.playTrack,
      androidRolloutPercentage: wf.androidConfig.rolloutPercentage,
      androidReleaseStatus: wf.androidConfig.releaseStatus,
      iosDistributionTarget: wf.iosConfig.distributionTarget,
      iosAutoSubmitReview: wf.iosConfig.autoSubmitForReview,
      releaseNotesId: `Rilis ${project.name} v${project.currentVersionName}`,
      releaseNotesEn: `Release ${project.name} v${project.currentVersionName}`,
    },
    envVars: vars.map((v) => ({
      key: v.key,
      isDartDefine: v.isDartDefine,
      isSecret: v.isSecret,
    })),
    provisioningProfileName: iosProfile?.metadata.profileName,
  });

  return c.json({ workflow: wf, files });
});

// POST /api/pipelines/push-gitlab/:projectId — Push generated CI/CD files + variables directly to GitLab
pipelinesRouter.post("/push-gitlab/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const body = (await c.req.json().catch(() => ({}))) as {
    workflowId?: string;
    branch?: string;
    syncVariables?: boolean;
  };

  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!project) return c.json({ error: "Project tidak ditemukan" }, 404);
  if (!project.gitlabProjectId || !project.gitlabAccessTokenEnc) {
    return c.json(
      { error: "Konfigurasi GitLab Project ID dan Access Token terlebih dahulu." },
      400
    );
  }

  const projWorkflows = await db
    .select()
    .from(workflows)
    .where(eq(workflows.projectId, projectId))
    .orderBy(desc(workflows.isDefault));
  const wf =
    projWorkflows.find((w) => w.id === body.workflowId) || projWorkflows[0];
  if (!wf) return c.json({ error: "Workflow tidak ditemukan" }, 404);

  const [creds, vars] = await Promise.all([
    db
      .select()
      .from(signingCredentials)
      .where(eq(signingCredentials.projectId, projectId)),
    db
      .select()
      .from(envVariables)
      .where(eq(envVariables.projectId, projectId)),
  ]);

  const gitlabCfg = {
    host: project.gitlabHost,
    projectId: project.gitlabProjectId,
    accessToken: decryptSecret(project.gitlabAccessTokenEnc),
  };

  let syncedVariables: string[] = [];
  if (body.syncVariables !== false) {
    const ciVars: GitLabCiVariableInput[] = [];
    for (const cred of creds) {
      const raw = JSON.parse(decryptSecret(cred.encryptedPayload)) as Record<
        string,
        string
      >;
      if (cred.kind === "android_keystore") {
        ciVars.push(
          { key: "ANDROID_KEYSTORE_BASE64", value: raw.keystoreBase64 || "" },
          { key: "ANDROID_KEYSTORE_PASSWORD", value: raw.storePassword || "", masked: true },
          { key: "ANDROID_KEY_ALIAS", value: raw.keyAlias || "" },
          { key: "ANDROID_KEY_PASSWORD", value: raw.keyPassword || "", masked: true }
        );
      } else if (cred.kind === "google_play_service_account") {
        ciVars.push({
          key: "GOOGLE_PLAY_JSON_BASE64",
          value: Buffer.from(raw.serviceAccountJson || "", "utf8").toString("base64"),
        });
      } else if (cred.kind === "apple_app_store_connect_api") {
        ciVars.push(
          { key: "ASC_KEY_ID", value: raw.keyId || "" },
          { key: "ASC_ISSUER_ID", value: raw.issuerId || "" },
          {
            key: "ASC_KEY_CONTENT_BASE64",
            value: Buffer.from(raw.p8Content || "", "utf8").toString("base64"),
          }
        );
      } else if (cred.kind === "ios_distribution_cert") {
        ciVars.push(
          { key: "IOS_CERT_P12_BASE64", value: raw.p12Base64 || "" },
          { key: "IOS_CERT_PASSWORD", value: raw.p12Password || "", masked: true }
        );
      } else if (cred.kind === "ios_provisioning_profile") {
        ciVars.push({
          key: "IOS_PROVISION_PROFILE_BASE64",
          value: raw.profileBase64 || "",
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
    const res = await upsertGitLabCiVariables(gitlabCfg, ciVars);
    syncedVariables = res.synced;
  }

  const iosProfile = creds.find((cr) => cr.kind === "ios_provisioning_profile");
  const files = generateCicdFiles({
    project,
    flutter: wf.flutterConfig,
    android: wf.androidConfig,
    ios: wf.iosConfig,
    envVars: vars.map((v) => ({
      key: v.key,
      isDartDefine: v.isDartDefine,
      isSecret: v.isSecret,
    })),
    provisioningProfileName: iosProfile?.metadata.profileName,
  });

  const targetBranch = body.branch || wf.triggerBranch || project.gitlabDefaultBranch;
  const commitRes = await commitFilesToGitLab(
    gitlabCfg,
    targetBranch,
    `ci(shipbrick): sync .gitlab-ci.yml & Fastlane configs (${wf.name})`,
    files
  );

  if (!commitRes.ok) {
    return c.json({ error: commitRes.error }, 502);
  }

  return c.json({
    ok: true,
    commitSha: commitRes.commitSha,
    syncedVariables,
    filesCommitted: files.map((f) => f.path),
  });
});
