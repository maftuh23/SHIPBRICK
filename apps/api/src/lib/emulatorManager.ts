import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const VM_NAME = "shipbrick-android";
export const REDROID_CONTAINER = "shipbrick-redroid";
export const SCRCPY_CONTAINER = "shipbrick-scrcpy";
export const REDROID_IMAGE = "redroid/redroid:12.0.0_64only-latest";
export const SCRCPY_IMAGES = [
  "ridewindone/ws-scrcpy-web:latest",
  "canronglan/ws-scrcpy:latest",
];
export const STREAM_PORT = 18001;
export const ADB_PORT = 5555;
export const HOST_ADB_PORT = 15555;
export const HOST_ADB_ENDPOINT = `127.0.0.1:${HOST_ADB_PORT}`;
export const DISK_CAP_GB = 15;
export const RAM_CAP_GB = 2.5;

export interface EmulatorLogEntry {
  ts: string;
  level: "info" | "cmd" | "success" | "warn" | "error";
  message: string;
}

export interface EmulatorStatus {
  hostPlatform: string;
  hostArch: string;
  hostTotalRamGb: number;
  hostFreeDiskGb: number;
  limaInstalled: boolean;
  limaPath: string | null;
  vmName: string;
  vmStatus: "not_created" | "stopped" | "running" | "starting" | "stopping" | "error";
  androidRunning: boolean;
  scrcpyRunning: boolean;
  adbConnected: boolean;
  adbHostPort: number;
  adbEndpoint: string;
  hostAdbReachable: boolean;
  adbTunnelUrl: string;
  flutterConnectCommand: string;
  streamUrl: string;
  operationInProgress: string | null;
  lastError: string | null;
  safeguards: {
    ephemeralMode: boolean;
    diskCapGb: number;
    vmDiskActualMb: number;
    ramCapGb: number;
    dockerLogRotation: string;
    autoSleepMinutes: number;
    idleRemainingSec: number | null;
    singleAndroidImage: string;
  };
  logs: EmulatorLogEntry[];
}

interface ManagerState {
  ephemeralMode: boolean;
  autoSleepMinutes: number;
  operationInProgress: string | null;
  lastError: string | null;
  lastActivityAt: number;
  logs: EmulatorLogEntry[];
}

const state: ManagerState = {
  ephemeralMode: true,
  autoSleepMinutes: 10,
  operationInProgress: null,
  lastError: null,
  lastActivityAt: Date.now(),
  logs: [],
};

let autoSleepInterval: NodeJS.Timeout | null = null;

function pushLog(level: EmulatorLogEntry["level"], message: string) {
  const entry: EmulatorLogEntry = {
    ts: new Date().toISOString(),
    level,
    message: message.trim(),
  };
  if (!entry.message) return;
  state.logs.push(entry);
  if (state.logs.length > 150) {
    state.logs.splice(0, state.logs.length - 150);
  }
}

function getLimaYamlPath(): string {
  // apps/api/src/lib -> repo root /infra/emulator/lima-shipbrick-android.yaml
  return path.resolve(
    process.cwd(),
    "..",
    "..",
    "infra",
    "emulator",
    "lima-shipbrick-android.yaml"
  );
}

async function resolveLimactl(): Promise<string | null> {
  const candidates = [
    "/opt/homebrew/bin/limactl",
    "/usr/local/bin/limactl",
    "limactl",
  ];
  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ["--version"], { timeout: 4000 });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

async function getHostFreeDiskGb(): Promise<number> {
  try {
    const { stdout } = await execFileAsync("df", ["-k", "/"], { timeout: 3000 });
    const lines = stdout.trim().split("\n");
    const last = lines[lines.length - 1]?.trim().split(/\s+/);
    const availKb = Number(last?.[3] || 0);
    return Math.round((availKb / 1024 / 1024) * 10) / 10;
  } catch {
    return 0;
  }
}

async function getVmDiskActualMb(): Promise<number> {
  const vmDir = path.join(os.homedir(), ".lima", VM_NAME);
  try {
    await fs.access(vmDir);
    const { stdout } = await execFileAsync("du", ["-sm", vmDir], {
      timeout: 5000,
    });
    const mb = Number(stdout.trim().split(/\s+/)[0] || 0);
    return Number.isFinite(mb) ? mb : 0;
  } catch {
    return 0;
  }
}

