import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { workflows } from "../db/schema.js";

export const workflowsRouter = new Hono();

const flutterConfigSchema = z.object({
  flutterVersion: z.string().min(3).default("3.29.0"),
  flutterChannel: z.enum(["stable", "beta"]).default("stable"),
  entrypoint: z.string().default("lib/main.dart"),
  flavor: z.string().default(""),
  buildMode: z.enum(["release", "profile", "debug"]).default("release"),
  obfuscate: z.boolean().default(true),
  splitDebugInfoPath: z.string().default("build/app/outputs/symbols"),
  treeShakeIcons: z.boolean().default(true),
  runPubGet: z.boolean().default(true),
  runBuildRunner: z.boolean().default(false),
  runGenL10n: z.boolean().default(false),
  runFlutterAnalyze: z.boolean().default(true),
  runFlutterTest: z.boolean().default(true),
  additionalBuildArgs: z.string().default(""),
  preBuildScript: z.string().default(""),
  postBuildScript: z.string().default(""),
  dartDefines: z.record(z.string()).default({}),
  versionStrategy: z
    .enum(["auto_increment", "pubspec", "manual"])
    .default("auto_increment"),
});

const androidConfigSchema = z.object({
  enabled: z.boolean().default(true),
  outputFormat: z.enum(["aab", "apk", "both"]).default("aab"),
  buildType: z.enum(["release", "profile", "debug"]).default("release"),
  playTrack: z
    .enum(["internal", "alpha", "beta", "production"])
    .default("internal"),
  releaseStatus: z
    .enum(["completed", "draft", "inProgress", "halted"])
    .default("completed"),
  rolloutPercentage: z.number().min(1).max(100).default(100),
  uploadMappingFile: z.boolean().default(true),
  uploadMetadata: z.boolean().default(true),
  signingKeystoreName: z.string().default("upload-keystore.jks"),
});

const iosConfigSchema = z.object({
  enabled: z.boolean().default(true),
  xcodeVersion: z.string().default("16.2"),
  exportMethod: z
    .enum(["app-store-connect", "ad-hoc", "enterprise", "development"])
    .default("app-store-connect"),
  signingMethod: z
    .enum(["manual_certs", "fastlane_match", "automatic"])
    .default("manual_certs"),
  matchGitUrl: z.string().default(""),
  distributionTarget: z
    .enum(["testflight_internal", "testflight_external", "app_store_review"])
    .default("testflight_internal"),
  testflightGroups: z.array(z.string()).default(["Internal QA"]),
  autoSubmitForReview: z.boolean().default(false),
  phasedRelease: z.boolean().default(true),
  podRepoUpdate: z.boolean().default(true),
  provisioningProfileName: z.string().default(""),
});

const workflowBodySchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(400).optional().default(""),
  isDefault: z.boolean().optional().default(false),
  triggerBranch: z.string().min(1).default("main"),
  autoTriggerOnPush: z.boolean().optional().default(false),
  autoTriggerOnTag: z.boolean().optional().default(true),
  tagPattern: z.string().optional().default("v*"),
  flutterConfig: flutterConfigSchema,
  androidConfig: androidConfigSchema,
  iosConfig: iosConfigSchema,
});

// GET /api/workflows/project/:projectId
workflowsRouter.get("/project/:projectId", async (c) => {
  const projectId = c.req.param("projectId");
  const rows = await db
    .select()
    .from(workflows)
    .where(eq(workflows.projectId, projectId))
    .orderBy(desc(workflows.isDefault), desc(workflows.createdAt));
  return c.json({ workflows: rows });
});

// POST /api/workflows/project/:projectId
workflowsRouter.post(
  "/project/:projectId",
  zValidator("json", workflowBodySchema),
  async (c) => {
    const projectId = c.req.param("projectId");
    const body = c.req.valid("json");

    if (body.isDefault) {
      await db
        .update(workflows)
        .set({ isDefault: false })
        .where(eq(workflows.projectId, projectId));
    }

    const [created] = await db
      .insert(workflows)
      .values({
        projectId,
        ...body,
      })
      .returning();

    return c.json({ workflow: created }, 201);
  }
);

// PATCH /api/workflows/:id
workflowsRouter.patch(
  "/:id",
  zValidator("json", workflowBodySchema.partial()),
  async (c) => {
    const id = c.req.param("id");
    const body = c.req.valid("json");
    const [existing] = await db
      .select()
      .from(workflows)
      .where(eq(workflows.id, id));
    if (!existing) return c.json({ error: "Workflow tidak ditemukan" }, 404);

    if (body.isDefault) {
      await db
        .update(workflows)
        .set({ isDefault: false })
        .where(eq(workflows.projectId, existing.projectId));
    }

    const [updated] = await db
      .update(workflows)
      .set({
        ...body,
        updatedAt: new Date(),
      })
      .where(eq(workflows.id, id))
      .returning();

    return c.json({ workflow: updated });
  }
);

// DELETE /api/workflows/:id
workflowsRouter.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const [deleted] = await db
    .delete(workflows)
    .where(eq(workflows.id, id))
    .returning();
  if (!deleted) return c.json({ error: "Workflow tidak ditemukan" }, 404);
  return c.json({ deleted: true, id });
});
