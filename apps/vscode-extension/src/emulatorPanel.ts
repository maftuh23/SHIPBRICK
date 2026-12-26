import crypto from "node:crypto";
import * as vscode from "vscode";
import type { DeviceLabSnapshot, WebviewCommandMessage } from "./types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class EmulatorPanel {
  public static readonly viewType = "shipbrick.emulatorPanel";
  private panel: vscode.WebviewPanel | null = null;
  private lastSnapshot: DeviceLabSnapshot | null = null;

  constructor(
    private readonly onMessage: (msg: WebviewCommandMessage) => Promise<void>
  ) {}

  isVisible(): boolean {
    return this.panel !== null;
  }

  show(snapshot: DeviceLabSnapshot | null): void {
    this.lastSnapshot = snapshot;
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Beside, true);
      if (snapshot) this.update(snapshot);
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      EmulatorPanel.viewType,
      "SHIPBRICK Android Emulator",
      {
        viewColumn: vscode.ViewColumn.Beside,
        preserveFocus: true,
      },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );

    this.panel.webview.html = this.buildHtml(this.panel.webview);

    this.panel.webview.onDidReceiveMessage(async (msg: WebviewCommandMessage) => {
      await this.onMessage(msg);
    });

    this.panel.onDidDispose(() => {
      this.panel = null;
    });

    if (snapshot) {
      this.update(snapshot);
    }
  }

  update(snapshot: DeviceLabSnapshot): void {
    this.lastSnapshot = snapshot;
    if (!this.panel) return;
    void this.panel.webview.postMessage({
      type: "snapshot",
      snapshot,
    });
  }

  dispose(): void {
    if (this.panel) {
      this.panel.dispose();
      this.panel = null;
    }
  }

  private buildHtml(_webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString("hex");
    const initialJson = escapeHtml(JSON.stringify(this.lastSnapshot));

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; frame-src http://localhost:* http://127.0.0.1:* https:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <title>SHIPBRICK Android Emulator</title>
  <style>
    :root {
      --bg: #FAF6EE;
      --ink: #111111;
      --yellow: #FFE500;
      --green: #42E695;
      --cyan: #4CC9F0;
      --red: #FF5C5C;
      --dark: #141414;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: var(--dark);
      color: #FAF6EE;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
    }
    .topbar {
      background: var(--ink);
      border-bottom: 3px solid var(--yellow);
      padding: 10px 12px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 800;
      font-size: 13px;
      letter-spacing: 0.04em;
    }
    .badge {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 7px;
      border: 1.5px solid #FFFFFF;
      text-transform: uppercase;
    }
    .badge.ok { background: var(--green); color: var(--ink); border-color: var(--ink); }
    .badge.warn { background: var(--yellow); color: var(--ink); border-color: var(--ink); }
    .badge.err { background: var(--red); color: #FFFFFF; border-color: #FFFFFF; }
    .badge.cyan { background: var(--cyan); color: var(--ink); border-color: var(--ink); }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    button {
      border: 2px solid var(--ink);
      background: #FFFFFF;
      color: var(--ink);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 800;
      padding: 5px 9px;
      cursor: pointer;
      box-shadow: 2px 2px 0px #000000;
    }
    button:hover:not(:disabled) { transform: translate(-1px, -1px); }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-yellow { background: var(--yellow); }
    .btn-green { background: var(--green); }
    .btn-cyan { background: var(--cyan); }
    .btn-red { background: var(--red); color: #FFFFFF; }
    .stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #18181B;
      position: relative;
      overflow: hidden;
      padding: 8px;
    }
    iframe {
      width: 100%;
      height: 100%;
      border: 3px solid var(--yellow);
      background: #000000;
    }
    .card {
      max-width: 460px;
      background: var(--bg);
      color: var(--ink);
      border: 3px solid var(--ink);
      box-shadow: 6px 6px 0px var(--yellow);
      padding: 20px;
      text-align: left;
    }
    .card.error-card {
      box-shadow: 6px 6px 0px var(--red);
    }
    .card h2 {
      margin: 0 0 8px 0;
      font-size: 18px;
    }
    .card p {
      margin: 0 0 12px 0;
      font-size: 12px;
      line-height: 1.5;
      color: #333333;
    }
    .cmd-box {
      background: var(--dark);
      color: #FAF6EE;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      padding: 10px;
      border: 2px solid var(--ink);
      margin-bottom: 12px;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .footer-logs {
      border-top: 2px solid #333333;
      background: #0E0E10;
      max-height: 135px;
      display: flex;
      flex-direction: column;
    }
    .footer-header {
      padding: 4px 10px;
      background: #1E1E22;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      font-weight: 700;
      display: flex;
      justify-content: space-between;
      color: var(--yellow);
    }
    .log-list {
      overflow-y: auto;
      padding: 6px 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .log-success { color: var(--green); }
    .log-error { color: var(--red); }
    .log-warn { color: var(--yellow); }
    .log-cmd { color: var(--cyan); }
    .log-info { color: #E4E4E7; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="topbar">
    <div class="brand">
      <span>SHIPBRICK EMULATOR</span>
      <span id="serverBadge" class="badge warn">CHECKING...</span>
      <span id="emuBadge" class="badge">OFFLINE</span>
      <span id="adbBadge" class="badge">ADB: IDLE</span>
    </div>
    <div class="actions">
      <button id="btnStart" class="btn-yellow">Start</button>
      <button id="btnStop" class="btn-red">Stop</button>
      <button id="btnAdb" class="btn-cyan">Connect ADB</button>
      <button id="btnFlutter" class="btn-green">Run Flutter</button>
      <button id="btnApk">Install APK</button>
      <button id="btnReload">Reload</button>
      <button id="btnRefresh">Refresh</button>
      <button id="btnLang" title="Switch EN / ID">EN | ID</button>
    </div>
  </div>

  <div class="stage">
    <iframe
      id="streamFrame"
      class="hidden"
      title="SHIPBRICK Android Stream"
      allow="clipboard-read; clipboard-write"
    ></iframe>

    <div id="offlineCard" class="card error-card hidden">
      <h2 id="offlineTitle">SHIPBRICK Server Is Not Running</h2>
      <p id="offlineMsg">
        This VS Code extension requires an active SHIPBRICK server to control the Android Emulator, ADB bridge, and screen stream.
      </p>
      <div class="cmd-box">docker compose up -d
# or run locally:
cd apps/api &amp;&amp; pnpm dev</div>
      <div class="actions">
        <button id="btnRetryServer" class="btn-yellow">Recheck Server</button>
        <button id="btnCopyDocker">Copy docker compose</button>
      </div>
    </div>

    <div id="idleCard" class="card hidden">
      <h2 id="idleTitle">Android Emulator Is Stopped (0 MB RAM)</h2>
      <p id="idleDesc">
        SHIPBRICK server is online! Click <strong>Start Android Emulator</strong> to boot ReDroid Android 12, then connect ADB and run Flutter directly inside VS Code.
      </p>
      <div class="actions">
        <button id="btnStartMain" class="btn-yellow">Start Android Emulator</button>
        <button id="btnOpenWeb">Open Web Dashboard</button>
      </div>
    </div>
  </div>

  <div class="footer-logs">
    <div class="footer-header">
      <span id="logHeaderTitle">DEVICE LAB LOGS · AUTO-HEARTBEAT ACTIVE</span>
      <span id="metaInfo">RAM CAP: 2.5GB · DISK CAP: 15GB</span>
    </div>
    <div id="logList" class="log-list"></div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let currentStreamUrl = "";

    const el = (id) => document.getElementById(id);
    const post = (type, extra) => vscode.postMessage({ type, ...(extra || {}) });

    el("btnStart").onclick = () => post("startEmulator");
    el("btnStartMain").onclick = () => post("startEmulator");
    el("btnStop").onclick = () => post("stopEmulator");
    el("btnAdb").onclick = () => post("connectAdb");
    el("btnFlutter").onclick = () => post("runFlutter");
    el("btnApk").onclick = () => post("installApk");
    el("btnRefresh").onclick = () => post("refresh");
    el("btnRetryServer").onclick = () => post("refresh");
    el("btnOpenWeb").onclick = () => post("openDashboard");
    el("btnLang").onclick = () => post("toggleLanguage");
    el("btnCopyDocker").onclick = () => post("copyCommand", { command: "docker compose up -d" });
    el("btnReload").onclick = () => {
      const frame = el("streamFrame");
      if (currentStreamUrl) {
        frame.src = currentStreamUrl + (currentStreamUrl.includes("?") ? "&" : "?") + "t=" + Date.now();
      }
    };

    function render(snapshot) {
      if (!snapshot) return;
      const isId = snapshot.language === "id";
      const t = (idText, enText) => (isId ? idText : enText);

      el("btnLang").textContent = isId ? "ID | en" : "EN | id";
      el("btnReload").textContent = t("Reload Layar", "Reload Screen");
      el("offlineTitle").textContent = t("Server SHIPBRICK Belum Aktif", "SHIPBRICK Server Is Not Running");
      el("btnRetryServer").textContent = t("Cek Ulang Server", "Recheck Server");
      el("btnStartMain").textContent = t("Start Emulator Android", "Start Android Emulator");
      el("btnOpenWeb").textContent = t("Buka Dashboard Web", "Open Web Dashboard");

      const serverBadge = el("serverBadge");
      const emuBadge = el("emuBadge");
      const adbBadge = el("adbBadge");
      const streamFrame = el("streamFrame");
      const offlineCard = el("offlineCard");
      const idleCard = el("idleCard");

      if (!snapshot.serverOnline) {
        serverBadge.textContent = "SERVER: OFFLINE";
        serverBadge.className = "badge err";
        emuBadge.textContent = "UNAVAILABLE";
        emuBadge.className = "badge";
        adbBadge.textContent = "ADB: —";
        adbBadge.className = "badge";

        streamFrame.classList.add("hidden");
        idleCard.classList.add("hidden");
        offlineCard.classList.remove("hidden");
        el("offlineMsg").textContent =
          snapshot.serverError ||
          t(
            "Server SHIPBRICK belum aktif. Jalankan server terlebih dahulu lalu klik Cek Ulang Server.",
            "SHIPBRICK server is offline. Start the server first, then click Recheck Server."
          );

        ["btnStart", "btnStop", "btnAdb", "btnFlutter", "btnApk", "btnReload"].forEach((id) => {
          el(id).disabled = true;
        });
        return;
      }

      serverBadge.textContent = "SERVER: ONLINE";
      serverBadge.className = "badge ok";
      offlineCard.classList.add("hidden");

      const emu = snapshot.emulator;
      const isLive = Boolean(emu && emu.vmStatus === "running" && emu.androidRunning && emu.scrcpyRunning);
      const isBusy = Boolean(
        emu && (emu.operationInProgress || emu.vmStatus === "starting" || emu.vmStatus === "stopping")
      );

      emuBadge.textContent = isLive
        ? "LIVE · 540x1140"
        : isBusy
          ? (emu.operationInProgress || emu.vmStatus).toUpperCase()
          : "OFFLINE · 0 MB";
      emuBadge.className = isLive ? "badge ok" : isBusy ? "badge warn" : "badge";

      adbBadge.textContent = snapshot.adbCliConnected
        ? "ADB: " + snapshot.adbEndpoint
        : emu && emu.hostAdbReachable
          ? "ADB PORT READY"
          : "ADB: IDLE";
      adbBadge.className = snapshot.adbCliConnected
        ? "badge cyan"
        : emu && emu.hostAdbReachable
          ? "badge warn"
          : "badge";

      el("btnStart").disabled = isLive || isBusy || Boolean(emu && !emu.limaInstalled);
      el("btnStop").disabled = !emu || emu.vmStatus === "stopped" || emu.vmStatus === "not_created" || isBusy;
      el("btnAdb").disabled = !isLive;
      el("btnFlutter").disabled = !isLive;
      el("btnApk").disabled = !isLive;
      el("btnReload").disabled = !isLive;

      if (isLive && emu) {
        idleCard.classList.add("hidden");
        streamFrame.classList.remove("hidden");
        if (currentStreamUrl !== emu.streamUrl) {
          currentStreamUrl = emu.streamUrl;
          streamFrame.src = emu.streamUrl;
        }
      } else {
        streamFrame.classList.add("hidden");
        currentStreamUrl = "";
        streamFrame.removeAttribute("src");
        idleCard.classList.remove("hidden");
        el("idleTitle").textContent = isBusy
          ? t("Sedang Menyiapkan Emulator Android...", "Preparing Android Emulator...")
          : emu && !emu.limaInstalled
            ? t("Lima Belum Terinstal di Host", "Lima Is Not Installed on Host")
            : t("Emulator Android Sedang Mati (0 MB RAM)", "Android Emulator Is Stopped (0 MB RAM)");
        el("idleDesc").textContent = isBusy
          ? t(
              "Harap tunggu — memproses micro-VM Lima, ReDroid Android 12, dan ws-scrcpy...",
              "Please wait — provisioning Lima micro-VM, ReDroid Android 12, and ws-scrcpy..."
            )
          : emu && !emu.limaInstalled
            ? t(
                "Instal Lima terlebih dahulu di host macOS (brew install lima) agar Device Lab dapat berjalan.",
                "Install Lima on macOS first (brew install lima) to run the local Device Lab."
              )
            : t(
                "Server SHIPBRICK aktif! Klik Start Emulator Android untuk menyalakan layar Android di panel ini dan hubungkan Flutter Hot Reload.",
                "SHIPBRICK server is online! Click Start Android Emulator to show the live Android screen in this panel and connect Flutter Hot Reload."
              );
        el("btnStartMain").disabled = isBusy || Boolean(emu && !emu.limaInstalled);
      }

      if (emu) {
        const diskGb = (emu.safeguards.vmDiskActualMb / 1024).toFixed(2);
        const idleText =
          emu.safeguards.idleRemainingSec !== null
            ? " · SLEEP: " + Math.floor(emu.safeguards.idleRemainingSec / 60) + "m"
            : "";
        el("metaInfo").textContent =
          "DISK: " + diskGb + "/" + emu.safeguards.diskCapGb + "GB · RAM CAP: " + emu.safeguards.ramCapGb + "GB" + idleText;

        const logList = el("logList");
        const logs = (emu.logs || []).slice(-35);
        logList.innerHTML = logs.length
          ? logs
              .map(
                (entry) =>
                  '<div class="log-' +
                  entry.level +
                  '">[' +
                  String(entry.ts || "").slice(11, 19) +
                  "] " +
                  String(entry.message || "")
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;") +
                  "</div>"
              )
              .join("")
          : '<div class="log-info">' + t("Belum ada log emulator.", "No emulator logs yet.") + "</div>";
        logList.scrollTop = logList.scrollHeight;
      }
    }

    window.addEventListener("message", (event) => {
      if (event.data && event.data.type === "snapshot") {
        render(event.data.snapshot);
      }
    });

    try {
      const initial = JSON.parse(${JSON.stringify(initialJson)}.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
      if (initial) render(initial);
    } catch {}
    post("refresh");
  </script>
</body>
</html>`;
  }
}
