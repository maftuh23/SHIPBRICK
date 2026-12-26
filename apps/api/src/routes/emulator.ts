import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  destroyEmulatorVm,
  getEmulatorStatus,
  installApkFromBuffer,
  resetEmulatorDataAndPrune,
  startAndroidEmulator,
  stopAndroidEmulator,
  touchEmulatorActivity,
  updateEmulatorSettings,
} from "../lib/emulatorManager.js";

export const emulatorRouter = new Hono();

// GET /api/emulator/status
emulatorRouter.get("/status", async (c) => {
  const status = await getEmulatorStatus();
  return c.json({ emulator: status });
});

// POST /api/emulator/settings
const settingsSchema = z.object({
  ephemeralMode: z.boolean().optional(),
  autoSleepMinutes: z.number().int().min(0).max(120).optional(),
});

emulatorRouter.post(
  "/settings",
  zValidator("json", settingsSchema),
  async (c) => {
    const body = c.req.valid("json");
    updateEmulatorSettings(body);
    const status = await getEmulatorStatus();
    return c.json({ emulator: status });
  }
);

// POST /api/emulator/heartbeat
emulatorRouter.post("/heartbeat", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { source?: string };
  touchEmulatorActivity(body.source);
  return c.json({
    ok: true,
    source: body.source || "web",
    ts: new Date().toISOString(),
  });
});

// POST /api/emulator/start
emulatorRouter.post("/start", async (c) => {
  try {
    const res = await startAndroidEmulator();
    const status = await getEmulatorStatus();
    return c.json({ ...res, emulator: status }, 202);
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyalakan Emulator Android.",
      },
      400
    );
  }
});

// POST /api/emulator/stop
emulatorRouter.post("/stop", async (c) => {
  try {
    await stopAndroidEmulator("Dihentikan manual oleh user");
    const status = await getEmulatorStatus();
    return c.json({ ok: true, emulator: status });
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghentikan Emulator Android.",
      },
      400
    );
  }
});

// POST /api/emulator/reset
emulatorRouter.post("/reset", async (c) => {
  try {
    const result = await resetEmulatorDataAndPrune();
    const status = await getEmulatorStatus();
    return c.json({ ok: true, ...result, emulator: status });
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mereset data Emulator Android.",
      },
      400
    );
  }
});

// POST /api/emulator/install-apk
emulatorRouter.post("/install-apk", async (c) => {
  try {
    const body = await c.req.parseBody();
    const apkFile = body.file;
    if (!(apkFile instanceof File)) {
      return c.json(
        { error: "File .apk wajib diunggah pada field 'file'." },
        400
      );
    }
    if (!apkFile.name.toLowerCase().endsWith(".apk")) {
      return c.json(
        { error: "Format file harus .apk (Android Package)." },
        400
      );
    }
    if (apkFile.size > 300 * 1024 * 1024) {
      return c.json(
        { error: "Ukuran file .apk maksimal 300 MB." },
        400
      );
    }

    const arrayBuffer = await apkFile.arrayBuffer();
    const res = await installApkFromBuffer(
      apkFile.name,
      Buffer.from(arrayBuffer)
    );
    const status = await getEmulatorStatus();
    return c.json({ ok: true, ...res, emulator: status });
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menginstal APK ke Emulator Android.",
      },
      400
    );
  }
});

// DELETE /api/emulator/vm
emulatorRouter.delete("/vm", async (c) => {
  try {
    await destroyEmulatorVm();
    const status = await getEmulatorStatus();
    return c.json({ ok: true, emulator: status });
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menghapus VM Emulator.",
      },
      400
    );
  }
});
