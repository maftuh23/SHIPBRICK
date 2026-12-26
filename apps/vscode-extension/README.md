# SHIPBRICK — VS Code Extension (Flutter Device Lab & Emulator)

> 🇬🇧 **English (Default)** | 🇮🇩 [Bahasa Indonesia (README.id.md)](README.id.md)

Official VS Code extension for **SHIPBRICK** that lets you:
- **Monitor SHIPBRICK Server Health** in real time from the Status Bar & Activity Bar Sidebar (automatically warns you if the SHIPBRICK server is offline).
- **Start, stop, and reset the lightweight ReDroid Android Emulator** directly inside VS Code.
- **View & interact with the live Android Emulator screen right beside your Dart/Flutter code (`ViewColumn.Beside`)** without switching back and forth to a browser.
- **Auto-connect ADB (`127.0.0.1:15555`)** and run **`flutter run` with full Hot Reload** in one click.
- **Send automatic keep-awake heartbeats** while coding so Auto-Sleep never turns off the emulator mid-session.
- **Upload & install `.apk` files** directly from VS Code.
- **Bilingual UI (`EN` default / `ID`)** with a 1-click toggle in both the Sidebar and Emulator Panel.

---

## Prerequisites
1. **SHIPBRICK server must be running** (Docker Compose or local):
   ```bash
   docker compose up -d
   # or locally:
   cd apps/api && pnpm dev
   ```
2. **Android `adb`** available in `PATH` or `$ANDROID_HOME/platform-tools/adb` (or set custom path in `shipbrick.adbPath`).
3. **Flutter SDK** installed for the 1-click `Run Flutter` action.

---

## Quick Start (Development Mode — 10 Seconds)
1. Install dependencies and compile:
   ```bash
   cd apps/vscode-extension
   pnpm install
   pnpm run compile
   ```
2. Open the `apps/vscode-extension` folder in VS Code.
3. Press **`F5`** to launch the *Extension Development Host*.
4. Click the **SHIPBRICK** icon in the left Activity Bar (or click the **ShipBrick** indicator in the bottom-right Status Bar).

---

## Build & Install Permanently in VS Code (`.vsix`)
```bash
cd apps/vscode-extension
pnpm install
pnpm run package
code --install-extension shipbrick-vscode-1.0.0.vsix
```

Once installed, open your Flutter project in VS Code:
1. Verify the bottom-right Status Bar shows **`ShipBrick: Online`** (or **`ADB Ready`**).
2. Click the **SHIPBRICK** icon in the Activity Bar -> **Start Android** -> **Open Emulator Inside VS Code**.
3. Click **Connect ADB**, then **Run Flutter (Hot Reload)** (or press `F5` and choose device `127.0.0.1:15555`).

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

## License

Licensed under the **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`PolyForm-Noncommercial-1.0.0`). Free for noncommercial, personal, and educational use. Commercial use or resale is prohibited without written permission from `maftuh23`.
