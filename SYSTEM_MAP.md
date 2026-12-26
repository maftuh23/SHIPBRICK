# Project Summary

- **Tujuan Aplikasi**: **SHIPBRICK** adalah platform CI/CD mobile self-hosted (alternatif Codemagic) untuk aplikasi **Flutter, Kotlin, dan Java** guna mengotomatisasi build, manajemen signing vault terenkripsi, generasi konfigurasi **GitLab CI/CD + Fastlane**, publikasi terpandu 6 tahap ke **Google Play Store (Android)** & **Apple App Store / TestFlight (iOS)**, monitoring pipeline real-time (SSE), serta **Device Lab** (emulator Android ringan ReDroid + `ws-scrcpy` berbasis Lima micro-VM yang di-embed di browser).
- **Tech Stack Utama**:
  - **Monorepo**: 3 aplikasi (`apps/api`, `apps/web`, `apps/vscode-extension`) + konfigurasi infra (`infra/emulator`, `docker-compose.yml`), package manager `pnpm`.
  - **Backend (`apps/api`)**: Node.js 22+, TypeScript, **Hono.js** (`@hono/node-server`), validasi **Zod** (`@hono/zod-validator`), **Drizzle ORM** + `pg` (**PostgreSQL 16**), enkripsi `node:crypto` (**AES-256-GCM**), **SSE** (`hono/streaming`), in-memory `EventEmitter` (bukan Redis/external queue), HTTP/WebSocket stream & ADB tunnel proxy (`node:http`/`node:net`), eksekusi proses CLI (`limactl`, `docker`, `adb` di dalam VM).
  - **Frontend (`apps/web`)**: **Next.js 16** (App Router, Turbopack, `output: "standalone"`), React 19, TypeScript, Tailwind CSS v4, `lucide-react`, i18n client-side (`ID` default / `EN`), Next.js Route Handler sebagai reverse proxy `/api/[...path]`.
  - **VS Code Extension (`apps/vscode-extension`)**: VS Code Extension API (`^1.85.0`), TypeScript, zero runtime deps, Webview Panel (`ViewColumn.Beside`), Activity Bar Sidebar, Status Bar health watcher, ADB Bridge (`direct` TCP `127.0.0.1:15555` + `tunnel` WebSocket `/__shipbrick/adb-tunnel`), & Flutter terminal launcher.
  - **Infra/Runtime Emulator**: Docker Compose (Postgres 16, API, Web) + **Lima micro-VM** (`vz` ARM64 Ubuntu 24.04) menjalankan container `redroid/redroid:12.0.0_64only-latest` & `ws-scrcpy`.
- **Pola Arsitektur Singkat**:
  - **BFF Proxy + Modular REST/SSE API**: Browser UI -> `apps/web/src/lib/api.ts` -> Next.js catch-all proxy `/api/[...path]` -> Hono API (`:4000`) -> Route handlers per domain (`projects`, `workflows`, `signing`, `releases`, `pipelines`, `emulator`) -> Library/Service (`lib/*`) -> Drizzle ORM -> PostgreSQL / GitLab REST API v4 / Lima CLI.
  - Tidak ada lapisan Controller/Repository terpisah; route handler Hono langsung memanggil service di `src/lib/` dan query Drizzle (`db`).
  - Streaming terminal menggunakan SSE (`GET /api/pipelines/:id/stream`) + `EventEmitter` in-memory; streaming layar Android menggunakan HTTP+WS reverse proxy khusus di port `18001 -> 18000` agar iframe-safe.

---

# Core Logic Flow (Function-Level Flowchart)

### 1. API Startup & Background Services
- `Server Boot (apps/api/src/index.ts)` -> `bootstrap()` -> `db/index.ts[waitForDatabase -> initializeDatabase]` -> `db/seed.ts[seedDemoDataIfEmpty]` -> `lib/emulatorManager.ts[startAutoSleepWatcher]` -> `lib/streamProxy.ts[startEmulatorStreamProxy(:18001)]` -> `@hono/node-server[serve(:4000)]`

### 2. Project Creation & Auto-Deteksi Folder Lokal
- **Via Browser File API**: `HomePage (apps/web/src/app/page.tsx)` -> `lib/flutterProjectParser.ts[inspectDirectoryHandle | inspectFileList -> parseFlutterProjectFiles]` -> isi form otomatis -> `api.ts[createProject]` -> `Next Proxy[/api/[...path]]` -> `routes/projects.ts[POST /]` -> `lib/crypto.ts[encryptSecret, maskSecret]` -> `DB[INSERT projects + default workflows]`
- **Via Server Path**: `HomePage` -> `api.ts[inspectLocalProject]` -> `routes/projects.ts[POST /inspect-local]` -> `lib/flutterInspector.ts[inspectLocalFlutterProject -> parseFlutterProjectFiles]` -> `File I/O (pubspec.yaml, build.gradle*, AndroidManifest.xml, project.pbxproj, .fvmrc, .git/config)`

