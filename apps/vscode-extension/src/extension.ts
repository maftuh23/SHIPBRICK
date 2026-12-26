import fs from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import { AdbBridge } from "./adbBridge";
import { EmulatorPanel } from "./emulatorPanel";
import { ShipBrickClient } from "./shipbrickClient";
import { ShipBrickSidebarProvider } from "./sidebarProvider";
import type {
  DeviceLabSnapshot,
  ExtensionLang,
  ShipBrickConfig,
  WebviewCommandMessage,
} from "./types";

function readConfig(): ShipBrickConfig {
  const cfg = vscode.workspace.getConfiguration("shipbrick");
  return {
    language: cfg.get<ExtensionLang>("language", "en"),
    apiUrl: cfg.get<string>("apiUrl", "http://127.0.0.1:4000"),
    webUrl: cfg.get<string>("webUrl", "http://localhost:3000"),
    apiToken: cfg.get<string>("apiToken", ""),
    adbPath: cfg.get<string>("adbPath", ""),
    connectionMode: cfg.get<"direct" | "tunnel">("connectionMode", "direct"),
    localTunnelPort: cfg.get<number>("localTunnelPort", 15555),
    autoConnectAdb: cfg.get<boolean>("autoConnectAdb", true),
    autoHeartbeat: cfg.get<boolean>("autoHeartbeat", true),
  };
}

function t(idText: string, enText: string): string {
  return readConfig().language === "id" ? idText : enText;
}

