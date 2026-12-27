# SHIPBRICK — Mobile CI/CD Platform (Flutter, Kotlin, & Java) + Browser Device Lab

> 🇮🇩 [Bahasa Indonesia (Default)](README.md) | 🇬🇧 **English Version**

[![View Screenshot Demo](https://img.shields.io/badge/📸_View_Screenshot_Demo-Open_Gallery-FFE500?style=for-the-badge&logoColor=111111&labelColor=111111)](docs/DEMO.md)
[![VS Code Marketplace](https://img.shields.io/badge/VS_Code_Marketplace-MaftuhIchsan.shipbrick--vscode-4CC9F0?style=for-the-badge&logo=visualstudiocode&logoColor=white&labelColor=111111)](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-42E695?style=for-the-badge&labelColor=111111)](LICENSE)

Self-hosted **Neobrutalist** Mobile CI/CD platform (a **Codemagic** alternative) for **Flutter, Kotlin, and Java**, designed to automate building, code signing, and publishing to **Google Play Store (Android)** and **Apple App Store / TestFlight (iOS)** via **GitHub Actions or GitLab CI/CD + Fastlane**, complete with **One-Click Git Plugins (GitHub & GitLab OAuth)**, a **6-Step Guided Publish Wizard**, **Local Folder Auto-Detection**, built-in **ID (default) / EN** UI switcher, and a **Lightweight-RAM Browser Android Device Lab**.

---

## Key Features

- **Multi-Stack Mobile CI/CD**: Supports **Flutter** (Android + iOS), **Kotlin** (Android Native / KMP), and **Java** (Android Native Gradle).
- **Flexible Store Targets**: Choose **Play Store & App Store**, **Play Store Only**, or **App Store Only** per project or per release.
- **One-Click Local Project Auto-Detection**: Pick a local project root folder to auto-fill app name, version/build number, Android Application ID, iOS Bundle ID, Apple Team ID, SDK version, and GitLab remote from `pubspec.yaml`, `app/build.gradle(.kts)`, `settings.gradle(.kts)`, `AndroidManifest.xml`, `project.pbxproj`, `.fvmrc`, and `.git/config`.
- **6-Step Zero-Manual Publish Wizard**:
  1. Target platforms, semantic version & auto-incrementing build number, Play Store track / iOS TestFlight target, and bilingual release notes (`id-ID` & `en-US`).
  2. Signing Preflight Gate validating `.jks` Keystore, Google Play Service Account JSON, Apple `.p8`, `.p12`, `.mobileprovision`, and GitLab connectivity.
  3. SDK & quality gate overrides (`analyze`/`lint`, unit tests, obfuscation, `--dart-define`).
  4. Live inspection of auto-generated `.gitlab-ci.yml`, `Fastfile`, `Appfile`, `ExportOptions.plist`, and changelogs.
  5. Sync encrypted secrets to GitLab CI Variables, commit pipeline files, and launch (GitLab CI Live or Simulation Mode).
  6. Real-time Pipeline Monitor via Server-Sent Events (SSE) + `.aab` & `.ipa` artifacts.
- **AES-256-GCM Encrypted Signing Vault**: All keystores, Play JSON keys, Apple certs/profiles, and GitLab/GitHub tokens are encrypted at rest.
- **Git Plugins — One-Click OAuth for GitHub & GitLab (`/integrations`)**:
  - **GitHub OAuth / Classic Token (`ghp_...`)**: scopes `repo`, `workflow`, `read:user`
  - **GitHub Fine-Grained Token (`github_pat_...`)**: `Contents (Read & Write)`, `Workflows (Read & Write)`, `Actions (Read & Write)`, `Metadata (Read-only)`
  - **GitLab OAuth / Token (`glpat-...`)**: scopes `api`, `read_user`, `write_repository`
- **Browser Device Lab — Lightweight-RAM Android Emulator (`/emulator`)**:
  - Runs **ReDroid Android 12 ARM64 + `ws-scrcpy`** inside a lightweight **Lima Linux micro-VM** on Apple Silicon macOS (no Android Studio and no host ADB required) with a built-in iframe-safe HTTP+WebSocket stream proxy (`http://localhost:18001`).
  - **Upload & install `.apk` files directly from the browser**.
  - **Flutter Hot Reload via Local ADB (`127.0.0.1:15555`)** + built-in **ADB-over-WebSocket tunnel** (`/__shipbrick/adb-tunnel`).
  - **3 Automatic Storage & RAM Safeguards**:
    1. **Ephemeral Mode (auto-clean `/data`)** + 1-click **Reset Data & Prune**.
    2. **15 GB Sparse Disk Hard Cap** & single pinned Android image (`redroid/redroid:12.0.0_64only-latest`) + 1-click **Delete VM**.
    3. **Docker Log Rotation (`max-size=10m`, `max-file=2`)** + **Auto-Sleep Idle Timer** (automatically shuts down the VM so host RAM drops back to **0 MB** when idle).
- **VS Code Extension (`apps/vscode-extension`)**: View & control the live Android Emulator right beside your Dart code inside VS Code (no browser switching), with automatic SHIPBRICK server health checks, 1-click `adb connect`, `flutter run` Hot Reload, APK install, keep-awake heartbeat, and `EN | ID` switcher.
- **Bilingual UI (`ID` / `EN`)**: Toggle seamlessly between English and Bahasa Indonesia in the top navigation bar.

---

## Tech Stack

- **Frontend**: Next.js 16 (App Router, TypeScript, Turbopack) + Tailwind CSS v4
- **Backend**: Hono.js (Node.js 22+, TypeScript, Zod validation, SSE real-time logs, HTTP+WS stream & ADB tunnel proxy)
- **Database**: PostgreSQL 16 + Drizzle ORM (auto-initializes schema & auto-migrates columns on startup)
- **Browser Emulator**: Lima (`vz` ARM64) + ReDroid Android 12 + `ws-scrcpy-web`
- **IDE Integration**: VS Code Extension (`apps/vscode-extension`, zero runtime dependencies)

---

## Running Locally (Without Docker — Local PostgreSQL)

### 1. Set Up Local PostgreSQL 16 (macOS / Homebrew)

```bash
brew install postgresql@16
brew services start postgresql@16

# Create shipbrick role and database
/opt/homebrew/opt/postgresql@16/bin/psql -h localhost -d postgres -c "CREATE ROLE shipbrick WITH LOGIN PASSWORD 'replace_with_strong_password';"
/opt/homebrew/opt/postgresql@16/bin/createdb -h localhost -O shipbrick shipbrick
/opt/homebrew/opt/postgresql@16/bin/psql -h localhost -d shipbrick -c 'CREATE EXTENSION IF NOT EXISTS "pgcrypto";'
```

### 2. Configure Environment Files (`.env`)

Copy `.env.example` and replace secrets with strong random keys (e.g. `openssl rand -hex 32`):

```bash
cp .env.example .env
cp .env.example apps/api/.env
echo "API_INTERNAL_URL=http://127.0.0.1:4000" > apps/web/.env.local
```

Ensure `DATABASE_URL` in `apps/api/.env` points to your local PostgreSQL instance:
```env
DATABASE_URL=postgresql://shipbrick:replace_with_strong_password@localhost:5432/shipbrick
```

### 3. Install Dependencies & Start Dev Servers

```bash
# Terminal 1 — Backend API (port 4000)
cd apps/api
pnpm install
pnpm dev

# Terminal 2 — Frontend Web (port 3000)
cd apps/web
pnpm install
pnpm dev
```

Open in your browser:
- **Web Dashboard**: `http://localhost:3000`
- **Git Plugins (GitHub & GitLab OAuth)**: `http://localhost:3000/integrations`
- **Device Lab (Browser Android Emulator)**: `http://localhost:3000/emulator` *(optional, requires `brew install lima` on macOS)*
- **Backend API Health**: `http://localhost:4000/api/health`

---

## Git Plugins — One-Click GitHub & GitLab OAuth (`/integrations`)

![SHIPBRICK Git Plugins — GitHub & GitLab OAuth Demo](docs/assets/07-git-plugins.png)

SHIPBRICK includes a dedicated **Git Plugins** hub so you only authenticate **once** with **GitHub** or **GitLab** via an **OAuth button** (or AES-256-GCM encrypted Quick Connect Token), then pick repositories straight from a dropdown across all projects without pasting tokens manually.

| Provider | Auth Method | Callback / Redirect URL | Required Scopes / Permissions |
| :--- | :--- | :--- | :--- |
| **GitHub** | OAuth App / Classic Token (`ghp_...`) | `http://localhost:3000/api/integrations/github/callback` | `repo`, `workflow`, `read:user` |
| **GitHub** | Fine-Grained Token (`github_pat_...`) | — | `Contents (R/W)`, `Workflows (R/W)`, `Actions (R/W)`, `Metadata (Read-only)` |
| **GitLab** | OAuth App / Access Token (`glpat-...`) | `http://localhost:3000/api/integrations/gitlab/callback` | `api`, `read_user`, `write_repository` |

> Projects linked to **GitHub** automatically generate **`.github/workflows/shipbrick-release.yml`** (GitHub Actions), while **GitLab** projects generate **`.gitlab-ci.yml`** (GitLab CI/CD). Explore the full screenshot gallery in [docs/DEMO.md](docs/DEMO.md).

---

## Running with Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Stop containers:
```bash
docker compose down      # Keeps PostgreSQL volume intact
docker compose down -v   # Resets all PostgreSQL data
```

---

## Flutter Hot Reload & VS Code Extension (View Emulator Inside VS Code)

![SHIPBRICK VS Code Extension Demo — Flutter Hot Reload & Side-by-Side Android Emulator](docs/assets/vscode-demo.png)

Keep your SHIPBRICK server running (`docker compose up -d` or `pnpm dev`), then:

```bash
# 1. Connect local ADB to SHIPBRICK's forwarded ReDroid port & run Flutter
adb connect 127.0.0.1:15555
flutter run -d 127.0.0.1:15555

# 2. (Recommended) Install from VS Code Marketplace (Publisher: MaftuhIchsan)
# https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode
code --install-extension MaftuhIchsan.shipbrick-vscode
```

See [apps/vscode-extension/README.md](apps/vscode-extension/README.md) for the full demo walkthrough and Marketplace auto-publish guide.

---

## Project Structure

```text
shipbrick/
├── docker-compose.yml
├── .env.example
├── README.md                    # Indonesian Documentation (Default)
├── README.en.md                 # English Documentation
├── docs/
│   ├── DEMO.id.md               # Visual Demo Gallery (Indonesian)
│   ├── DEMO.md                  # Visual Demo & Screenshot Gallery (English)
│   └── assets/                  # UI & VS Code Extension Screenshots
├── infra/
│   └── emulator/
│       └── lima-shipbrick-android.yaml  # Lima micro-VM config + 3 Safeguards
└── apps/
    ├── api/                     # Hono.js + Drizzle ORM + PostgreSQL + GitHub/GitLab OAuth + Emulator Manager
    │   └── src/
    │       ├── db/              # schema.ts, index.ts (auto-init & auto-migrate), seed.ts
    │       ├── lib/             # crypto.ts, flutterInspector.ts, generators.ts, github.ts, gitlab.ts, simulator.ts, emulatorManager.ts, streamProxy.ts
    │       └── routes/          # projects.ts, integrations.ts, workflows.ts, signing.ts, releases.ts, pipelines.ts, emulator.ts
    ├── vscode-extension/        # VS Code Extension (Server Health, Side-by-Side Emulator Webview, ADB Bridge, Flutter Runner)
    │   └── src/                 # extension.ts, emulatorPanel.ts, sidebarProvider.ts, shipbrickClient.ts, adbBridge.ts, types.ts
    └── web/                     # Next.js 16 + Tailwind CSS v4 (Neobrutalism UI, ID/EN)
        └── src/
            ├── app/             # Control Center, Git Plugins (/integrations), Device Lab (/emulator), Publish Wizard, Workflows, Signing Vault, Pipelines, Config, Guide, icon.svg
            ├── components/      # AppShell (with ID|EN toggle), ProjectHeader, PipelineTerminal, CodeInspector
            └── lib/             # api.ts, types.ts, i18n.tsx, flutterProjectParser.ts
```

---

## License

SHIPBRICK is licensed under the **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`). See also [NOTICE](NOTICE).

- **Allowed (Free)**: Personal projects, learning, research, hobby projects, educational institutions, charities, and noncommercial self-hosting.
- **Not Allowed**: Selling, reselling, commercial distribution, or offering SHIPBRICK as a paid/commercial hosted service without prior written permission from the copyright holder (`maftuh23`).