### 3. Signing Vault (Enkripsi Kredensial Android/iOS)
- `ProjectSigningVaultPage (projects/[id]/signing/page.tsx)` -> `api.ts[uploadCredential]` -> `Next Proxy` -> `routes/signing.ts[POST /project/:projectId]` -> `signing.ts[validateAndExtractMetadata]` -> `lib/crypto.ts[encryptSecret, sha256Fingerprint]` -> `DB[DELETE optional existing + INSERT signing_credentials]`

### 4. Koneksi GitLab & Preflight Gate
- **Test GitLab**: `ProjectOverviewPage (projects/[id]/page.tsx)` -> `api.ts[testGitLab]` -> `routes/projects.ts[POST /:id/gitlab/test]` -> `lib/crypto.ts[decryptSecret]` -> `lib/gitlab.ts[testGitLabConnection]` -> `GitLab API v4[/projects/:id & /repository/branches]` -> `DB[UPDATE projects]`
- **Preflight Check**: `PublishWizardPage` / `routes/projects.ts[GET /:id/preflight]` -> `routes/projects.ts[evaluateProjectPreflight]` -> `DB[SELECT projects, workflows, signing_credentials]` -> status `pass | warn | fail`

### 5. Alur Publish Wizard 6 Tahap & Peluncuran Pipeline
- **Inisiasi/Update Sesi**: `PublishWizardPage (projects/[id]/publish/page.tsx)` -> `api.ts[createReleaseSession | getReleaseSession | updateReleaseSession]` -> `routes/releases.ts[POST /project/:projectId | GET /:id | PATCH /:id]` -> `routes/projects.ts[evaluateProjectPreflight]` + `lib/generators.ts[generateCicdFiles]` -> `DB[INSERT/UPDATE release_sessions]`
- **Launch Mode A (GitLab Live)**: `PublishWizardPage` -> `api.ts[launchRelease]` -> `routes/releases.ts[POST /:id/launch]` -> `lib/crypto.ts[decryptSecret]` -> `lib/gitlab.ts[upsertGitLabCiVariables]` -> `lib/generators.ts[generateCicdFiles]` -> `lib/gitlab.ts[commitFilesToGitLab -> triggerGitLabPipeline]` -> `GitLab API v4` -> `DB[INSERT pipeline_runs, pipeline_logs; UPDATE release_sessions]`
- **Launch Mode B (Simulation Dry-Run)**: `PublishWizardPage` -> `api.ts[launchRelease]` -> `routes/releases.ts[POST /:id/launch]` -> `DB[INSERT pipeline_runs; UPDATE release_sessions]` -> `lib/simulator.ts[startSimulatedPipeline -> runSimulation]` -> `DB[INSERT pipeline_logs; UPDATE pipeline_runs, release_sessions, projects]` + `EventEmitter[pipelineEvents.emit("run:<id>")]`

### 6. Live Pipeline Monitoring (SSE), Cancel, & Sinkronisasi GitLab
- **SSE Stream**: `PipelineTerminal.tsx` -> `EventSource(/api/pipelines/:id/stream)` -> `Next Proxy (SSE passthrough)` -> `routes/pipelines.ts[GET /:id/stream]` -> `DB[SELECT pipeline_runs, pipeline_logs (snapshot)]` + subscribe `lib/simulator.ts[pipelineEvents.on("run:<id>")]`
- **Cancel Simulation**: `PipelineTerminal.tsx` -> `api.ts[cancelPipeline]` -> `routes/pipelines.ts[POST /:id/cancel]` -> `lib/simulator.ts[requestCancelPipeline]`
- **Polling GitLab Jobs**: `PipelineTerminal.tsx` -> `api.ts[syncGitLabPipeline]` -> `routes/pipelines.ts[POST /:id/sync-gitlab]` -> `lib/gitlab.ts[fetchGitLabPipelineJobs]` -> `GitLab API v4` -> `DB[UPDATE pipeline_runs]`
- **Incoming GitLab Webhook**: `GitLab Webhook` -> `routes/pipelines.ts[POST /webhook/gitlab]` -> verifikasi `X-Gitlab-Token` -> `DB[SELECT & UPDATE pipeline_runs]`

