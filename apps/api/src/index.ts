import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { serve } from "@hono/node-server";
import { count } from "drizzle-orm";
import {
  db,
  initializeDatabase,
  pool,
  waitForDatabase,
} from "./db/index.js";
import { pipelineRuns, projects, signingCredentials, workflows } from "./db/schema.js";
import { seedDemoDataIfEmpty } from "./db/seed.js";
import { projectsRouter } from "./routes/projects.js";
import { workflowsRouter } from "./routes/workflows.js";
import { signingRouter } from "./routes/signing.js";
import { releasesRouter } from "./routes/releases.js";
import { pipelinesRouter } from "./routes/pipelines.js";
import { emulatorRouter } from "./routes/emulator.js";
import { integrationsRouter } from "./routes/integrations.js";
import { startAutoSleepWatcher } from "./lib/emulatorManager.js";
import {
  startEmulatorStreamProxy,
  stopEmulatorStreamProxy,
} from "./lib/streamProxy.js";

const app = new Hono();

app.use("*", logger());
app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-Gitlab-Token"],
  })
);

// Health check for Docker & frontend status badge
app.get("/api/health", async (c) => {
  try {
    await pool.query("SELECT 1");
    return c.json({
      status: "ok",
      service: "shipbrick-api",
      engine: "hono + postgresql",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return c.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Database unreachable",
      },
      503
    );
  }
});

// Dashboard stats summary
app.get("/api/stats", async (c) => {
  const [[projCount], [wfCount], [credCount], [runCount]] = await Promise.all([
    db.select({ value: count() }).from(projects),
    db.select({ value: count() }).from(workflows),
    db.select({ value: count() }).from(signingCredentials),
    db.select({ value: count() }).from(pipelineRuns),
  ]);

  return c.json({
    projects: Number(projCount.value),
    workflows: Number(wfCount.value),
    credentials: Number(credCount.value),
    pipelineRuns: Number(runCount.value),
  });
});

// Mount domain routers
app.route("/api/projects", projectsRouter);
app.route("/api/workflows", workflowsRouter);
app.route("/api/signing", signingRouter);
app.route("/api/releases", releasesRouter);
app.route("/api/pipelines", pipelinesRouter);
app.route("/api/emulator", emulatorRouter);
app.route("/api/integrations", integrationsRouter);

app.notFound((c) => c.json({ error: "Endpoint tidak ditemukan" }, 404));

app.onError((err, c) => {
  console.error("[API ERROR]", err);
  return c.json(
    {
      error: err.message || "Internal server error",
    },
    500
  );
});

const port = Number(process.env.API_PORT || process.env.PORT || 4000);

async function bootstrap() {
  await waitForDatabase();
  await initializeDatabase();
  await seedDemoDataIfEmpty();
  startAutoSleepWatcher();
  startEmulatorStreamProxy();

  const server = serve(
    {
      fetch: app.fetch,
      port,
      hostname: "0.0.0.0",
    },
    (info) => {
      console.log(
        `[SHIPBRICK API] Hono.js server listening on http://0.0.0.0:${info.port}`
      );
    }
  );

  const shutdown = async () => {
    console.log("[SHIPBRICK API] Shutting down gracefully...");
    stopEmulatorStreamProxy();
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

bootstrap().catch((err) => {
  console.error("[SHIPBRICK API] Fatal startup error:", err);
  process.exit(1);
});
