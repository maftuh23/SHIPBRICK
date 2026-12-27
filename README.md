# SHIPBRICK — Platform Mobile CI/CD (Flutter, Kotlin, & Java) + Browser Device Lab

> 🇮🇩 **Bahasa Indonesia (Default)** | 🇬🇧 [English Version (README.en.md)](README.en.md)

[![Lihat Screenshot Demo](https://img.shields.io/badge/📸_Lihat_Screenshot_Demo-Buka_Galeri-FFE500?style=for-the-badge&logoColor=111111&labelColor=111111)](docs/DEMO.id.md)
[![VS Code Marketplace](https://img.shields.io/badge/VS_Code_Marketplace-MaftuhIchsan.shipbrick--vscode-4CC9F0?style=for-the-badge&logo=visualstudiocode&logoColor=white&labelColor=111111)](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-42E695?style=for-the-badge&labelColor=111111)](LICENSE)

Platform CI/CD mobile self-hosted bergaya **Neobrutalism** (alternatif **Codemagic**) untuk **Flutter, Kotlin, dan Java**, dirancang untuk mengotomatisasi build, code signing, dan publish ke **Google Play Store (Android)** serta **Apple App Store / TestFlight (iOS)** melalui **GitHub Actions atau GitLab CI/CD + Fastlane**, lengkap dengan **Git Plugins (OAuth 1-Klik)**, **Publish Step-by-Step 6 Tahap**, **Auto-Deteksi Folder Project**, pilihan bahasa **ID / EN** di UI, serta **Device Lab (Emulator Android RAM Ringan di Browser)**.

---

## Fitur Utama

- **Multi-Stack Mobile CI/CD**: Mendukung **Flutter** (Android + iOS), **Kotlin** (Android Native / KMP), dan **Java** (Android Native Gradle).
- **Target Store Fleksibel**: Bisa memilih **Play Store & App Store**, **Play Store Saja**, atau **App Store Saja** saat membuat maupun mengubah project.
- **Auto-Isi dari Folder Project Lokal**: Klik **Pilih Folder Project** untuk otomatis membaca `pubspec.yaml`, `app/build.gradle(.kts)`, `settings.gradle(.kts)`, `AndroidManifest.xml`, `project.pbxproj`, `.fvmrc`, dan `.git/config`.
- **Alur Publish Step-by-Step 6 Tahap**:
  1. Target platform, versi, auto-increment `build-number`, track Play Store / iOS TestFlight, & release notes (`id-ID` & `en-US`).
  2. Validasi Signing (Preflight Gate) untuk `.jks`, Play Service Account JSON, Apple `.p8`, `.p12`, `.mobileprovision`, & koneksi GitLab.
  3. Konfigurasi SDK, entrypoint, obfuscate, quality gates (`analyze`/`lint`, `test`), & `--dart-define`.
  4. Inspeksi langsung `.gitlab-ci.yml`, `Fastfile`, `Appfile`, `ExportOptions.plist`, & changelog yang digenerate otomatis.
  5. Sync GitLab CI Variables + Commit file pipeline + Launch (GitLab CI Live atau Simulation Mode).
  6. Live Pipeline Monitor real-time via Server-Sent Events (SSE) + daftar artifact `.aab` & `.ipa`.
- **Signing Vault Terenkripsi AES-256-GCM**: Semua keystore, service account, sertifikat Apple, dan token GitLab/GitHub disimpan terenkripsi.
- **Git Plugins — OAuth 1-Klik untuk GitHub & GitLab (`/integrations`)**:
  - **GitHub OAuth / Classic Token (`ghp_...`)**: scope `repo`, `workflow`, `read:user`
  - **GitHub Fine-Grained Token (`github_pat_...`)**: `Contents (Read & Write)`, `Workflows (Read & Write)`, `Actions (Read & Write)`, `Metadata (Read-only)`
  - **GitLab OAuth / Token (`glpat-...`)**: scope `api`, `read_user`, `write_repository`
- **Device Lab — Emulator Android RAM Ringan di Browser (`/emulator`)**:
  - Menjalankan **ReDroid Android 12 ARM64 + `ws-scrcpy`** via **Lima micro-VM** di macOS Apple Silicon (tanpa Android Studio dan tanpa install ADB di host) + proxy stream iframe-safe (`http://localhost:18001`).
  - **Upload & Install `.apk` langsung dari browser**.
  - **Flutter Hot Reload via ADB Lokal (`127.0.0.1:15555`)** + **ADB-over-WebSocket tunnel** (`/__shipbrick/adb-tunnel`).
  - **3 Pengaman Otomatis Anti Storage Bengkak & Hemat RAM**:
    1. **Mode Ephemeral (`/data` auto-clean)** + tombol **Reset Data & Prune**.
    2. **Hard Cap Sparse Disk 15 GB** & kebijakan 1 image Android (`redroid/redroid:12.0.0_64only-latest`) + tombol **Hapus VM**.
    3. **Docker Log Rotation (`max-size=10m`, `max-file=2`)** + **Auto-Sleep Idle Timer** (otomatis mematikan VM agar RAM kembali **0 MB** saat tidak dipakai).
- **VS Code Extension (`apps/vscode-extension`)**: Lihat & kontrol Emulator Android langsung di sebelah kode Dart di VS Code tanpa bolak-balik browser, lengkap dengan pemantau status server SHIPBRICK aktif, 1-klik `adb connect`, `flutter run` Hot Reload, install `.apk`, auto-heartbeat, dan toggle bahasa `EN | ID`.
- **UI Dwibahasa (`ID` Default / `EN`)**: Tombol switch bahasa **ID | EN** langsung di header navigasi.

---

## Tech Stack

- **Frontend**: Next.js 16 (App Router, TypeScript, Turbopack) + Tailwind CSS v4
- **Backend**: Hono.js (Node.js 22+, TypeScript, Zod validation, SSE real-time logs, HTTP+WS stream & ADB tunnel proxy)
- **Database**: PostgreSQL 16 + Drizzle ORM (auto-initialize schema & auto-migrate kolom baru saat startup)
- **Browser Emulator**: Lima (`vz` ARM64) + ReDroid Android 12 + `ws-scrcpy-web`
- **Integrasi IDE**: VS Code Extension (`apps/vscode-extension`, tanpa dependensi runtime eksternal)

---

## Cara Menjalankan Secara Lokal (Tanpa Docker — PostgreSQL Lokal)

### 1. Siapkan PostgreSQL 16 Lokal (macOS / Homebrew)

```bash
brew install postgresql@16
brew services start postgresql@16

# Buat role & database shipbrick
/opt/homebrew/opt/postgresql@16/bin/psql -h localhost -d postgres -c "CREATE ROLE shipbrick WITH LOGIN PASSWORD 'ganti_password_aman';"
/opt/homebrew/opt/postgresql@16/bin/createdb -h localhost -O shipbrick shipbrick
/opt/homebrew/opt/postgresql@16/bin/psql -h localhost -d shipbrick -c 'CREATE EXTENSION IF NOT EXISTS "pgcrypto";'
```

### 2. Konfigurasi Environment (`.env`)

Salin `.env.example` dan sesuaikan secret acak (gunakan `openssl rand -hex 32`):

```bash
cp .env.example .env
cp .env.example apps/api/.env
echo "API_INTERNAL_URL=http://127.0.0.1:4000" > apps/web/.env.local
```

Pastikan `DATABASE_URL` pada `apps/api/.env` sesuai dengan PostgreSQL lokal Anda:
```env
DATABASE_URL=postgresql://shipbrick:ganti_password_aman@localhost:5432/shipbrick
```

### 3. Install Dependensi & Jalankan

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

Buka di browser:
- **Web Dashboard**: `http://localhost:3000`
- **Git Plugins (GitHub & GitLab OAuth)**: `http://localhost:3000/integrations`
- **Device Lab (Browser Android Emulator)**: `http://localhost:3000/emulator` *(opsional, membutuhkan `brew install lima` di macOS)*
- **Backend API Health**: `http://localhost:4000/api/health`

---

## Git Plugins — Autentikasi 1-Klik GitHub & GitLab (`/integrations`)

![Demo Git Plugins — GitHub & GitLab OAuth SHIPBRICK](docs/assets/07-git-plugins.png)

ShipBrick menyediakan halaman **Git Plugins** agar Anda cukup terhubung **1 kali** ke **GitHub** maupun **GitLab** via tombol **OAuth** (atau Quick Connect Token terenkripsi **AES-256-GCM**), lalu memilih repositori langsung dari dropdown saat membuat project baru tanpa mengetik token manual berulang kali.

| Provider | Metode Auth | Callback / Redirect URL | Permission / Scope Wajib |
| :--- | :--- | :--- | :--- |
| **GitHub** | OAuth App / Classic Token (`ghp_...`) | `http://localhost:3000/api/integrations/github/callback` | `repo`, `workflow`, `read:user` |
| **GitHub** | Fine-Grained Token (`github_pat_...`) | — | `Contents (R/W)`, `Workflows (R/W)`, `Actions (R/W)`, `Metadata (Read-only)` |
| **GitLab** | OAuth App / Access Token (`glpat-...`) | `http://localhost:3000/api/integrations/gitlab/callback` | `api`, `read_user`, `write_repository` |

> Project yang terhubung ke **GitHub** otomatis men-generate workflow **`.github/workflows/shipbrick-release.yml`** (GitHub Actions), sedangkan **GitLab** men-generate **`.gitlab-ci.yml`** (GitLab CI/CD). Lihat galeri screenshot lengkap di [docs/DEMO.id.md](docs/DEMO.id.md).

---

## Cara Menjalankan dengan Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Untuk menghentikan container:
```bash
docker compose down      # Data PostgreSQL tetap aman di volume
docker compose down -v   # Reset seluruh data PostgreSQL
```

---

## Flutter Hot Reload & VS Code Extension (Lihat Emulator Langsung di VS Code)

![Demo Ekstensi VS Code SHIPBRICK — Flutter Hot Reload & Emulator Android Side-by-Side](docs/assets/vscode-demo.png)

Pastikan server SHIPBRICK aktif (`docker compose up -d` atau `pnpm dev`), lalu:

```bash
# 1. Sambungkan ADB lokal ke port forward ReDroid & jalankan Flutter
adb connect 127.0.0.1:15555
flutter run -d 127.0.0.1:15555

# 2. (Rekomendasi) Pasang langsung dari VS Code Marketplace (Publisher: MaftuhIchsan)
# https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode
code --install-extension MaftuhIchsan.shipbrick-vscode
```

Lihat demo langkah demi langkah & panduan lengkap ekstensi di [apps/vscode-extension/README.id.md](apps/vscode-extension/README.id.md) (atau [README.md](apps/vscode-extension/README.md) versi Inggris).

---

## Struktur Project

```text
shipbrick/
├── docker-compose.yml
├── .env.example
├── README.md                    # Dokumentasi Bahasa Indonesia (Default)
├── README.en.md                 # English Documentation
├── docs/
│   ├── DEMO.id.md               # Galeri Screenshot Demo (Bahasa Indonesia)
│   ├── DEMO.md                  # Visual Demo & Screenshot Gallery (English)
│   └── assets/                  # Screenshot UI & VS Code Extension
├── infra/
│   └── emulator/
│       └── lima-shipbrick-android.yaml  # Konfigurasi micro-VM Lima + 3 Pengaman
└── apps/
    ├── api/                     # Hono.js + Drizzle ORM + PostgreSQL + GitHub/GitLab OAuth + Emulator Manager
    │   └── src/
    │       ├── db/              # schema.ts, index.ts (auto-init & auto-migrate), seed.ts
    │       ├── lib/             # crypto.ts, flutterInspector.ts, generators.ts, github.ts, gitlab.ts, simulator.ts, emulatorManager.ts, streamProxy.ts
    │       └── routes/          # projects.ts, integrations.ts, workflows.ts, signing.ts, releases.ts, pipelines.ts, emulator.ts
    ├── vscode-extension/        # Ekstensi VS Code (Cek Server Aktif, Panel Emulator di VS Code, ADB Bridge, Flutter Runner)
    │   └── src/                 # extension.ts, emulatorPanel.ts, sidebarProvider.ts, shipbrickClient.ts, adbBridge.ts, types.ts
    └── web/                     # Next.js 16 + Tailwind CSS v4 (Neobrutalism UI, ID/EN)
        └── src/
            ├── app/             # Control Center, Git Plugins (/integrations), Device Lab (/emulator), Publish Wizard, Workflows, Signing Vault, Pipelines, Config, Guide, icon.svg
            ├── components/      # AppShell (with ID|EN toggle), ProjectHeader, PipelineTerminal, CodeInspector
            └── lib/             # api.ts, types.ts, i18n.tsx, flutterProjectParser.ts
```

---

## Lisensi

SHIPBRICK dilisensikan di bawah **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`). Lihat juga [NOTICE](NOTICE).

- **Diperbolehkan (Gratis)**: Penggunaan pribadi, belajar, riset, proyek hobi, institusi pendidikan, organisasi nirlaba, dan self-hosting non-komersial.
- **Dilarang**: Menjual, memperjualbelikan ulang, distribusi komersial, atau menyediakan SHIPBRICK sebagai layanan/SaaS berbayar tanpa izin tertulis dari pemilik hak cipta (`maftuh23`).