### 7. Config Generator & Direct Push ke GitLab
- `ProjectConfigGeneratorPage (projects/[id]/config/page.tsx)` -> `api.ts[generateConfigFiles | pushConfigToGitLab]` -> `routes/pipelines.ts[GET /generate/:projectId | POST /push-gitlab/:projectId]` -> `lib/generators.ts[generateCicdFiles]` + (`push-gitlab`: `lib/gitlab.ts[upsertGitLabCiVariables, commitFilesToGitLab]`) -> `GitLab API v4`

### 8. Browser Device Lab (Emulator Android + APK Install + Stream Proxy)
- **Lifecycle VM**: `DeviceLabEmulatorPage (/emulator)` -> `api.ts[getEmulatorStatus | startEmulator | stopEmulator | resetEmulator | destroyEmulatorVm | updateEmulatorSettings | heartbeatEmulator]` -> `routes/emulator.ts[*]` -> `lib/emulatorManager.ts[getEmulatorStatus (probeTcpPort :15555) | startAndroidEmulator | stopAndroidEmulator | resetEmulatorDataAndPrune | destroyEmulatorVm | updateEmulatorSettings | touchEmulatorActivity]` -> `CLI (limactl, docker, adb)`
- **Install APK**: `DeviceLabEmulatorPage` -> `api.ts[installEmulatorApk (multipart)]` -> `routes/emulator.ts[POST /install-apk]` -> `lib/emulatorManager.ts[installApkFromBuffer]` -> `File I/O (os.tmpdir)` -> `limactl copy` -> `adb install -r`
- **Browser / VS Code Video Stream & ADB Tunnel**: `iframe (http://localhost:18001)` / `WS (/__shipbrick/adb-tunnel)` -> `lib/streamProxy.ts[HTTP + WS upgrade proxy (strip X-Frame-Options/CSP) + handleAdbTunnelUpgrade]` -> `127.0.0.1:18000 (ws-scrcpy)` & `127.0.0.1:15555 (ReDroid ADB)`

### 9. VS Code Extension -> Server Health -> ADB -> Flutter Hot Reload
- **Health & Status Poll**: `extension.ts[activate -> refreshSnapshot]` -> `shipbrickClient.ts[checkHealth -> getEmulatorStatus]` -> `API[GET /api/health, GET /api/emulator/status]` -> `StatusBar + sidebarProvider.ts + emulatorPanel.ts`
- **ADB Connect & Flutter Run**: `extension.ts[shipbrick.connectAdb | shipbrick.runFlutter]` -> `adbBridge.ts[connect (direct TCP 127.0.0.1:15555 atau AdbWebSocketTunnel)]` -> `CLI[adb connect -> flutter run -d 127.0.0.1:15555]` + `emulatorPanel.ts[show(ViewColumn.Beside)]` + interval `shipbrickClient.ts[sendHeartbeat("vscode")]`

---

# Clean Tree

```text
.
├── .env.example
├── README.md
├── README.en.md
├── SYSTEM_MAP.md
├── docker-compose.yml
├── infra/
│   └── emulator/
│       └── lima-shipbrick-android.yaml
└── apps/
    ├── api/
    │   ├── Dockerfile
    │   ├── .dockerignore
    │   ├── drizzle.config.ts
    │   ├── package.json
    │   ├── pnpm-workspace.yaml
    │   ├── tsconfig.json
    │   └── src/
    │       ├── index.ts
    │       ├── db/
    │       │   ├── index.ts
    │       │   ├── schema.ts
    │       │   └── seed.ts
    │       ├── lib/
    │       │   ├── crypto.ts
    │       │   ├── emulatorManager.ts
    │       │   ├── flutterInspector.ts
    │       │   ├── generators.ts
    │       │   ├── gitlab.ts
    │       │   ├── simulator.ts
    │       │   └── streamProxy.ts
    │       └── routes/
    │           ├── emulator.ts
    │           ├── pipelines.ts
    │           ├── projects.ts
    │           ├── releases.ts
    │           ├── signing.ts
    │           └── workflows.ts
    ├── vscode-extension/
    │   ├── README.md
    │   ├── .vscodeignore
    │   ├── package.json
    │   ├── pnpm-workspace.yaml
    │   ├── tsconfig.json
    │   ├── media/
    │   │   └── shipbrick-icon.svg
    │   └── src/
    │       ├── adbBridge.ts
    │       ├── emulatorPanel.ts
    │       ├── extension.ts
    │       ├── shipbrickClient.ts
    │       ├── sidebarProvider.ts
    │       └── types.ts
    └── web/
        ├── AGENTS.md
        ├── Dockerfile
        ├── .dockerignore
        ├── README.md
        ├── eslint.config.mjs
        ├── next.config.ts
        ├── package.json
        ├── pnpm-workspace.yaml
        ├── tsconfig.json
        ├── public/
        │   └── *.svg
        └── src/
            ├── app/
            │   ├── favicon.ico
            │   ├── globals.css
            │   ├── layout.tsx
            │   ├── page.tsx
            │   ├── api/
            │   │   └── [...path]/
            │   │       └── route.ts
            │   ├── emulator/
            │   │   └── page.tsx
            │   ├── guide/
            │   │   └── page.tsx
            │   └── projects/
            │       └── [id]/
            │           ├── page.tsx
            │           ├── config/page.tsx
            │           ├── pipelines/page.tsx
            │           ├── publish/page.tsx
            │           ├── signing/page.tsx
            │           └── workflows/page.tsx
            ├── components/
            │   ├── AppShell.tsx
            │   ├── CodeInspector.tsx
            │   ├── PipelineTerminal.tsx
            │   └── ProjectHeader.tsx
            └── lib/
                ├── api.ts
                ├── flutterProjectParser.ts
                ├── i18n.tsx
                └── types.ts
```

