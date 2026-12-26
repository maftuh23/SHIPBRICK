import { EventEmitter } from "node:events";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  pipelineLogs,
  pipelineRuns,
  projects,
  releaseSessions,
  type PipelineArtifactItem,
  type PipelineStageState,
} from "../db/schema.js";
import { sha256Fingerprint } from "./crypto.js";

export interface LivePipelineEvent {
  type: "log" | "stage" | "status" | "artifact";
  pipelineRunId: string;
  payload: unknown;
}

export const pipelineEvents = new EventEmitter();
pipelineEvents.setMaxListeners(100);

const canceledRuns = new Set<string>();

export function requestCancelPipeline(runId: string): void {
  canceledRuns.add(runId);
}

interface SimulationContext {
  runId: string;
  projectId: string;
  releaseSessionId?: string | null;
  projectName: string;
  projectSlug: string;
  projectType?: "flutter" | "kotlin" | "java";
  androidPackageName: string;
  iosBundleId: string;
  flutterVersion: string;
  branch: string;
  flavor: string;
  versionName: string;
  buildNumber: number;
  platforms: ("android" | "ios")[];
  androidTrack: string;
  androidRollout: number;
  iosTarget: string;
  iosAutoSubmit: boolean;
  obfuscate: boolean;
  runAnalyze: boolean;
  runTests: boolean;
  runBuildRunner: boolean;
  keystoreLabel: string;
  playServiceAccountEmail: string;
  ascKeyId: string;
  iosProfileName: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildInitialStages(
  platforms: ("android" | "ios")[],
  projectType: "flutter" | "kotlin" | "java" = "flutter"
): PipelineStageState[] {
  const isNative = projectType === "java" || projectType === "kotlin";
  const stages: PipelineStageState[] = [
    {
      id: "prepare",
      name: isNative
        ? `Checkout & ${projectType === "kotlin" ? "Kotlin" : "Java"} Gradle SDK`
        : "Checkout & Flutter SDK",
      platform: "shared",
      status: "pending",
    },
    {
      id: "quality",
      name: isNative ? "Gradle Lint & Unit Tests" : "Flutter Analyze & Tests",
      platform: "shared",
      status: "pending",
    },
  ];
  if (platforms.includes("android")) {
    stages.push(
      {
        id: "android_build",
        name: "Build & Sign Android AAB",
        platform: "android",
        status: "pending",
      },
      {
        id: "android_publish",
        name: "Fastlane Supply → Play Store",
        platform: "android",
        status: "pending",
      }
    );
  }
  if (platforms.includes("ios")) {
    stages.push(
      {
        id: "ios_build",
        name: "Build & Sign iOS IPA (Xcode)",
        platform: "ios",
        status: "pending",
      },
      {
        id: "ios_publish",
        name: "Fastlane Deliver → App Store",
        platform: "ios",
        status: "pending",
      }
    );
  }
  return stages;
}

/**
 * Runs an asynchronous, realistic step-by-step Flutter CI/CD pipeline simulation
 * writing real logs, stage state transitions, and artifact records to PostgreSQL
 * while broadcasting live events to SSE listeners.
 */
export function startSimulatedPipeline(ctx: SimulationContext): void {
  void runSimulation(ctx);
}

async function runSimulation(ctx: SimulationContext): Promise<void> {
  const stages = buildInitialStages(ctx.platforms, ctx.projectType || "flutter");
  const artifacts: PipelineArtifactItem[] = [];
  const startTimeMs = Date.now();
  let seq = 0;

  const appendLog = async (
    stageId: string,
    level: "info" | "cmd" | "success" | "warn" | "error",
    message: string
  ) => {
    seq += 1;
    const [row] = await db
      .insert(pipelineLogs)
      .values({
        pipelineRunId: ctx.runId,
        seq,
        stageId,
        level,
        message,
      })
      .returning();

    pipelineEvents.emit(`run:${ctx.runId}`, {
      type: "log",
      pipelineRunId: ctx.runId,
      payload: row,
    } satisfies LivePipelineEvent);
  };

  const syncStages = async (statusOverride?: string) => {
    const durationSec = Math.max(1, Math.round((Date.now() - startTimeMs) / 1000));
    await db
      .update(pipelineRuns)
      .set({
        stages,
        artifacts,
        durationSec,
        ...(statusOverride ? { status: statusOverride } : {}),
      })
      .where(eq(pipelineRuns.id, ctx.runId));

    pipelineEvents.emit(`run:${ctx.runId}`, {
      type: "stage",
      pipelineRunId: ctx.runId,
      payload: { stages, artifacts, status: statusOverride ?? "running", durationSec },
    } satisfies LivePipelineEvent);
  };

  const runStage = async (
    stageId: string,
    steps: Array<{
      delayMs: number;
      level: "info" | "cmd" | "success" | "warn" | "error";
      message: string;
    }>
  ): Promise<boolean> => {
    const stage = stages.find((s) => s.id === stageId);
    if (!stage) return true;

    const stageStart = Date.now();
    stage.status = "running";
    stage.startedAt = new Date().toISOString();
    await syncStages("running");

    for (const step of steps) {
      if (canceledRuns.has(ctx.runId)) {
        canceledRuns.delete(ctx.runId);
        stage.status = "failed";
        stage.finishedAt = new Date().toISOString();
        stage.durationSec = Math.max(1, Math.round((Date.now() - stageStart) / 1000));
        await appendLog(stageId, "warn", "⚠ Pipeline dibatalkan oleh pengguna.");
        await db
          .update(pipelineRuns)
          .set({
            status: "canceled",
            stages,
            finishedAt: new Date(),
            durationSec: Math.round((Date.now() - startTimeMs) / 1000),
          })
          .where(eq(pipelineRuns.id, ctx.runId));
        if (ctx.releaseSessionId) {
          await db
            .update(releaseSessions)
            .set({ status: "canceled", updatedAt: new Date() })
            .where(eq(releaseSessions.id, ctx.releaseSessionId));
        }
        pipelineEvents.emit(`run:${ctx.runId}`, {
          type: "status",
          pipelineRunId: ctx.runId,
          payload: { status: "canceled", stages, artifacts },
        } satisfies LivePipelineEvent);
        return false;
      }

      await sleep(step.delayMs);
      await appendLog(stageId, step.level, step.message);
    }

    stage.status = "success";
    stage.finishedAt = new Date().toISOString();
    stage.durationSec = Math.max(1, Math.round((Date.now() - stageStart) / 1000));
    await syncStages("running");
    return true;
  };

  try {
    await db
      .update(pipelineRuns)
      .set({ status: "running", stages })
      .where(eq(pipelineRuns.id, ctx.runId));

    const flavorDisplay = ctx.flavor || "default";

    // Stage 1: Prepare
    const ok1 = await runStage("prepare", [
      {
        delayMs: 350,
        level: "info",
        message: `[ShipBrick Runner] Starting Dry-Run Simulation for ${ctx.projectName} v${ctx.versionName}+${ctx.buildNumber}`,
      },
      {
        delayMs: 450,
        level: "cmd",
        message: `$ git checkout ${ctx.branch} && git rev-parse --short HEAD -> 8f4a21c`,
      },
      {
        delayMs: 450,
        level: "cmd",
        message: `$ flutter --version -> Flutter ${ctx.flutterVersion} • channel stable • Dart 3.7.0`,
      },
      {
        delayMs: 500,
        level: "cmd",
        message: `$ flutter pub get`,
      },
      ...(ctx.runBuildRunner
        ? [
            {
              delayMs: 650,
              level: "cmd" as const,
              message: `$ dart run build_runner build --delete-conflicting-outputs`,
            },
            {
              delayMs: 500,
              level: "success" as const,
              message: `✓ Succeeded after 14.2s with 28 generated outputs (freezed/json_serializable).`,
            },
          ]
        : []),
      {
        delayMs: 300,
        level: "success",
        message: `✓ Workspace siap (branch: ${ctx.branch}, flavor: ${flavorDisplay}).`,
      },
    ]);
    if (!ok1) return;

    // Stage 2: Quality Gate
    const ok2 = await runStage("quality", [
      {
        delayMs: 450,
        level: "cmd",
        message: ctx.runAnalyze
          ? `$ flutter analyze --no-fatal-infos`
          : `↷ flutter analyze dilewati sesuai konfigurasi workflow`,
      },
      ...(ctx.runAnalyze
        ? [
            {
              delayMs: 550,
              level: "success" as const,
              message: `✓ Analyzing ${ctx.projectSlug}... No issues found!`,
            },
          ]
        : []),
      {
        delayMs: 500,
        level: "cmd",
        message: ctx.runTests
          ? `$ flutter test --reporter expanded`
          : `↷ flutter test dilewati sesuai konfigurasi workflow`,
      },
      ...(ctx.runTests
        ? [
            {
              delayMs: 650,
              level: "success" as const,
              message: `✓ 00:08 +42: All 42 unit & widget tests passed!`,
            },
          ]
        : []),
    ]);
    if (!ok2) return;

    // Stage 3 & 4: Android
    if (ctx.platforms.includes("android")) {
      const aabFile = `${ctx.projectSlug}-${ctx.versionName}+${ctx.buildNumber}${ctx.flavor ? `-${ctx.flavor}` : ""}.aab`;
      const ok3 = await runStage("android_build", [
        {
          delayMs: 400,
          level: "info",
          message: `[Vault] Decrypting Android Keystore '${ctx.keystoreLabel}' (AES-256-GCM) -> android/app/upload-keystore.jks`,
        },
        {
          delayMs: 350,
          level: "info",
          message: `[Signing] Writing ephemeral android/key.properties for ${ctx.androidPackageName}`,
        },
        {
          delayMs: 600,
          level: "cmd",
          message: `$ flutter build appbundle --release${ctx.flavor ? ` --flavor ${ctx.flavor}` : ""} --build-name=${ctx.versionName} --build-number=${ctx.buildNumber}${ctx.obfuscate ? " --obfuscate --split-debug-info=build/app/outputs/symbols" : ""}`,
        },
        {
          delayMs: 850,
          level: "info",
          message: `Running Gradle task 'bundle${ctx.flavor ? ctx.flavor[0].toUpperCase() + ctx.flavor.slice(1) : ""}Release'... R8 shrinking & code signing...`,
        },
        {
          delayMs: 650,
          level: "success",
          message: `✓ Built & signed ${aabFile} (32.8 MB) — SHA256 verified.`,
        },
      ]);
      if (!ok3) return;

      artifacts.push({
        id: `art-aab-${ctx.buildNumber}`,
        name: aabFile,
        platform: "android",
        fileType: "aab",
        sizeBytes: 34_393_292,
        sha256: sha256Fingerprint(`${ctx.runId}:${aabFile}`),
        storeDestination: `Google Play Console · Track '${ctx.androidTrack}' (${ctx.androidRollout}% rollout)`,
        downloadUrl: `/api/projects/${ctx.projectId}/generate`,
      });
      await syncStages("running");

      const ok4 = await runStage("android_publish", [
        {
          delayMs: 400,
          level: "info",
          message: `[Fastlane Supply] Authenticating Google Play API as ${ctx.playServiceAccountEmail}`,
        },
        {
          delayMs: 550,
          level: "cmd",
          message: `$ fastlane deploy_play_store track:"${ctx.androidTrack}" rollout:"${(ctx.androidRollout / 100).toFixed(2)}"`,
        },
        {
          delayMs: 750,
          level: "info",
          message: `Uploading AAB versionCode ${ctx.buildNumber} & changelogs (id-ID, en-US) to Google Play Console...`,
        },
        {
          delayMs: 550,
          level: "success",
          message: `✓ Google Play Publish SUKSES! ${ctx.androidPackageName} v${ctx.versionName} (${ctx.buildNumber}) aktif di track '${ctx.androidTrack}'.`,
        },
      ]);
      if (!ok4) return;
    }

    // Stage 5 & 6: iOS
    if (ctx.platforms.includes("ios")) {
      const ipaFile = `${ctx.projectSlug}-${ctx.versionName}+${ctx.buildNumber}${ctx.flavor ? `-${ctx.flavor}` : ""}.ipa`;
      const ok5 = await runStage("ios_build", [
        {
          delayMs: 450,
          level: "info",
          message: `[macOS Runner] Creating ephemeral Keychain & importing Apple Distribution Certificate (.p12)`,
        },
        {
          delayMs: 400,
          level: "info",
          message: `[Provisioning] Installed profile '${ctx.iosProfileName}' for Bundle ID ${ctx.iosBundleId}`,
        },
        {
          delayMs: 500,
          level: "cmd",
          message: `$ cd ios && pod install --repo-update`,
        },
        {
          delayMs: 650,
          level: "cmd",
          message: `$ flutter build ipa --release${ctx.flavor ? ` --flavor ${ctx.flavor}` : ""} --build-name=${ctx.versionName} --build-number=${ctx.buildNumber} --export-options-plist=ios/ExportOptions.plist`,
        },
        {
          delayMs: 850,
          level: "info",
          message: `Archiving ${ctx.iosBundleId} with Xcode 16.2... Exporting signed App Store IPA...`,
        },
        {
          delayMs: 600,
          level: "success",
          message: `✓ Signed IPA exported: ${ipaFile} (41.4 MB) + dSYM symbols packaged.`,
        },
      ]);
      if (!ok5) return;

      artifacts.push({
        id: `art-ipa-${ctx.buildNumber}`,
        name: ipaFile,
        platform: "ios",
        fileType: "ipa",
        sizeBytes: 43_411_046,
        sha256: sha256Fingerprint(`${ctx.runId}:${ipaFile}`),
        storeDestination:
          ctx.iosTarget === "app_store_review"
            ? `App Store Connect · Production (${ctx.iosAutoSubmit ? "Auto-Submitted to Review" : "Ready for Review"})`
            : `App Store Connect · TestFlight (${ctx.iosTarget})`,
        downloadUrl: `/api/projects/${ctx.projectId}/generate`,
      });
      await syncStages("running");

      const ok6 = await runStage("ios_publish", [
        {
          delayMs: 450,
          level: "info",
          message: `[Fastlane] Signing JWT with App Store Connect API Key ID ${ctx.ascKeyId} (.p8)`,
        },
        {
          delayMs: 600,
          level: "cmd",
          message: `$ fastlane deploy_app_store target:"${ctx.iosTarget}" auto_submit:"${ctx.iosAutoSubmit}"`,
        },
        {
          delayMs: 800,
          level: "info",
          message: `altool / Transporter uploading ${ipaFile} to App Store Connect (Apple ID verification OK)...`,
        },
        {
          delayMs: 550,
          level: "success",
          message: `✓ App Store Connect Publish SUKSES! Build ${ctx.versionName} (${ctx.buildNumber}) terkirim ke '${ctx.iosTarget}'.`,
        },
      ]);
      if (!ok6) return;
    }

    const totalSec = Math.max(1, Math.round((Date.now() - startTimeMs) / 1000));
    await db
      .update(pipelineRuns)
      .set({
        status: "success",
        stages,
        artifacts,
        finishedAt: new Date(),
        durationSec: totalSec,
      })
      .where(eq(pipelineRuns.id, ctx.runId));

    // Update project's current version & build number
    await db
      .update(projects)
      .set({
        currentVersionName: ctx.versionName,
        lastBuildNumber: ctx.buildNumber,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, ctx.projectId));

    if (ctx.releaseSessionId) {
      await db
        .update(releaseSessions)
        .set({
          currentStep: 6,
          status: "succeeded",
          updatedAt: new Date(),
        })
        .where(eq(releaseSessions.id, ctx.releaseSessionId));
    }

    pipelineEvents.emit(`run:${ctx.runId}`, {
      type: "status",
      pipelineRunId: ctx.runId,
      payload: { status: "success", stages, artifacts, durationSec: totalSec },
    } satisfies LivePipelineEvent);
  } catch (err) {
    console.error("[SIMULATOR] Error:", err);
    await appendLog(
      "prepare",
      "error",
      `Pipeline error: ${err instanceof Error ? err.message : "Unknown error"}`
    );
    await db
      .update(pipelineRuns)
      .set({
        status: "failed",
        stages,
        finishedAt: new Date(),
        durationSec: Math.round((Date.now() - startTimeMs) / 1000),
      })
      .where(eq(pipelineRuns.id, ctx.runId));
    if (ctx.releaseSessionId) {
      await db
        .update(releaseSessions)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(releaseSessions.id, ctx.releaseSessionId));
    }
    pipelineEvents.emit(`run:${ctx.runId}`, {
      type: "status",
      pipelineRunId: ctx.runId,
      payload: { status: "failed", stages, artifacts },
    } satisfies LivePipelineEvent);
  }
}