function findFlutterWorkspaceDir(): string | null {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return null;
  for (const folder of folders) {
    const pubspec = path.join(folder.uri.fsPath, "pubspec.yaml");
    if (fs.existsSync(pubspec)) {
      return folder.uri.fsPath;
    }
  }
  return folders[0].uri.fsPath;
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("SHIPBRICK Device Lab");
  const client = new ShipBrickClient(readConfig);
  const adbBridge = new AdbBridge(readConfig);

  let latestSnapshot: DeviceLabSnapshot = {
    language: readConfig().language,
    serverOnline: false,
    serverError: t(
      "Memeriksa status server SHIPBRICK...",
      "Checking SHIPBRICK server status..."
    ),
    health: null,
    emulator: null,
    adbCliConnected: false,
    adbEndpoint: "127.0.0.1:15555",
    tunnelActive: false,
    checkedAt: new Date().toISOString(),
  };

  let flutterTerminal: vscode.Terminal | null = null;
  let pollTimer: NodeJS.Timeout | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let autoConnectedThisBoot = false;

  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBar.command = "shipbrick.openEmulatorPanel";
  statusBar.text = "$(sync~spin) ShipBrick: Checking...";
  statusBar.tooltip = t(
    "Klik untuk membuka Panel Emulator Android SHIPBRICK di VS Code",
    "Click to open the SHIPBRICK Android Emulator Panel inside VS Code"
  );
  statusBar.show();

  const handleWebviewMessage = async (
    msg: WebviewCommandMessage
  ): Promise<void> => {
    switch (msg.type) {
      case "refresh":
        await refreshSnapshot(true);
        return;
      case "openPanel":
        await vscode.commands.executeCommand("shipbrick.openEmulatorPanel");
        return;
      case "startEmulator":
        await vscode.commands.executeCommand("shipbrick.startEmulator");
        return;
      case "stopEmulator":
        await vscode.commands.executeCommand("shipbrick.stopEmulator");
        return;
      case "resetEmulator":
        await vscode.commands.executeCommand("shipbrick.resetEmulator");
        return;
      case "connectAdb":
        await vscode.commands.executeCommand("shipbrick.connectAdb");
        return;
      case "disconnectAdb":
        await vscode.commands.executeCommand("shipbrick.disconnectAdb");
        return;
      case "runFlutter":
        await vscode.commands.executeCommand("shipbrick.runFlutter");
        return;
      case "installApk":
        await vscode.commands.executeCommand("shipbrick.installApk");
        return;
      case "openDashboard":
        await vscode.commands.executeCommand("shipbrick.openDashboard");
        return;
      case "toggleLanguage": {
        const next: ExtensionLang =
          readConfig().language === "id" ? "en" : "id";
        await vscode.workspace
          .getConfiguration("shipbrick")
          .update("language", next, vscode.ConfigurationTarget.Global);
        await refreshSnapshot();
        return;
      }
      case "copyCommand":
        await vscode.env.clipboard.writeText(msg.command);
        vscode.window.showInformationMessage(
          t(
            `Perintah disalin: ${msg.command}`,
            `Copied command: ${msg.command}`
          )
        );
        return;
    }
  };

  const emulatorPanel = new EmulatorPanel(handleWebviewMessage);
  const sidebarProvider = new ShipBrickSidebarProvider(handleWebviewMessage);

  const updateStatusBar = (snap: DeviceLabSnapshot) => {
    if (!snap.serverOnline) {
      statusBar.text = "$(warning) ShipBrick: Server Offline";
      statusBar.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.errorBackground"
      );
      statusBar.tooltip = `${snap.serverError || t("Server SHIPBRICK belum aktif", "SHIPBRICK server is offline")}\n${t("Klik untuk info & cek ulang.", "Click for details & retry.")}`;
      return;
    }

    statusBar.backgroundColor = undefined;
    const emu = snap.emulator;
    const isLive = Boolean(
      emu && emu.vmStatus === "running" && emu.androidRunning && emu.scrcpyRunning
    );
    const isBusy = Boolean(
      emu && (emu.operationInProgress || emu.vmStatus === "starting" || emu.vmStatus === "stopping")
    );

    if (isLive && snap.adbCliConnected) {
      statusBar.text = `$(device-mobile) ShipBrick: ADB Ready (${snap.adbEndpoint})`;
      statusBar.tooltip = t(
        "Emulator Android aktif & ADB tersambung! Klik untuk buka layar emulator.",
        "Android emulator is live & ADB connected! Click to open emulator panel."
      );
    } else if (isLive) {
      statusBar.text = "$(device-mobile) ShipBrick: Emulator Live";
      statusBar.tooltip = t(
        "Emulator Android aktif. Klik untuk buka panel & hubungkan ADB.",
        "Android emulator is live. Click to open panel & connect ADB."
      );
    } else if (isBusy) {
      statusBar.text = "$(sync~spin) ShipBrick: Starting Emulator...";
      statusBar.tooltip = t(
        "Sedang menyiapkan VM & ReDroid Android 12...",
        "Preparing Lima VM & ReDroid Android 12..."
      );
    } else {
      statusBar.text = "$(device-mobile) ShipBrick: Online (Idle)";
      statusBar.tooltip = t(
        "Server SHIPBRICK aktif. Emulator sedang mati (0 MB RAM).",
        "SHIPBRICK server is online. Emulator is stopped (0 MB RAM)."
      );
    }
  };

  const broadcastSnapshot = (snap: DeviceLabSnapshot) => {
    latestSnapshot = snap;
    updateStatusBar(snap);
    sidebarProvider.update(snap);
    emulatorPanel.update(snap);
  };

  const ensureServerActiveOrWarn = async (): Promise<boolean> => {
    const res = await client.checkHealth();
    if (!res.online) {
      broadcastSnapshot({
        ...latestSnapshot,
        language: readConfig().language,
        serverOnline: false,
        serverError: res.error,
        health: null,
        emulator: null,
        adbCliConnected: false,
        checkedAt: new Date().toISOString(),
      });
      const retryLabel = t("Cek Ulang", "Recheck");
      const choice = await vscode.window.showErrorMessage(
        `${res.error} ${t("Pastikan server SHIPBRICK aktif terlebih dahulu (docker compose up -d / pnpm dev).", "Please ensure the SHIPBRICK server is running first (docker compose up -d / pnpm dev).")}`,
        "Copy docker compose up -d",
        retryLabel
      );
      if (choice === "Copy docker compose up -d") {
        await vscode.env.clipboard.writeText("docker compose up -d");
      } else if (choice === retryLabel) {
        await refreshSnapshot(true);
      }
      return false;
    }
    return true;
  };

  const refreshSnapshot = async (verbose = false): Promise<DeviceLabSnapshot> => {
    const cfg = readConfig();
    const healthRes = await client.checkHealth();
    if (!healthRes.online) {
      autoConnectedThisBoot = false;
      const offlineSnap: DeviceLabSnapshot = {
        language: cfg.language,
        serverOnline: false,
        serverError: healthRes.error,
        health: null,
        emulator: null,
        adbCliConnected: false,
        adbEndpoint: "127.0.0.1:15555",
        tunnelActive: adbBridge.isTunnelActive(),
        checkedAt: new Date().toISOString(),
      };
      broadcastSnapshot(offlineSnap);
      if (verbose) {
        output.appendLine(`[OFFLINE] ${healthRes.error}`);
      }
      return offlineSnap;
    }

    try {
      const emulator = await client.getEmulatorStatus();
      const endpoint =
        cfg.connectionMode === "tunnel"
          ? `127.0.0.1:${cfg.localTunnelPort}`
          : emulator.adbEndpoint || "127.0.0.1:15555";

      const isLive =
        emulator.vmStatus === "running" &&
        emulator.androidRunning &&
        emulator.scrcpyRunning;

      if (!isLive) {
        autoConnectedThisBoot = false;
      }

      let adbCliConnected = isLive
        ? await adbBridge.isDeviceConnected(endpoint)
        : false;

      if (isLive && !adbCliConnected && cfg.autoConnectAdb && !autoConnectedThisBoot) {
        autoConnectedThisBoot = true;
        try {
          const res = await adbBridge.connect(
            emulator.adbEndpoint || "127.0.0.1:15555",
            emulator.adbTunnelUrl
          );
          adbCliConnected = true;
          output.appendLine(`[ADB AUTO-CONNECT] ${res.endpoint}: ${res.output}`);
        } catch (err) {
          output.appendLine(
            `[ADB AUTO-CONNECT SKIP] ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }

      const snap: DeviceLabSnapshot = {
        language: cfg.language,
        serverOnline: true,
        serverError: null,
        health: healthRes.health,
        emulator,
        adbCliConnected,
        adbEndpoint: endpoint,
        tunnelActive: adbBridge.isTunnelActive(),
        checkedAt: new Date().toISOString(),
      };
      broadcastSnapshot(snap);
      return snap;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t("Gagal membaca status emulator", "Failed to read emulator status");
      output.appendLine(`[ERROR] ${msg}`);
      return latestSnapshot;
    }
  };

  // Register Sidebar View
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ShipBrickSidebarProvider.viewId,
      sidebarProvider
    )
  );

  // React to settings changes (e.g., shipbrick.language or shipbrick.apiUrl)
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("shipbrick")) {
        void refreshSnapshot();
      }
    })
  );

  // Register Commands
  context.subscriptions.push(
    vscode.commands.registerCommand("shipbrick.openEmulatorPanel", async () => {
      const snap = await refreshSnapshot(true);
      emulatorPanel.show(snap);
    }),

    vscode.commands.registerCommand("shipbrick.checkServer", async () => {
      const snap = await refreshSnapshot(true);
      if (snap.serverOnline) {
        vscode.window.showInformationMessage(
          t(
            `Server SHIPBRICK AKTIF (${snap.health?.engine || "hono + postgresql"}).`,
            `SHIPBRICK Server is ONLINE (${snap.health?.engine || "hono + postgresql"}).`
          )
        );
      } else {
        await ensureServerActiveOrWarn();
      }
    }),

    vscode.commands.registerCommand("shipbrick.startEmulator", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      try {
        const res = await client.startEmulator();
        output.appendLine(`[START] ${res.message}`);
        vscode.window.showInformationMessage(
          t(
            res.message,
            "Android Emulator startup initiated. Monitor progress in the panel logs."
          )
        );
        await refreshSnapshot();
        emulatorPanel.show(latestSnapshot);
      } catch (err) {
        vscode.window.showErrorMessage(
          err instanceof Error
            ? err.message
            : t("Gagal menyalakan emulator.", "Failed to start Android emulator.")
        );
      }
    }),

    vscode.commands.registerCommand("shipbrick.stopEmulator", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      try {
        await adbBridge.disconnect(latestSnapshot.adbEndpoint);
        await client.stopEmulator();
        autoConnectedThisBoot = false;
        vscode.window.showInformationMessage(
          t(
            "Emulator Android SHIPBRICK dihentikan (RAM kembali 0 MB).",
            "SHIPBRICK Android Emulator stopped (host RAM restored to 0 MB)."
          )
        );
        await refreshSnapshot();
      } catch (err) {
        vscode.window.showErrorMessage(
          err instanceof Error
            ? err.message
            : t("Gagal menghentikan emulator.", "Failed to stop Android emulator.")
        );
      }
    }),

    vscode.commands.registerCommand("shipbrick.resetEmulator", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      try {
        const res = await client.resetEmulator();
        vscode.window.showInformationMessage(
          t(
            `Partisi /data emulator di-reset & cache Docker di-prune (Disk VM: ${res.vmDiskActualMb} MB).`,
            `Emulator /data partition wiped & Docker cache pruned (VM Disk: ${res.vmDiskActualMb} MB).`
          )
        );
        await refreshSnapshot();
      } catch (err) {
        vscode.window.showErrorMessage(
          err instanceof Error
            ? err.message
            : t("Gagal mereset emulator.", "Failed to reset emulator.")
        );
      }
    }),

    vscode.commands.registerCommand("shipbrick.connectAdb", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      const snap = await refreshSnapshot();
      const emu = snap.emulator;
      if (!emu || !emu.androidRunning) {
        vscode.window.showWarningMessage(
          t(
            "Emulator Android belum menyala. Klik 'Start Android Emulator' terlebih dahulu.",
            "Android Emulator is not running yet. Click 'Start Android Emulator' first."
          )
        );
        return;
      }
      try {
        const res = await adbBridge.connect(
          emu.adbEndpoint || "127.0.0.1:15555",
          emu.adbTunnelUrl
        );
        output.appendLine(`[ADB] ${res.output}`);
        vscode.window.showInformationMessage(
          t(
            `ADB terhubung ke ${res.endpoint}! Sekarang Anda bisa menjalankan Flutter (F5 / flutter run -d ${res.endpoint}).`,
            `ADB connected to ${res.endpoint}! You can now run Flutter (F5 / flutter run -d ${res.endpoint}).`
          )
        );
        await refreshSnapshot();
      } catch (err) {
        vscode.window.showErrorMessage(
          err instanceof Error
            ? err.message
            : t("Gagal menyambungkan ADB.", "Failed to connect ADB.")
        );
      }
    }),

    vscode.commands.registerCommand("shipbrick.disconnectAdb", async () => {
      const msg = await adbBridge.disconnect(latestSnapshot.adbEndpoint);
      autoConnectedThisBoot = false;
      output.appendLine(`[ADB DISCONNECT] ${msg}`);
      vscode.window.showInformationMessage(
        t(`ADB diputus: ${msg}`, `ADB disconnected: ${msg}`)
      );
      await refreshSnapshot();
    }),

    vscode.commands.registerCommand("shipbrick.runFlutter", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      const snap = await refreshSnapshot();
      const emu = snap.emulator;
      if (!emu || !emu.androidRunning || !emu.scrcpyRunning) {
        vscode.window.showWarningMessage(
          t(
            "Emulator Android belum aktif. Jalankan 'ShipBrick: Start Android Emulator' terlebih dahulu.",
            "Android Emulator is not active. Run 'ShipBrick: Start Android Emulator' first."
          )
        );
        return;
      }

      const workspaceDir = findFlutterWorkspaceDir();
      if (!workspaceDir) {
        vscode.window.showErrorMessage(
          t(
            "Buka folder project Flutter di VS Code terlebih dahulu sebelum menjalankan Flutter.",
            "Open a Flutter project folder in VS Code first before running Flutter."
          )
        );
        return;
      }

      let endpoint = snap.adbEndpoint || emu.adbEndpoint || "127.0.0.1:15555";
      if (!snap.adbCliConnected) {
        try {
          const res = await adbBridge.connect(
            emu.adbEndpoint || "127.0.0.1:15555",
            emu.adbTunnelUrl
          );
          endpoint = res.endpoint;
          output.appendLine(`[ADB] ${res.output}`);
        } catch (err) {
          vscode.window.showErrorMessage(
            err instanceof Error
              ? err.message
              : t(
                  "Gagal menyambungkan ADB sebelum menjalankan Flutter.",
                  "Failed to connect ADB before launching Flutter."
                )
          );
          return;
        }
      }

      // Open emulator panel beside the editor to watch Flutter render live
      emulatorPanel.show(latestSnapshot);

      if (!flutterTerminal || flutterTerminal.exitStatus !== undefined) {
        flutterTerminal = vscode.window.createTerminal({
          name: "SHIPBRICK Flutter Run",
          cwd: workspaceDir,
        });
      }
      flutterTerminal.show(true);
      flutterTerminal.sendText(`flutter run -d ${endpoint}`, true);
      output.appendLine(
        `[FLUTTER] Running 'flutter run -d ${endpoint}' in ${workspaceDir}`
      );
      await refreshSnapshot();
    }),

    vscode.commands.registerCommand("shipbrick.installApk", async () => {
      if (!(await ensureServerActiveOrWarn())) return;
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: t("Install APK ke SHIPBRICK", "Install APK to SHIPBRICK"),
        filters: { "Android Package": ["apk"] },
      });
      if (!picked || picked.length === 0) return;

      const apkPath = picked[0].fsPath;
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: t(
            `SHIPBRICK: Menginstal ${path.basename(apkPath)}...`,
            `SHIPBRICK: Installing ${path.basename(apkPath)}...`
          ),
        },
        async () => {
          try {
            const res = await client.installApk(apkPath);
            vscode.window.showInformationMessage(
              t(
                `APK berhasil diinstal! (${res.output || "Success"})`,
                `APK installed successfully! (${res.output || "Success"})`
              )
            );
            await refreshSnapshot();
          } catch (err) {
            vscode.window.showErrorMessage(
              err instanceof Error
                ? err.message
                : t("Gagal menginstal APK.", "Failed to install APK.")
            );
          }
        }
      );
    }),

    vscode.commands.registerCommand("shipbrick.openDashboard", async () => {
      const cfg = readConfig();
      const target = `${cfg.webUrl.replace(/\/+$/, "")}/emulator`;
      await vscode.env.openExternal(vscode.Uri.parse(target));
    })
  );

  // Adaptive background polling (fast when emulator is starting/running, light when idle)
  const schedulePoll = () => {
    const emu = latestSnapshot.emulator;
    const fast = Boolean(
      latestSnapshot.serverOnline &&
        emu &&
        (emu.operationInProgress ||
          emu.vmStatus === "starting" ||
          emu.vmStatus === "stopping" ||
          emulatorPanel.isVisible())
    );
    pollTimer = setTimeout(async () => {
      await refreshSnapshot();
      schedulePoll();
    }, fast ? 3000 : 10_000);
  };

  // Auto-heartbeat so Auto-Sleep doesn't shut down the emulator while coding in VS Code
  heartbeatTimer = setInterval(async () => {
    const cfg = readConfig();
    if (!cfg.autoHeartbeat || !latestSnapshot.serverOnline) return;
    const isRunning = latestSnapshot.emulator?.vmStatus === "running";
    if (!isRunning) return;
    if (emulatorPanel.isVisible() || latestSnapshot.adbCliConnected) {
      await client.sendHeartbeat().catch(() => {});
    }
  }, 45_000);

  void refreshSnapshot().finally(() => schedulePoll());

  context.subscriptions.push(
    output,
    statusBar,
    {
      dispose: () => {
        if (pollTimer) clearTimeout(pollTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        emulatorPanel.dispose();
        adbBridge.dispose();
      },
    }
  );
}

export function deactivate(): void {
  // Cleaned up via context.subscriptions
}