---

# Module Map (The Chapters)

## App 1: Backend API (`apps/api`)

- `apps/api/src/index.ts` — `bootstrap` (entrypoint Hono app, `/api/health`, `/api/stats`, mounting 6 router domain) — Menginisialisasi DB, seed demo, auto-sleep watcher, stream proxy, dan menjalankan server HTTP Hono.
- `apps/api/src/db/index.ts` — `pool`, `db`, `initializeDatabase`, `waitForDatabase` — Mengelola koneksi PostgreSQL, retry kesiapan DB saat boot, dan auto-DDL pembuatan tabel/kolom/index.
- `apps/api/src/db/schema.ts` — `projects`, `workflows`, `signingCredentials`, `envVariables`, `releaseSessions`, `pipelineRuns`, `pipelineLogs` + tipe JSONB — Mendefinisikan skema relasional Drizzle ORM dan kontrak struktur data CI/CD.
- `apps/api/src/db/seed.ts` — `seedDemoDataIfEmpty` — Mengisi data project demo (KopiKilat Mobile beserta workflow, kredensial contoh, env vars, dan riwayat pipeline) saat database masih kosong.
- `apps/api/src/routes/projects.ts` — `projectsRouter`, `evaluateProjectPreflight` — Menyediakan CRUD project, inspeksi folder lokal server, test koneksi GitLab, CRUD env variables, dan evaluasi preflight rilis.
- `apps/api/src/routes/workflows.ts` — `workflowsRouter` — Menyediakan CRUD konfigurasi workflow build (Flutter/Android/iOS) per project beserta pengelolaan flag `isDefault`.
- `apps/api/src/routes/signing.ts` — `signingRouter` — Memvalidasi, mengekstrak metadata non-sensitif, mengenkripsi, dan menyimpan/menghapus kredensial signing Android & iOS.
- `apps/api/src/routes/releases.ts` — `releasesRouter` — Mengelola sesi 6-step publish wizard persisten dan orkestrasi peluncuran pipeline (GitLab Live atau Simulation).
- `apps/api/src/routes/pipelines.ts` — `pipelinesRouter` — Menyajikan daftar/detail run, SSE log streaming real-time, cancel simulasi, polling job GitLab, penerima webhook GitLab, generator config, dan direct push ke GitLab.
- `apps/api/src/routes/emulator.ts` — `emulatorRouter` — Mengekspos endpoint kontrol Device Lab (status, settings, heartbeat dengan `source`, start/stop/reset/destroy VM, dan upload `.apk`).
- `apps/api/src/lib/crypto.ts` — `encryptSecret`, `decryptSecret`, `maskSecret`, `sha256Fingerprint` — Menangani enkripsi/dekripsi AES-256-GCM, masking token untuk UI, dan pembuatan fingerprint SHA-256.
- `apps/api/src/lib/gitlab.ts` — `testGitLabConnection`, `upsertGitLabCiVariables`, `commitFilesToGitLab`, `triggerGitLabPipeline`, `fetchGitLabPipelineJobs` — Klien REST API v4 GitLab untuk validasi repo, sinkronisasi CI variables, commit batch file, trigger pipeline, dan ambil status job.
- `apps/api/src/lib/generators.ts` — `generateCicdFiles` — Menghasilkan berkas CI/CD siap pakai (`.gitlab-ci.yml`, `android/fastlane/{Fastfile,Appfile}`, changelogs `id-ID`/`en-US`, `ios/fastlane/{Fastfile,Appfile}`, `ios/ExportOptions.plist`) sesuai stack (`flutter`/`kotlin`/`java`).
- `apps/api/src/lib/simulator.ts` — `pipelineEvents`, `buildInitialStages`, `startSimulatedPipeline`, `requestCancelPipeline` — Menjalankan dry-run pipeline asinkron yang menulis log/stage/artifak ke DB dan memancarkan event ke subscriber SSE.
- `apps/api/src/lib/flutterInspector.ts` — `parseFlutterProjectFiles`, `inspectLocalFlutterProject` — Membaca dan mem-parsing konfigurasi project Flutter/Kotlin/Java dari filesystem lokal server untuk auto-fill form project.
- `apps/api/src/lib/emulatorManager.ts` — `getEmulatorStatus`, `startAndroidEmulator`, `stopAndroidEmulator`, `resetEmulatorDataAndPrune`, `installApkFromBuffer`, `destroyEmulatorVm`, `updateEmulatorSettings`, `touchEmulatorActivity`, `startAutoSleepWatcher` — Mengorkestrasi Lima micro-VM, container ReDroid & `ws-scrcpy`, probe host ADB `:15555`, instalasi APK via ADB dalam VM, serta 3 pengaman disk/RAM/auto-sleep.
- `apps/api/src/lib/streamProxy.ts` — `startEmulatorStreamProxy`, `stopEmulatorStreamProxy` — Menjalankan reverse proxy HTTP & WebSocket (`:18001 -> :18000`) yang iframe-safe untuk web & VS Code Webview serta ADB-over-WebSocket tunnel di `/__shipbrick/adb-tunnel` (`-> :15555`).