async function getLimaVmState(
  limactl: string
): Promise<"not_created" | "stopped" | "running" | "error"> {
  try {
    const { stdout } = await execFileAsync(
      limactl,
      ["list", "--json"],
      { timeout: 6000 }
    );
    const lines = stdout
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      try {
        const item = JSON.parse(line) as { name?: string; status?: string };
        if (item.name === VM_NAME) {
          const st = (item.status || "").toLowerCase();
          if (st === "running") return "running";
          if (st === "stopped") return "stopped";
          return "error";
        }
      } catch {
        // ignore malformed json lines
      }
    }
    return "not_created";
  } catch {
    return "not_created";
  }
}

async function runInVm(
  limactl: string,
  command: string,
  timeoutMs = 30_000
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(
    limactl,
    ["shell", VM_NAME, "--", "bash", "-lc", command],
    { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }
  );
}

function runStreamingProcess(
  bin: string,
  args: string[],
  label: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    pushLog("cmd", `$ ${label}`);
    const child = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ""}`,
      },
    });

    const handleChunk = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString("utf8");
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        // Avoid spamming empty progress bars
        if (line.length > 260) {
          pushLog(isErr ? "info" : "info", `${line.slice(0, 250)}…`);
        } else {
          pushLog("info", line);
        }
      }
    };

    child.stdout.on("data", (d: Buffer) => handleChunk(d, false));
    child.stderr.on("data", (d: Buffer) => handleChunk(d, true));

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Perintah '${label}' gagal dengan exit code ${code}`));
      }
    });
  });
}

async function inspectVmContainers(limactl: string): Promise<{
  androidRunning: boolean;
  scrcpyRunning: boolean;
  adbConnected: boolean;
}> {
  try {
    const { stdout } = await runInVm(
      limactl,
      `sudo docker ps --format '{{.Names}}' 2>/dev/null || true`,
      8000
    );
    const names = stdout
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const androidRunning = names.includes(REDROID_CONTAINER);
    const scrcpyRunning = names.includes(SCRCPY_CONTAINER);

    let adbConnected = false;
    if (androidRunning) {
      try {
        const adbRes = await runInVm(
          limactl,
          `adb devices 2>/dev/null | grep -E "127\\.0\\.0\\.1:${ADB_PORT}\\s+device" || true`,
          5000
        );
        adbConnected = adbRes.stdout.trim().length > 0;
      } catch {
        adbConnected = false;
      }
    }

    return { androidRunning, scrcpyRunning, adbConnected };
  } catch {
    return { androidRunning: false, scrcpyRunning: false, adbConnected: false };
  }
}

function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = 400
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

export function touchEmulatorActivity(_source?: string) {
  state.lastActivityAt = Date.now();
}

export function updateEmulatorSettings(opts: {
  ephemeralMode?: boolean;
  autoSleepMinutes?: number;
}) {
  if (typeof opts.ephemeralMode === "boolean") {
    state.ephemeralMode = opts.ephemeralMode;
    pushLog(
      "info",
      `[Pengaman #1] Mode Ephemeral (auto-reset /data saat stop): ${
        opts.ephemeralMode ? "AKTIF" : "NONAKTIF (persisten)"
      }`
    );
  }
  if (typeof opts.autoSleepMinutes === "number") {
    const clamped = Math.max(0, Math.min(120, Math.round(opts.autoSleepMinutes)));
    state.autoSleepMinutes = clamped;
    touchEmulatorActivity();
    pushLog(
      "info",
      `[Pengaman #3] Auto-Sleep VM idle timer diatur ke: ${
        clamped === 0 ? "Mati" : `${clamped} menit`
      }`
    );
  }
}

