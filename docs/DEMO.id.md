# SHIPBRICK — Galeri Screenshot & Demo Visual

> 🇮🇩 **Bahasa Indonesia** | 🇬🇧 [English Version (DEMO.md)](DEMO.md) | ⬅️ [Kembali ke README](../README.md)

Jelajahi tampilan lengkap **SHIPBRICK** bergaya Neobrutalism — mulai dari Control Center multi-stack, Publish Wizard 6 Tahap, Signing Vault terenkripsi AES-256-GCM, generator `.gitlab-ci.yml` & Fastlane otomatis, hingga Device Lab Android RAM ringan dan **Ekstensi VS Code Side-by-Side**.

### Daftar Tampilan
1. [Control Center Dashboard](#1-control-center-dashboard)
2. [Publish Wizard 6 Tahap](#2-publish-wizard-6-tahap)
3. [Signing Vault Terenkripsi AES-256-GCM](#3-signing-vault-terenkripsi-aes-256-gcm)
4. [Generator `.gitlab-ci.yml` / GitHub Actions & Fastlane Otomatis](#4-generator-gitlab-ciyml--github-actions--fastlane-otomatis)
5. [Device Lab — Emulator Android RAM Ringan (`/emulator`)](#5-device-lab--emulator-android-ram-ringan-emulator)
6. [Panduan Interaktif Flutter Hot Reload & VS Code](#6-panduan-interaktif-flutter-hot-reload--vs-code)
7. [Git Plugins — OAuth 1-Klik GitHub & GitLab (`/integrations`)](#7-git-plugins--oauth-1-klik-github--gitlab-integrations)
8. [Setup OAuth App & Checklist Permission GitHub / GitLab](#8-setup-oauth-app--checklist-permission-github--gitlab)
9. [VS Code Extension — Editor Flutter & Layar Emulator Side-by-Side](#9-vs-code-extension--editor-flutter--layar-emulator-side-by-side)

---

## 1. Control Center Dashboard
Kelola seluruh aplikasi **Flutter, Kotlin, dan Java** dalam satu layar lengkap dengan status backend (`Hono + Postgres`), badge kesiapan **Play Store & App Store**, auto-deteksi folder lokal, dan tombol ganti bahasa `ID | EN`.

![Dashboard Control Center SHIPBRICK](assets/01-control-center.png)

---

## 2. Publish Wizard 6 Tahap
Alur rilis tanpa manual ke **Google Play Store** dan **Apple App Store / TestFlight**: pilih platform, auto-increment `build-number`, preflight signing gate, override build flags, inspeksi YAML/Fastlane, hingga live monitor log via SSE.

![Publish Wizard 6 Tahap SHIPBRICK](assets/02-publish-wizard.png)

---

## 3. Signing Vault Terenkripsi AES-256-GCM
Simpan Android keystore `.jks`, Google Play Service Account JSON, Apple App Store Connect `.p8`, sertifikat `.p12`, dan `.mobileprovision` secara terenkripsi beserta fingerprint SHA-256 dan sinkronisasi otomatis ke GitLab CI Variables.

![Signing Vault Terenkripsi SHIPBRICK](assets/03-signing-vault.png)

---

## 4. Generator `.gitlab-ci.yml` / GitHub Actions & Fastlane Otomatis
Pratinjau, salin, unduh, atau commit 1-klik file `.gitlab-ci.yml` (GitLab CI/CD) maupun `.github/workflows/shipbrick-release.yml` (GitHub Actions), `android/fastlane/Fastfile`, `ios/fastlane/Fastfile`, `ExportOptions.plist`, dan changelog dwibahasa (`id-ID` / `en-US`) langsung ke repository Anda.

![Generator CI/CD Config SHIPBRICK](assets/04-config-generator.png)

---

## 5. Device Lab — Emulator Android RAM Ringan (`/emulator`)
Jalankan **ReDroid Android 12 ARM64 + `ws-scrcpy`** di dalam Lima micro-VM dengan 3 pengaman otomatis (**Ephemeral `/data`**, **Batas Disk 15 GB**, **Auto-Sleep ke 0 MB RAM**) plus upload & install `.apk` langsung dari browser.

![Device Lab Emulator Android SHIPBRICK](assets/05-device-lab.png)

---

## 6. Panduan Interaktif Flutter Hot Reload & VS Code
Langsung tersedia di halaman `/emulator`: indikator live `SERVER: ONLINE` & `ADB HOST: 127.0.0.1:15555` lengkap dengan tombol Copy 1-klik untuk `docker compose`, `adb connect`, `flutter run`, dan pemasangan VS Code Extension.

![Panduan Step-by-Step Flutter Hot Reload & VS Code](assets/06-flutter-vscode-steps.png)

---

## 7. Git Plugins — OAuth 1-Klik GitHub & GitLab (`/integrations`)
Hubungkan akun **GitHub (GitHub Actions)** dan **GitLab (GitLab CI/CD)** sekali saja melalui tombol **OAuth** (atau simpan token terenkripsi **AES-256-GCM**), lalu pilih repositori langsung dari dropdown di seluruh project tanpa mengetik token manual lagi.

![Git Plugins GitHub & GitLab OAuth SHIPBRICK](assets/07-git-plugins.png)

---

## 8. Setup OAuth App & Checklist Permission GitHub / GitLab
Dilengkapi Callback URL siap salin (`Copy`), tautan langsung untuk membuat OAuth App baru, serta checklist scope/permission wajib langsung di dalam UI:
- **GitHub OAuth / Classic Token (`ghp_...`)**: `repo`, `workflow`, `read:user`
- **GitHub Fine-Grained Token (`github_pat_...`)**: `Contents (R/W)`, `Workflows (R/W)`, `Actions (R/W)`, `Metadata (R)`
- **GitLab OAuth / Token (`glpat-...`)**: `api`, `read_user`, `write_repository`

![Setup OAuth App & Permission Checklist GitHub GitLab](assets/08-git-plugins-oauth-setup.png)

---

## 9. VS Code Extension — Editor Flutter & Layar Emulator Side-by-Side
Ngoding Dart sambil melihat hasil **Flutter Hot Reload** langsung di samping editor VS Code — tanpa bolak-balik browser, lengkap dengan cek status server SHIPBRICK aktif, 1-klik `adb connect`, dan auto-heartbeat anti auto-sleep.

- **Install dari VS Code Marketplace**: [MaftuhIchsan.shipbrick-vscode](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
  ```bash
  code --install-extension MaftuhIchsan.shipbrick-vscode
  ```

![Demo Ekstensi VS Code SHIPBRICK Side-by-Side](assets/vscode-demo.png)

---

[⬅️ Kembali ke README](../README.md) · [Pasang VS Code Extension](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