## App 2: Frontend Web (`apps/web`)

- `apps/web/src/app/layout.tsx` — `RootLayout`, `metadata` — Root layout Next.js yang memuat Google Fonts (`Space Grotesk`, `Plus Jakarta Sans`, `JetBrains Mono`) dan membungkus aplikasi dengan `I18nProvider`.
- `apps/web/src/app/api/[...path]/route.ts` — `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` (`proxyRequest`) — Catch-all Route Handler yang meneruskan semua request `/api/*` (termasuk stream SSE dan header `x-gitlab-token`) ke Hono backend.
- `apps/web/src/app/page.tsx` — `HomePage` — Halaman utama Control Center untuk daftar project, statistik global, recent pipelines, dan modal pembuatan project baru (dengan auto-deteksi folder lokal).
- `apps/web/src/app/projects/[id]/page.tsx` — `ProjectOverviewPage` — Dashboard detail project untuk pengaturan metadata app, konfigurasi & test koneksi GitLab, dan manajemen environment variables / `--dart-define`.
- `apps/web/src/app/projects/[id]/publish/page.tsx` — `PublishWizardPage` — Antarmuka wizard publikasi 6 tahap (target/versi, preflight signing, override build, inspeksi file CI/CD, mode sync/launch, dan monitor terminal live).
- `apps/web/src/app/projects/[id]/workflows/page.tsx` — `ProjectWorkflowsPage` — Halaman CRUD dan editor konfigurasi workflow Flutter/Android/iOS per project.
- `apps/web/src/app/projects/[id]/signing/page.tsx` — `ProjectSigningVaultPage` — Halaman unggah dan manajemen Signing Vault terenkripsi (keystore `.jks`, Play Service Account JSON, Apple `.p8`, `.p12`, `.mobileprovision`, Fastlane Match).
- `apps/web/src/app/projects/[id]/pipelines/page.tsx` — `ProjectPipelinesPage` — Halaman riwayat eksekusi pipeline project yang terintegrasi dengan `PipelineTerminal`.
- `apps/web/src/app/projects/[id]/config/page.tsx` — `ProjectConfigGeneratorPage` — Halaman pratinjau file CI/CD hasil generator dan tombol direct push/commit ke repository GitLab.
- `apps/web/src/app/emulator/page.tsx` — `DeviceLabEmulatorPage` — Halaman Browser Device Lab untuk kontrol VM Android, pengaturan pengaman, upload `.apk`, embed iframe `ws-scrcpy`, serta panduan interaktif step-by-step Flutter Hot Reload & VS Code Extension.
- `apps/web/src/app/guide/page.tsx` — `SetupGuidePage` — Halaman panduan dokumentasi setup kredensial Google Play, Apple App Store Connect, GitLab Runner, dan integrasi Flutter + VS Code Extension.
- `apps/web/src/components/AppShell.tsx` — `AppShell` — Kerangka navigasi global bergaya Neobrutalism beserta toggle bahasa `ID | EN`.
- `apps/web/src/components/ProjectHeader.tsx` — `ProjectHeader` — Header dan tab navigasi sub-halaman pada konteks project aktif (`/projects/[id]/*`).
- `apps/web/src/components/PipelineTerminal.tsx` — `PipelineTerminal` — Komponen monitor pipeline real-time via `EventSource` SSE, visualisasi stage, daftar artifak, tombol cancel, dan sinkronisasi job GitLab.
- `apps/web/src/components/CodeInspector.tsx` — `CodeInspector` — Komponen penampil tab kode multi-file dengan tombol copy/download untuk berkas CI/CD yang digenerate.
- `apps/web/src/lib/api.ts` — `api` — Klien HTTP typed terpusat untuk memanggil seluruh endpoint `/api/*` (JSON dan `FormData` upload APK).
- `apps/web/src/lib/flutterProjectParser.ts` — `parseFlutterProjectFiles`, `inspectDirectoryHandle`, `inspectFileList` — Parser sisi browser (File System Access API / `webkitdirectory`) untuk mendeteksi stack Flutter/Kotlin/Java dan metadata project lokal.
- `apps/web/src/lib/i18n.tsx` — `I18nProvider`, `useI18n` — Context provider dwibahasa (`id` default / `en`) yang menyimpan preferensi ke `localStorage`.
- `apps/web/src/lib/types.ts` — Tipe/interface domain frontend — Kontrak TypeScript bersama antara respons API backend dan komponen UI.