export async function getEmulatorStatus(): Promise<EmulatorStatus> {
  const [limaPath, hostFreeDiskGb, vmDiskActualMb, hostAdbReachable] =
    await Promise.all([
      resolveLimactl(),
      getHostFreeDiskGb(),
      getVmDiskActualMb(),
      probeTcpPort("127.0.0.1", HOST_ADB_PORT),
    ]);

  let vmStatus: EmulatorStatus["vmStatus"] = "not_created";
  let androidRunning = false;
  let scrcpyRunning = false;
  let adbConnected = false;

  if (limaPath) {
    vmStatus = await getLimaVmState(limaPath);
    if (vmStatus === "running" && !state.operationInProgress) {
      const cStatus = await inspectVmContainers(limaPath);
      androidRunning = cStatus.androidRunning;
      scrcpyRunning = cStatus.scrcpyRunning;
      adbConnected = cStatus.adbConnected;
    }
  }

  if (state.operationInProgress === "starting") {
    vmStatus = "starting";
  } else if (state.operationInProgress === "stopping") {
    vmStatus = "stopping";
  }

  let idleRemainingSec: number | null = null;
  if (
    vmStatus === "running" &&
    state.autoSleepMinutes > 0 &&
    !state.operationInProgress
  ) {
    const elapsedSec = Math.floor((Date.now() - state.lastActivityAt) / 1000);
    idleRemainingSec = Math.max(0, state.autoSleepMinutes * 60 - elapsedSec);
  }

  return {
    hostPlatform: process.platform,
    hostArch: process.arch,
    hostTotalRamGb: Math.round((os.totalmem() / 1024 / 1024 / 1024) * 10) / 10,
    hostFreeDiskGb,
    limaInstalled: Boolean(limaPath),
    limaPath,
    vmName: VM_NAME,
    vmStatus,
    androidRunning,
    scrcpyRunning,
    adbConnected,
    adbHostPort: HOST_ADB_PORT,
    adbEndpoint: HOST_ADB_ENDPOINT,
    hostAdbReachable,
    adbTunnelUrl: `ws://localhost:${STREAM_PORT}/__shipbrick/adb-tunnel`,
    flutterConnectCommand: `adb connect ${HOST_ADB_ENDPOINT} && flutter run -d ${HOST_ADB_ENDPOINT}`,
    streamUrl: `http://localhost:${STREAM_PORT}`,
    operationInProgress: state.operationInProgress,
    lastError: state.lastError,
    safeguards: {
      ephemeralMode: state.ephemeralMode,
      diskCapGb: DISK_CAP_GB,
      vmDiskActualMb,
      ramCapGb: RAM_CAP_GB,
      dockerLogRotation: "max-size=10m, max-file=2",
      autoSleepMinutes: state.autoSleepMinutes,
      idleRemainingSec,
      singleAndroidImage: REDROID_IMAGE,
    },
    logs: [...state.logs],
  };
}

