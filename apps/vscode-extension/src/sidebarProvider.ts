import crypto from "node:crypto";
import * as vscode from "vscode";
import type { DeviceLabSnapshot, WebviewCommandMessage } from "./types";

export class ShipBrickSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewId = "shipbrick.deviceLabView";
  private view: vscode.WebviewView | null = null;
  private lastSnapshot: DeviceLabSnapshot | null = null;

  constructor(
    private readonly onMessage: (msg: WebviewCommandMessage) => Promise<void>
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
    };

    webviewView.webview.html = this.buildHtml();

    webviewView.webview.onDidReceiveMessage(
      async (msg: WebviewCommandMessage) => {
        await this.onMessage(msg);
      }
    );

    webviewView.onDidDispose(() => {
      this.view = null;
    });

    if (this.lastSnapshot) {
      this.update(this.lastSnapshot);
    }
  }

  update(snapshot: DeviceLabSnapshot): void {
    this.lastSnapshot = snapshot;
    if (!this.view) return;
    void this.view.webview.postMessage({
      type: "snapshot",
      snapshot,
    });
  }

  private buildHtml(): string {
    const nonce = crypto.randomBytes(16).toString("hex");
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <style>
    :root {
      --bg: #FAF6EE;
      --ink: #111111;
      --yellow: #FFE500;
      --green: #42E695;
      --cyan: #4CC9F0;
      --red: #FF5C5C;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 10px;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: var(--ink);
      background: var(--bg);
      font-size: 12px;
    }
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .header-brand {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 900;
      background: var(--ink);
      color: var(--yellow);
      padding: 3px 7px;
    }
    .lang-btn {
      width: auto;
      padding: 3px 7px;
      font-size: 10px;
      box-shadow: 2px 2px 0px var(--ink);
    }
    .box {
      background: #FFFFFF;
      border: 2.5px solid var(--ink);
      box-shadow: 3px 3px 0px var(--ink);
      padding: 10px;
      margin-bottom: 10px;
    }
    .box.yellow { background: var(--yellow); }
    .box.danger { background: #FFE4E4; border-color: var(--red); }
    .title {
      font-weight: 900;
      font-size: 12px;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      margin-bottom: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .pill {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 6px;
      border: 1.5px solid var(--ink);
      background: #F1EADC;
    }
    .pill.ok { background: var(--green); }
    .pill.err { background: var(--red); color: #FFFFFF; }
    .pill.warn { background: var(--yellow); }
    .pill.cyan { background: var(--cyan); }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 4px 0;
      border-bottom: 1px dashed rgba(17,17,17,0.2);
      font-size: 11px;
    }
    .row:last-child { border-bottom: none; }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-weight: 700;
    }
    .btn-stack {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .btn-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    button {
      width: 100%;
      border: 2px solid var(--ink);
      background: #FFFFFF;
      color: var(--ink);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 800;
      padding: 7px 8px;
      cursor: pointer;
      box-shadow: 2px 2px 0px var(--ink);
      text-align: center;
    }
    button:hover:not(:disabled) { transform: translate(-1px, -1px); }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-yellow { background: var(--yellow); }
    .btn-green { background: var(--green); }
    .btn-cyan { background: var(--cyan); }
    .btn-red { background: var(--red); color: #FFFFFF; }
    .steps {
      margin: 0;
      padding-left: 16px;
      font-size: 11px;
      line-height: 1.55;
    }
    .steps li { margin-bottom: 4px; }
    .err-text {
      font-size: 11px;
      color: #991B1B;
      font-weight: 600;
      margin: 4px 0 8px 0;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="header-bar">
    <span class="header-brand">SHIPBRICK LAB</span>
    <button id="btnLang" class="lang-btn">EN | id</button>
  </div>

  <!-- Server Health Card (Priority #1) -->
  <div id="serverCard" class="box">
    <div class="title">
      <span id="serverCardTitle">1. SHIPBRICK Server</span>
      <span id="serverPill" class="pill warn">CHECKING</span>
    </div>
    <div id="serverErrBox" class="hidden">
      <div id="serverErrText" class="err-text"></div>
      <button id="btnCopyStart" class="btn-yellow">Copy: docker compose up -d</button>
    </div>
    <div id="serverOkBox" class="hidden">
      <div class="row"><span>Engine</span><span id="engineVal" class="mono">—</span></div>
      <div class="row"><span>Emulator</span><span id="emuPill" class="pill">OFFLINE</span></div>
      <div class="row"><span>ADB Local</span><span id="adbPill" class="pill">IDLE</span></div>
      <div class="row"><span>Endpoint</span><span id="endpointVal" class="mono">127.0.0.1:15555</span></div>
    </div>
  </div>

  <!-- Primary Actions -->
  <div class="box yellow">
    <div class="title">
      <span id="controlsTitle">2. VS Code Screen &amp; Controls</span>
    </div>
    <div class="btn-stack">
      <button id="btnOpenPanel" class="btn-cyan">Open Emulator Inside VS Code</button>
      <div class="btn-grid">
        <button id="btnStart" class="btn-green">Start Android</button>
        <button id="btnStop" class="btn-red">Stop (0 MB)</button>
      </div>
      <div class="btn-grid">
        <button id="btnConnectAdb">Connect ADB</button>
        <button id="btnDisconnectAdb">Disconnect</button>
      </div>
      <button id="btnRunFlutter" class="btn-green">Run Flutter (Hot Reload)</button>
      <div class="btn-grid">
        <button id="btnApk">Install .apk</button>
        <button id="btnReset">Reset /data</button>
      </div>
      <div class="btn-grid">
        <button id="btnRefresh">Refresh</button>
        <button id="btnWeb">Web UI</button>
      </div>
    </div>
  </div>

  <!-- Step-by-Step Quick Guide -->
  <div class="box">
    <div class="title"><span id="stepsTitle">Flutter Step-by-Step</span></div>
    <ol id="stepsList" class="steps"></ol>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const el = (id) => document.getElementById(id);
    const post = (type, extra) => vscode.postMessage({ type, ...(extra || {}) });

    el("btnOpenPanel").onclick = () => post("openPanel");
    el("btnStart").onclick = () => post("startEmulator");
    el("btnStop").onclick = () => post("stopEmulator");
    el("btnConnectAdb").onclick = () => post("connectAdb");
    el("btnDisconnectAdb").onclick = () => post("disconnectAdb");
    el("btnRunFlutter").onclick = () => post("runFlutter");
    el("btnApk").onclick = () => post("installApk");
    el("btnReset").onclick = () => post("resetEmulator");
    el("btnRefresh").onclick = () => post("refresh");
    el("btnWeb").onclick = () => post("openDashboard");
    el("btnLang").onclick = () => post("toggleLanguage");
    el("btnCopyStart").onclick = () => post("copyCommand", { command: "docker compose up -d" });

    function render(snapshot) {
      if (!snapshot) return;
      const isId = snapshot.language === "id";
      const t = (idText, enText) => (isId ? idText : enText);

      el("btnLang").textContent = isId ? "ID | en" : "EN | id";
      el("serverCardTitle").textContent = t("1. Server SHIPBRICK", "1. SHIPBRICK Server");
      el("controlsTitle").textContent = t("2. Layar & Kontrol VS Code", "2. VS Code Screen & Controls");
      el("btnOpenPanel").textContent = t("Buka Layar Emulator di VS Code", "Open Emulator Inside VS Code");
      el("stepsTitle").textContent = t("Step-by-Step Flutter", "Flutter Step-by-Step");
      el("stepsList").innerHTML = isId
        ? '<li>Pastikan <strong>Server SHIPBRICK</strong> status <span class="mono">ONLINE</span>.</li>' +
          '<li>Klik <strong>Start Android</strong> lalu <strong>Buka Layar Emulator di VS Code</strong>.</li>' +
          '<li>Klik <strong>Connect ADB</strong> (otomatis <span class="mono">adb connect 127.0.0.1:15555</span>).</li>' +
          '<li>Klik <strong>Run Flutter</strong> atau tekan <span class="mono">F5</span> &amp; pilih device <span class="mono">127.0.0.1:15555</span> untuk Hot Reload penuh!</li>'
        : '<li>Make sure <strong>SHIPBRICK Server</strong> status is <span class="mono">ONLINE</span>.</li>' +
          '<li>Click <strong>Start Android</strong>, then <strong>Open Emulator Inside VS Code</strong>.</li>' +
          '<li>Click <strong>Connect ADB</strong> (runs <span class="mono">adb connect 127.0.0.1:15555</span>).</li>' +
          '<li>Click <strong>Run Flutter</strong> or press <span class="mono">F5</span> &amp; pick <span class="mono">127.0.0.1:15555</span> for full Hot Reload!</li>';

      const serverCard = el("serverCard");
      const serverPill = el("serverPill");
      const serverErrBox = el("serverErrBox");
      const serverOkBox = el("serverOkBox");

      if (!snapshot.serverOnline) {
        serverCard.className = "box danger";
        serverPill.textContent = "OFFLINE";
        serverPill.className = "pill err";
        serverErrBox.classList.remove("hidden");
        serverOkBox.classList.add("hidden");
        el("serverErrText").textContent =
          snapshot.serverError || t("Server SHIPBRICK belum aktif.", "SHIPBRICK server is offline.");

        ["btnStart", "btnStop", "btnConnectAdb", "btnDisconnectAdb", "btnRunFlutter", "btnApk", "btnReset"].forEach((id) => {
          el(id).disabled = true;
        });
        return;
      }

      serverCard.className = "box";
      serverPill.textContent = "ONLINE";
      serverPill.className = "pill ok";
      serverErrBox.classList.add("hidden");
      serverOkBox.classList.remove("hidden");
      el("engineVal").textContent = (snapshot.health && snapshot.health.engine) || "hono + pg";
      el("endpointVal").textContent = snapshot.adbEndpoint || "127.0.0.1:15555";

      const emu = snapshot.emulator;
      const isLive = Boolean(emu && emu.vmStatus === "running" && emu.androidRunning && emu.scrcpyRunning);
      const isBusy = Boolean(
        emu && (emu.operationInProgress || emu.vmStatus === "starting" || emu.vmStatus === "stopping")
      );

      const emuPill = el("emuPill");
      emuPill.textContent = isLive ? "LIVE" : isBusy ? "BUSY" : "OFFLINE";
      emuPill.className = isLive ? "pill ok" : isBusy ? "pill warn" : "pill";

      const adbPill = el("adbPill");
      adbPill.textContent = snapshot.adbCliConnected
        ? "CONNECTED"
        : emu && emu.hostAdbReachable
          ? "PORT READY"
          : "IDLE";
      adbPill.className = snapshot.adbCliConnected
        ? "pill cyan"
        : emu && emu.hostAdbReachable
          ? "pill warn"
          : "pill";

      el("btnStart").disabled = isLive || isBusy || Boolean(emu && !emu.limaInstalled);
      el("btnStop").disabled = !emu || emu.vmStatus === "stopped" || emu.vmStatus === "not_created" || isBusy;
      el("btnConnectAdb").disabled = !isLive;
      el("btnDisconnectAdb").disabled = !snapshot.adbCliConnected && !snapshot.tunnelActive;
      el("btnRunFlutter").disabled = !isLive;
      el("btnApk").disabled = !isLive;
      el("btnReset").disabled = !isLive || isBusy;
    }

    window.addEventListener("message", (event) => {
      if (event.data && event.data.type === "snapshot") {
        render(event.data.snapshot);
      }
    });

    post("refresh");
  </script>
</body>
</html>`;
  }
}