## App 3: VS Code Extension (`apps/vscode-extension`)

- `apps/vscode-extension/src/extension.ts` — `activate`, `deactivate` — Entrypoint ekstensi VS Code yang mengatur Status Bar health monitor (memastikan server SHIPBRICK aktif), polling adaptif, auto-heartbeat, registrasi sidebar, panel emulator, dan seluruh perintah Flutter/ADB.
- `apps/vscode-extension/src/shipbrickClient.ts` — `ShipBrickClient` — Klien HTTP typed ke Backend API SHIPBRICK (`checkHealth`, `getEmulatorStatus`, `startEmulator`, `stopEmulator`, `resetEmulator`, `sendHeartbeat`, `installApk`).
- `apps/vscode-extension/src/adbBridge.ts` — `AdbBridge` (+ `AdbWebSocketTunnel`) — Mendeteksi binary `adb` lokal, menjalankan `adb connect/disconnect`, dan menyediakan bridge TCP-ke-WebSocket opsional tanpa dependensi eksternal.
- `apps/vscode-extension/src/emulatorPanel.ts` — `EmulatorPanel` — Editor Webview Panel (`ViewColumn.Beside`) untuk menampilkan layar Android `ws-scrcpy` langsung di sebelah kode Dart, lengkap dengan guard peringatan server offline, kontrol emulator, dan live logs.
- `apps/vscode-extension/src/sidebarProvider.ts` — `ShipBrickSidebarProvider` — Webview sidebar di Activity Bar VS Code untuk status server/emulator/ADB, tombol kontrol 1-klik, dan checklist step-by-step Flutter.
- `apps/vscode-extension/src/types.ts` — Kontrak TypeScript konfigurasi ekstensi, status emulator, snapshot state, dan pesan Webview.

## Infra & Root Config

- `docker-compose.yml` — Orkestrasi container `postgres` (PostgreSQL 16), `api` (`:4000`), dan `web` (`:3000`) dengan healthcheck & named volume `shipbrick_pgdata`.
- `infra/emulator/lima-shipbrick-android.yaml` — Definisi micro-VM Lima ARM64 (`vz`, 2 CPU, 2.5 GiB RAM, 15 GiB disk, portForward `18000->8000` & `15555->5555`, provisioning `binder_linux`, Docker log rotation, dan `adb`).
- `apps/api/Dockerfile` & `apps/web/Dockerfile` — Multi-stage Node 22 (`pnpm`) production image build untuk API dan Next.js standalone server.

---

# Data & Config

