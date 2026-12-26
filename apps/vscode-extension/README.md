# SHIPBRICK — VS Code Extension (Flutter Device Lab & Emulator)

> 🇬🇧 **English (Default)** | 🇮🇩 [Bahasa Indonesia (README.id.md)](https://github.com/maftuh23/SHIPBRICK/blob/main/apps/vscode-extension/README.id.md)

**Publisher**: `MaftuhIchsan` (**Maftuh Ichsan**)

Run Flutter apps on SHIPBRICK's lightweight Android Emulator with full **Hot Reload** and **view the live Android screen right beside your Dart code inside VS Code** — without switching back and forth to a browser!

![SHIPBRICK VS Code Extension Demo — Side-by-Side Flutter Editor & Android Emulator](https://raw.githubusercontent.com/maftuh23/SHIPBRICK/main/apps/vscode-extension/media/vscode-demo.png)

---

## Key Features
- **Live SHIPBRICK Server Health Guard**: Monitors `GET /api/health` in the VS Code Status Bar & Sidebar and clearly warns you if the SHIPBRICK server is offline.
- **Side-by-Side Android Emulator Inside VS Code (`ViewColumn.Beside`)**: Interact with the live `ws-scrcpy` Android screen right next to `main.dart`.
- **1-Click ADB Connect & Flutter Hot Reload**: Automatically connects `adb connect 127.0.0.1:15555` and runs `flutter run -d 127.0.0.1:15555` (full Hot Reload, Hot Restart, and DevTools).
- **Keep-Awake Auto-Heartbeat**: Sends periodic heartbeats while coding so SHIPBRICK's Auto-Sleep never shuts down your emulator mid-session.
- **Direct `.apk` Upload & Install** + **Bilingual UI (`EN` default / `ID`)**.

---

## Demo Walkthrough (End-to-End Usage)

### 1. Start Your Local SHIPBRICK Server (Required)
```bash
docker compose up -d
# or run backend locally:
cd apps/api && pnpm dev
```
Check the bottom-right Status Bar in VS Code:
- `$(warning) ShipBrick: Server Offline` → Server is not running yet (click to copy start command / recheck).
- `$(device-mobile) ShipBrick: Online (Idle)` → Server is healthy and ready!

### 2. Boot the Android Emulator & Open It Inside VS Code
1. Click the **SHIPBRICK** icon in the left Activity Bar.
2. Click **Start Android** (waits for Lima VM + ReDroid Android 12 + `ws-scrcpy`).
3. Click **Open Emulator Inside VS Code** — the live Android screen opens beside your code editor.

### 3. Connect ADB & Run Flutter with Hot Reload
1. Open your Flutter project folder in VS Code.
2. Click **Connect ADB** (runs `adb connect 127.0.0.1:15555` automatically).
   - Status Bar updates to: **`ShipBrick: ADB Ready (127.0.0.1:15555)`**.
3. Click **Run Flutter (Hot Reload)** (or press **`F5`** and pick device `127.0.0.1:15555`).
4. Edit any Dart widget, press **`Cmd/Ctrl + S`**, and watch Hot Reload update live inside the VS Code Emulator Panel!

---

## Installation

### Option A — Install Directly from VS Code Marketplace (Fastest)
Install directly inside VS Code Extensions (`Cmd/Ctrl+Shift+X` → search **`SHIPBRICK`**) or run:
```bash
code --install-extension MaftuhIchsan.shipbrick-vscode
```
Marketplace page: [MaftuhIchsan.shipbrick-vscode](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)

### Option B — Download `.vsix` from GitHub Releases
1. Download the latest `shipbrick-vscode-*.vsix` from [GitHub Releases](https://github.com/maftuh23/SHIPBRICK/releases).
2. Install into VS Code (or Cursor / Windsurf):
   ```bash
   code --install-extension shipbrick-vscode-1.0.1.vsix
   ```

### Option C — Development Mode (`F5`)
Open `apps/vscode-extension` in VS Code and press **`F5`** to launch an *Extension Development Host*.

---

## Configuration (`settings.json`)
| Key | Default | Description |
| --- | --- | --- |
| `shipbrick.language` | `"en"` | Extension UI language (`"en"` or `"id"`) |
| `shipbrick.apiUrl` | `http://127.0.0.1:4000` | SHIPBRICK Backend API URL |
| `shipbrick.webUrl` | `http://localhost:3000` | SHIPBRICK Web Dashboard URL |
| `shipbrick.connectionMode` | `"direct"` | `"direct"` (local TCP `127.0.0.1:15555`) or `"tunnel"` (WebSocket `/__shipbrick/adb-tunnel`) |
| `shipbrick.adbPath` | `""` | Custom `adb` binary path (leave empty for auto-detect) |
| `shipbrick.autoConnectAdb` | `true` | Automatically run `adb connect` when emulator is running |
| `shipbrick.autoHeartbeat` | `true` | Send keep-awake heartbeats while panel/ADB is active |

---

## Publishing Online (Maintainer Guide)
This repository includes `.github/workflows/publish-vscode-extension.yml`:
1. **GitHub Releases**: Push a tag `vscode-v1.0.1` (or run the workflow manually) — `.vsix` is automatically published to GitHub Releases.
2. **VS Code Marketplace**: Add `VSCE_PAT` in **GitHub Repo → Settings → Secrets → Actions** (Azure DevOps PAT with `Marketplace -> Manage` scope for publisher `MaftuhIchsan`).
3. **Open VSX (Cursor / Windsurf / VSCodium)**: Add `OVSX_PAT` in GitHub Secrets.

---

## License

Licensed under the **[PolyForm Noncommercial License 1.0.0](https://github.com/maftuh23/SHIPBRICK/blob/main/LICENSE)** (`PolyForm-Noncommercial-1.0.0`). Free for noncommercial, personal, and educational use. Commercial use or resale is prohibited without written permission from **Maftuh Ichsan (`MaftuhIchsan`)**.