export async function startAndroidEmulator(): Promise<{ started: boolean; message: string }> {
  if (state.operationInProgress) {
    throw new Error(
      `Sedang menjalankan proses '${state.operationInProgress}'. Tunggu hingga selesai.`
    );
  }

  const limactl = await resolveLimactl();
  if (!limactl) {
    throw new Error(
      "Lima belum terinstal di macOS. Jalankan 'brew install lima' terlebih dahulu."
    );
  }

  state.operationInProgress = "starting";
  state.lastError = null;
  touchEmulatorActivity();

  void (async () => {
    try {
      const currentVm = await getLimaVmState(limactl);
      const yamlPath = getLimaYamlPath();

      if (currentVm === "not_created") {
        pushLog(
          "info",
          `Membuat VM Linux ARM64 '${VM_NAME}' (RAM cap ${RAM_CAP_GB}GB, Sparse Disk cap ${DISK_CAP_GB}GB)... Proses pertama kali butuh 2-4 menit.`
        );
        await runStreamingProcess(
          limactl,
          ["start", `--name=${VM_NAME}`, "--tty=false", yamlPath],
          `limactl start --name=${VM_NAME} lima-shipbrick-android.yaml`
        );
      } else if (currentVm !== "running") {
        pushLog("info", `Menyalakan VM '${VM_NAME}'...`);
        await runStreamingProcess(
          limactl,
          ["start", "--tty=false", VM_NAME],
          `limactl start ${VM_NAME}`
        );
      } else {
        pushLog("info", `VM '${VM_NAME}' sudah berjalan.`);
      }

      // Ensure binder_linux module is loaded
      pushLog("info", "Memeriksa modul kernel Android (binder_linux) di dalam VM...");
      await runInVm(
        limactl,
        `sudo modprobe binder_linux devices="binder,hwbinder,vndbinder" || true; ls -l /dev/binder || true`
      );

      // Safeguard #1: If ephemeral mode is enabled, wipe /data before starting clean Android
      if (state.ephemeralMode) {
        pushLog(
          "info",
          "[Pengaman #1] Mode Ephemeral aktif — membersihkan /var/lib/shipbrick-redroid/data..."
        );
        await runInVm(
          limactl,
          `sudo docker rm -f ${REDROID_CONTAINER} 2>/dev/null || true; sudo rm -rf /var/lib/shipbrick-redroid/data/*`
        );
      } else {
        await runInVm(
          limactl,
          `sudo docker rm -f ${REDROID_CONTAINER} 2>/dev/null || true`
        );
      }

      // Start ReDroid ARM64 container (low-RAM config: 540x1140 @ 30fps, memory cap 1800m, log rotation)
      pushLog(
        "info",
        `Menjalankan container Android 12 ARM64 (${REDROID_IMAGE}) dengan limit RAM 1.8GB & log rotation...`
      );
      await runStreamingProcess(
        limactl,
        [
          "shell",
          VM_NAME,
          "--",
          "bash",
          "-lc",
          [
            `sudo docker run -d --name ${REDROID_CONTAINER}`,
            `--privileged`,
            `--memory=1800m`,
            `--log-driver=json-file --log-opt max-size=10m --log-opt max-file=2`,
            `-v /var/lib/shipbrick-redroid/data:/data`,
            `-p 127.0.0.1:${ADB_PORT}:5555`,
            REDROID_IMAGE,
            `androidboot.redroid_gpu_mode=guest`,
            `androidboot.redroid_width=540`,
            `androidboot.redroid_height=1140`,
            `androidboot.redroid_dpi=240`,
            `androidboot.redroid_fps=30`,
          ].join(" "),
        ],
        `docker run ${REDROID_CONTAINER}`
      );

      // Start ws-scrcpy web streaming bridge
      pushLog(
        "info",
        `Menjalankan browser stream bridge (${SCRCPY_CONTAINER}) pada port ${STREAM_PORT}...`
      );
      await runInVm(
        limactl,
        `sudo docker rm -f ${SCRCPY_CONTAINER} 2>/dev/null || true`
      );

      let scrcpyStarted = false;
      for (const img of SCRCPY_IMAGES) {
        try {
          await runStreamingProcess(
            limactl,
            [
              "shell",
              VM_NAME,
              "--",
              "bash",
              "-lc",
              [
                `sudo docker run -d --name ${SCRCPY_CONTAINER}`,
                `--network host`,
                `--memory=300m`,
                `--log-driver=json-file --log-opt max-size=10m --log-opt max-file=2`,
                img,
              ].join(" "),
            ],
            `docker run ${SCRCPY_CONTAINER} (${img})`
          );
          scrcpyStarted = true;
          break;
        } catch (err) {
          pushLog(
            "warn",
            `Image ${img} gagal dijalankan (${
              err instanceof Error ? err.message : "unknown"
            }), mencoba fallback...`
          );
        }
      }

      if (!scrcpyStarted) {
        throw new Error(
          "Gagal menjalankan container ws-scrcpy web bridge."
        );
      }

      // Wait for Android ADB inside VM & connect ws-scrcpy
      pushLog("info", "Menunggu Android booting & menyambungkan ADB internal (di dalam VM)...");
      for (let attempt = 1; attempt <= 20; attempt++) {
        const res = await runInVm(
          limactl,
          `adb connect 127.0.0.1:${ADB_PORT} 2>&1 || true; sudo docker exec ${SCRCPY_CONTAINER} adb connect 127.0.0.1:${ADB_PORT} 2>&1 || true`,
          10_000
        );
        if (
          res.stdout.includes("connected to") ||
          res.stdout.includes("already connected")
        ) {
          pushLog("success", `✓ Android ADB internal terhubung (${res.stdout.trim().split("\n")[0]})`);
          break;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }

      touchEmulatorActivity();
      pushLog(
        "success",
        `✓ Emulator Android ringan siap digunakan di browser: http://127.0.0.1:${STREAM_PORT}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyalakan emulator Android.";
      state.lastError = msg;
      pushLog("error", `✗ ${msg}`);
    } finally {
      state.operationInProgress = null;
    }
  })();

  return {
    started: true,
    message: "Proses startup Emulator Android dimulai. Pantau progres di panel log.",
  };
}

export async function stopAndroidEmulator(reason = "Manual stop"): Promise<void> {
  if (state.operationInProgress) {
    throw new Error(
      `Sedang menjalankan proses '${state.operationInProgress}'. Tunggu hingga selesai.`
    );
  }
  const limactl = await resolveLimactl();
  if (!limactl) return;

  state.operationInProgress = "stopping";
  state.lastError = null;
  try {
    pushLog("info", `Menghentikan Emulator Android (${reason})...`);
    const currentVm = await getLimaVmState(limactl);
    if (currentVm === "running") {
      await runInVm(
        limactl,
        `sudo docker rm -f ${SCRCPY_CONTAINER} ${REDROID_CONTAINER} 2>/dev/null || true`,
        15_000
      );
      if (state.ephemeralMode) {
        pushLog(
          "info",
          "[Pengaman #1] Mode Ephemeral: membersihkan data Android agar storage tetap ramping..."
        );
        await runInVm(
          limactl,
          `sudo rm -rf /var/lib/shipbrick-redroid/data/*`,
          15_000
        );
      }
      await runStreamingProcess(
        limactl,
        ["stop", VM_NAME],
        `limactl stop ${VM_NAME}`
      );
    }
    pushLog("success", "✓ VM & Emulator dihentikan. Pemakaian RAM sekarang 0 MB.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghentikan emulator.";
    state.lastError = msg;
    pushLog("error", `✗ ${msg}`);
    throw err;
  } finally {
    state.operationInProgress = null;
  }
}

export async function resetEmulatorDataAndPrune(): Promise<{ vmDiskActualMb: number }> {
  if (state.operationInProgress) {
    throw new Error(
      `Sedang menjalankan proses '${state.operationInProgress}'. Tunggu hingga selesai.`
    );
  }
  const limactl = await resolveLimactl();
  if (!limactl) {
    throw new Error("Lima belum terinstal.");
  }

  state.operationInProgress = "resetting";
  state.lastError = null;
  try {
    const currentVm = await getLimaVmState(limactl);
    if (currentVm !== "running") {
      throw new Error(
        "VM sedang mati. Nyalakan emulator terlebih dahulu untuk mereset /data dan prune cache Docker, atau gunakan tombol Hapus VM untuk menghapus total."
      );
    }
    pushLog(
      "info",
      "[Pengaman #1 & #2] Mereset /data Android & membersihkan cache container/dangling image..."
    );
    await runInVm(
      limactl,
      [
        `sudo docker rm -f ${REDROID_CONTAINER} 2>/dev/null || true`,
        `sudo rm -rf /var/lib/shipbrick-redroid/data/*`,
        `sudo docker container prune -f || true`,
        `sudo docker image prune -f || true`,
        `sudo docker volume prune -f || true`,
      ].join(" && "),
      30_000
    );

    // Relaunch fresh ReDroid cleanly
    await runStreamingProcess(
      limactl,
      [
        "shell",
        VM_NAME,
        "--",
        "bash",
        "-lc",
        [
          `sudo docker run -d --name ${REDROID_CONTAINER}`,
          `--privileged`,
          `--memory=1800m`,
          `--log-driver=json-file --log-opt max-size=10m --log-opt max-file=2`,
          `-v /var/lib/shipbrick-redroid/data:/data`,
          `-p 127.0.0.1:${ADB_PORT}:5555`,
          REDROID_IMAGE,
          `androidboot.redroid_gpu_mode=guest`,
          `androidboot.redroid_width=540`,
          `androidboot.redroid_height=1140`,
          `androidboot.redroid_dpi=240`,
          `androidboot.redroid_fps=30`,
        ].join(" "),
      ],
      `docker run ${REDROID_CONTAINER} (fresh)`
    );

    await new Promise((r) => setTimeout(r, 4000));
    await runInVm(
      limactl,
      `adb connect 127.0.0.1:${ADB_PORT} || true; sudo docker exec ${SCRCPY_CONTAINER} adb connect 127.0.0.1:${ADB_PORT} || true`,
      10_000
    );

    touchEmulatorActivity();
    const vmDiskActualMb = await getVmDiskActualMb();
    pushLog(
      "success",
      `✓ Data Android di-reset bersih & cache Docker di-prune (Disk VM saat ini: ${vmDiskActualMb} MB).`
    );
    return { vmDiskActualMb };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal reset data emulator.";
    state.lastError = msg;
    pushLog("error", `✗ ${msg}`);
    throw err;
  } finally {
    state.operationInProgress = null;
  }
}

export async function installApkFromBuffer(
  fileName: string,
  buffer: Buffer
): Promise<{ output: string }> {
  if (state.operationInProgress) {
    throw new Error(
      `Sedang menjalankan proses '${state.operationInProgress}'. Tunggu hingga selesai.`
    );
  }
  const limactl = await resolveLimactl();
  if (!limactl) {
    throw new Error("Lima belum terinstal.");
  }

  const currentVm = await getLimaVmState(limactl);
  if (currentVm !== "running") {
    throw new Error("Emulator Android belum berjalan. Klik 'Start Android' terlebih dahulu.");
  }

  state.operationInProgress = "installing_apk";
  state.lastError = null;
  touchEmulatorActivity();

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const hostTmp = path.join(os.tmpdir(), `shipbrick-${Date.now()}-${safeName}`);
  const vmTmp = `/tmp/shipbrick-install-${Date.now()}.apk`;

  try {
    pushLog(
      "info",
      `Mengunggah ${safeName} (${(buffer.length / 1024 / 1024).toFixed(1)} MB) ke Emulator Android tanpa ADB lokal...`
    );
    await fs.writeFile(hostTmp, buffer);

    await execFileAsync(limactl, ["copy", hostTmp, `${VM_NAME}:${vmTmp}`], {
      timeout: 60_000,
    });

    await runInVm(limactl, `adb connect 127.0.0.1:${ADB_PORT} || true`, 10_000);
    const { stdout, stderr } = await runInVm(
      limactl,
      `adb -s 127.0.0.1:${ADB_PORT} install -r "${vmTmp}"`,
      120_000
    );

    const output = `${stdout}\n${stderr}`.trim();
    pushLog("success", `✓ Instalasi ${safeName} selesai: ${output}`);
    return { output };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menginstal APK.";
    state.lastError = msg;
    pushLog("error", `✗ ${msg}`);
    throw err;
  } finally {
    await fs.unlink(hostTmp).catch(() => {});
    await runInVm(limactl, `rm -f "${vmTmp}"`, 5000).catch(() => {});
    state.operationInProgress = null;
  }
}

export async function destroyEmulatorVm(): Promise<void> {
  if (state.operationInProgress) {
    throw new Error(
      `Sedang menjalankan proses '${state.operationInProgress}'. Tunggu hingga selesai.`
    );
  }
  const limactl = await resolveLimactl();
  if (!limactl) return;

  state.operationInProgress = "stopping";
  state.lastError = null;
  try {
    pushLog("warn", `Menghapus VM '${VM_NAME}' dan membebaskan seluruh storage...`);
    await runStreamingProcess(
      limactl,
      ["delete", "-f", VM_NAME],
      `limactl delete -f ${VM_NAME}`
    );
    pushLog("success", "✓ VM dihapus total. 100% RAM & storage telah dibebaskan.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus VM.";
    state.lastError = msg;
    pushLog("error", `✗ ${msg}`);
    throw err;
  } finally {
    state.operationInProgress = null;
  }
}

export function startAutoSleepWatcher() {
  if (autoSleepInterval) return;
  autoSleepInterval = setInterval(async () => {
    if (state.autoSleepMinutes <= 0 || state.operationInProgress) return;
    const elapsedMs = Date.now() - state.lastActivityAt;
    if (elapsedMs < state.autoSleepMinutes * 60 * 1000) return;

    const limactl = await resolveLimactl();
    if (!limactl) return;
    const vmState = await getLimaVmState(limactl);
    if (vmState === "running") {
      pushLog(
        "warn",
        `[Pengaman #3] Idle selama ${state.autoSleepMinutes} menit — otomatis mematikan VM untuk mengembalikan RAM ke 0 MB.`
      );
      await stopAndroidEmulator(
        `Auto-Sleep idle ${state.autoSleepMinutes} menit`
      ).catch(() => {});
    }
  }, 30_000);
}