- **Lokasi `.env*` & Config Utama**:
  - `.env.example` (root) — template env utama (`POSTGRES_*`, `API_PORT`, `ENCRYPTION_SECRET`, `JWT_SECRET`, `GITLAB_WEBHOOK_SECRET`, `PUBLIC_WEBHOOK_BASE_URL`, `SEED_DEMO_DATA`, `WEB_PORT`). File `.env` / `apps/api/.env` / `apps/web/.env.local` aktual: `Not found` (harus dibuat manual dari `.env.example`).
  - Env yang benar-benar dibaca di runtime: `DATABASE_URL`, `API_PORT`/`PORT`, `ENCRYPTION_SECRET`, `GITLAB_WEBHOOK_SECRET`, `SEED_DEMO_DATA`, `SHIPBRICK_API_TOKEN` (opsional untuk ADB WS tunnel) (API); `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL` (Web proxy).
  - Config tooling: `apps/api/drizzle.config.ts`, `apps/api/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/tsconfig.json`, `apps/web/eslint.config.mjs`, `apps/vscode-extension/package.json`, `apps/vscode-extension/tsconfig.json`, `docker-compose.yml`, `infra/emulator/lima-shipbrick-android.yaml`.
- **Skema Data Singkat (PostgreSQL 16 — `apps/api/src/db/schema.ts`)**:
  - `projects` (PK `id`, unique `slug`): metadata app (`projectType`, `targetPlatforms`, `androidPackageName`, `iosBundleId`, `appleTeamId`, versi/build) + konfigurasi & token terenkripsi GitLab + kolom webhook Slack/Discord.
  - `workflows` (FK `project_id -> projects.id` ON DELETE CASCADE): konfigurasi build JSONB (`flutter_config`, `android_config`, `ios_config`) & aturan trigger branch/tag.
  - `signing_credentials` (FK `project_id -> projects.id` ON DELETE CASCADE): vault kredensial Android/iOS (`encrypted_payload` AES-256-GCM, `metadata` aman-tampil, `fingerprint` SHA-256).
  - `env_variables` (FK `project_id -> projects.id` ON DELETE CASCADE): variabel CI/`--dart-define` dengan `value_enc` terenkripsi.
  - `release_sessions` (FK `project_id -> projects.id` CASCADE, FK `workflow_id -> workflows.id` SET NULL): state persisten 6-step publish wizard (`current_step`, `status`, `wizard_data` JSONB, `pipeline_run_id`).
  - `pipeline_runs` (FK `project_id -> projects.id` CASCADE, FK `workflow_id -> workflows.id` SET NULL, FK `release_session_id -> release_sessions.id` SET NULL): metadata run (`execution_mode`, `status`, `gitlab_pipeline_id`, `stages` JSONB, `artifacts` JSONB).
  - `pipeline_logs` (FK `pipeline_run_id -> pipeline_runs.id` CASCADE, index `(pipeline_run_id, seq)`): baris log streaming berurutan per stage.
- **Lokasi Migration / Seed**:
  - Folder SQL migration (`apps/api/drizzle/` sesuai `drizzle.config.ts`): `Not found`. Inisialisasi tabel, index, dan `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` dijalankan otomatis saat startup di `apps/api/src/db/index.ts[initializeDatabase]` (manual push juga tersedia via `pnpm db:push`).
  - Seed: `apps/api/src/db/seed.ts[seedDemoDataIfEmpty]` (berjalan otomatis saat startup bila tabel `projects` kosong dan `SEED_DEMO_DATA !== "false"`).
- **Folder Output / Runtime Artifacts**:
  - PostgreSQL data volume (Docker): `shipbrick_pgdata` (`/var/lib/postgresql/data`).
  - Upload APK sementara: `os.tmpdir()/shipbrick-<ts>-<name>` di host & `/tmp/shipbrick-install-<ts>.apk` di dalam Lima VM (dihapus otomatis di blok `finally`).
  - Data VM Emulator (macOS host): `~/.lima/shipbrick-android/` (disk sparse max 15 GiB) dan `/var/lib/shipbrick-redroid/data` di dalam VM.
  - Build outputs (ignored): `apps/api/dist`, `apps/web/.next`. Artifact file download permanen di server: `Not found` (artifak simulasi hanya metadata JSONB di `pipeline_runs.artifacts`).

---

# External Integrations

- **GitLab REST API v4** (`<gitlabHost>/api/v4/...`, header `PRIVATE-TOKEN`) — dipanggil oleh `apps/api/src/lib/gitlab.ts` (`testGitLabConnection`, `upsertGitLabCiVariables`, `commitFilesToGitLab`, `triggerGitLabPipeline`, `fetchGitLabPipelineJobs`) via `routes/projects.ts`, `routes/releases.ts`, dan `routes/pipelines.ts`.
- **GitLab Pipeline Webhook (Inbound)** — diterima oleh `apps/api/src/routes/pipelines.ts[POST /api/pipelines/webhook/gitlab]` (verifikasi header `X-Gitlab-Token` terhadap `GITLAB_WEBHOOK_SECRET`).
- **Google Play Store & Apple App Store Connect / TestFlight** — integrasi **tidak langsung** melalui file `.gitlab-ci.yml` + skrip **Fastlane** (`supply`, `upload_to_testflight`, `upload_to_app_store`, `app_store_connect_api_key`) yang digenerate oleh `apps/api/src/lib/generators.ts` untuk dieksekusi oleh GitLab Runner.
- **Lima Micro-VM, Docker Registry (`redroid/redroid`, `ws-scrcpy`), Ubuntu Cloud Images, & ADB** — diorkestrasi via CLI (`limactl`, `docker`, `adb`) oleh `apps/api/src/lib/emulatorManager.ts` menggunakan spesifikasi `infra/emulator/lima-shipbrick-android.yaml`, serta di-tunnel melalui `apps/api/src/lib/streamProxy.ts`.
- **Google Fonts** (`Space Grotesk`, `Plus Jakarta Sans`, `JetBrains Mono`) — dimuat oleh `apps/web/src/app/layout.tsx` via `next/font/google`.
- **Slack / Discord Webhook**: `Not found` untuk pemanggilan runtime (kolom `slackWebhookUrl` & `discordWebhookUrl` ada di `schema.ts`, `routes/projects.ts`, dan tipe `GeneratorInput`, namun belum dipanggil via `fetch` maupun disisipkan ke template generator).

---

# Risks / Blind Spots

1. **Tidak Ada Autentikasi/Otorisasi API**: Meskipun `.env.example` mencantumkan `JWT_SECRET`, tidak ditemukan middleware auth/JWT pada `apps/api` maupun `apps/web`, dan CORS membuka `origin: "*"`. Semua endpoint (termasuk upload/hapus Signing Vault dan trigger pipeline) dapat diakses langsung bila terekspos jaringan.
2. **Fallback Secret Enkripsi Hardcoded**: Jika `ENCRYPTION_SECRET` tidak diset, `apps/api/src/lib/crypto.ts` diam-diam memakai fallback string default (`shipbrick-dev-fallback-secret...`).
3. **Environment Variable & Fitur Belum Terkabel Penuh**: `JWT_SECRET` dan `PUBLIC_WEBHOOK_BASE_URL` (di `.env.example`) tidak dibaca di kode; `slackWebhookUrl` dan `discordWebhookUrl` tersimpan di DB tetapi belum ada logika pengiriman notifikasi.
4. **State In-Memory & Batasan Single-Instance**: `pipelineEvents` (`EventEmitter` di `simulator.ts`) dan `state` emulator (`emulatorManager.ts`) disimpan in-memory. Restart proses atau horizontal scaling akan memutus stream SSE simulasi yang sedang berjalan dan mereset log/status operasi emulator.
5. **Ketergantungan Host & Path Relatif Emulator**: `emulatorManager.ts[getLimaYamlPath]` mengasumsikan `process.cwd()` berada di `apps/api` (`../../infra/emulator/lima-shipbrick-android.yaml`). Jika API dijalankan di dalam Docker container (tanpa `limactl` & tanpa folder `infra/` ter-copy di `apps/api/Dockerfile`) atau di luar macOS Apple Silicon ARM64, fitur Device Lab tidak dapat menjalankan VM Lima.
6. **Stream URL Emulator Hardcoded ke `localhost:18001`**: `streamProxy.ts` hanya bind ke `127.0.0.1:18001` dan `emulatorManager.ts` mengembalikan `http://localhost:18001`, sehingga tidak dapat diakses dari mesin klien remote tanpa port-forwarding tambahan.
7. **Auto-DDL Manual vs Drizzle Migrations**: `apps/api/drizzle/` tidak ada; perubahan skema bergantung pada SQL manual di `db/index.ts[initializeDatabase]` yang rawan drift terhadap `db/schema.ts` bila hanya salah satu yang diubah.
8. **Duplikasi Logika Parser Project**: `apps/api/src/lib/flutterInspector.ts` dan `apps/web/src/lib/flutterProjectParser.ts` sama-sama mengimplementasikan `parseFlutterProjectFiles` secara terpisah sehingga berisiko tidak sinkron saat ada perubahan aturan parsing.
