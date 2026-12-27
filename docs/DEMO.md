# SHIPBRICK — Visual Demo & Screenshot Gallery

> 🇬🇧 **English** | 🇮🇩 [Bahasa Indonesia (DEMO.id.md)](DEMO.id.md) | ⬅️ [Back to README](../README.en.md)

Explore SHIPBRICK's full Neobrutalist UI — from multi-stack project management, the 6-Step Zero-Manual Publish Wizard, AES-256-GCM Encrypted Signing Vault, and Auto-Generated GitLab CI/Fastlane configs to the Lightweight-RAM Android Device Lab and **Side-by-Side VS Code Extension**.

### Quick Jump
1. [Control Center Dashboard](#1-control-center-dashboard)
2. [6-Step Guided Publish Wizard](#2-6-step-guided-publish-wizard)
3. [AES-256-GCM Encrypted Signing Vault](#3-aes-256-gcm-encrypted-signing-vault)
4. [Auto-Generated `.gitlab-ci.yml` / GitHub Actions & Fastlane Config Inspector](#4-auto-generated-gitlab-ciyml--github-actions--fastlane-config-inspector)
5. [Lightweight-RAM Browser Device Lab (`/emulator`)](#5-lightweight-ram-browser-device-lab-emulator)
6. [Interactive Flutter Hot Reload & VS Code Integration Guide](#6-interactive-flutter-hot-reload--vs-code-integration-guide)
7. [Git Plugins — One-Click GitHub & GitLab OAuth (`/integrations`)](#7-git-plugins--one-click-github--gitlab-oauth-integrations)
8. [OAuth App Setup & GitHub / GitLab Permission Checklist](#8-oauth-app-setup--github--gitlab-permission-checklist)
9. [VS Code Extension — Side-by-Side Flutter Editor & Live Android Emulator](#9-vs-code-extension--side-by-side-flutter-editor--live-android-emulator)

---

## 1. Control Center Dashboard
Manage **Flutter, Kotlin, and Java** apps in one place with live backend health (`Hono + Postgres`), project readiness badges (`Play Store` & `App Store`), quick local folder auto-detection, and bilingual `ID | EN` toggle.

![SHIPBRICK Control Center Dashboard](assets/01-control-center.png)

---

## 2. 6-Step Guided Publish Wizard
Zero-manual mobile releases to **Google Play Store** and **Apple App Store / TestFlight**: choose platforms, auto-increment build numbers, pass preflight signing checks, customize build flags, inspect generated YAML/Fastlane files, and monitor live SSE logs.

![SHIPBRICK 6-Step Guided Publish Wizard](assets/02-publish-wizard.png)

---

## 3. AES-256-GCM Encrypted Signing Vault
Store Android `.jks` keystores, Google Play Service Account JSON, Apple App Store Connect `.p8` API keys, `.p12` certificates, and `.mobileprovision` profiles encrypted at rest with SHA-256 fingerprints and automatic GitLab CI Variable sync.

![SHIPBRICK Encrypted Signing Vault](assets/03-signing-vault.png)

---

## 4. Auto-Generated `.gitlab-ci.yml` / GitHub Actions & Fastlane Config Inspector
Inspect, copy, download, or 1-click commit auto-generated `.gitlab-ci.yml` (GitLab CI/CD) or `.github/workflows/shipbrick-release.yml` (GitHub Actions), `android/fastlane/Fastfile`, `ios/fastlane/Fastfile`, `ExportOptions.plist`, and bilingual changelogs (`id-ID` / `en-US`) directly to your repository.

![SHIPBRICK CI/CD Config Generator](assets/04-config-generator.png)

---

## 5. Lightweight-RAM Browser Device Lab (`/emulator`)
Run **ReDroid Android 12 ARM64 + `ws-scrcpy`** inside a lightweight Lima micro-VM with 3 built-in safeguards (**Ephemeral `/data`**, **15 GB Disk Cap**, **Auto-Sleep to 0 MB RAM**) plus direct browser `.apk` upload & install.

![SHIPBRICK Lightweight Browser Device Lab](assets/05-device-lab.png)

---

## 6. Interactive Flutter Hot Reload & VS Code Integration Guide
Built right into `/emulator`: live `SERVER: ONLINE` and `ADB HOST: 127.0.0.1:15555` readiness indicators with 1-click copyable commands for `docker compose`, `adb connect`, `flutter run`, and installing the VS Code Extension.

![SHIPBRICK Step-by-Step Flutter Hot Reload and VS Code Guide](assets/06-flutter-vscode-steps.png)

---

## 7. Git Plugins — One-Click GitHub & GitLab OAuth (`/integrations`)
Authenticate your **GitHub (GitHub Actions)** and **GitLab (GitLab CI/CD)** accounts once via **OAuth** (or save an **AES-256-GCM** encrypted token), then browse and pick repositories straight from a dropdown across all projects with zero manual token pasting.

![SHIPBRICK Git Plugins GitHub & GitLab OAuth](assets/07-git-plugins.png)

---

## 8. OAuth App Setup & GitHub / GitLab Permission Checklist
Includes a 1-click copyable Callback URL, direct link to create an OAuth App, and built-in permission checklists right inside the UI:
- **GitHub OAuth / Classic Token (`ghp_...`)**: `repo`, `workflow`, `read:user`
- **GitHub Fine-Grained Token (`github_pat_...`)**: `Contents (R/W)`, `Workflows (R/W)`, `Actions (R/W)`, `Metadata (R)`
- **GitLab OAuth / Token (`glpat-...`)**: `api`, `read_user`, `write_repository`

![SHIPBRICK OAuth App Setup & Permission Checklist](assets/08-git-plugins-oauth-setup.png)

---

## 9. VS Code Extension — Side-by-Side Flutter Editor & Live Android Emulator
Code in Dart and preview your running Flutter app with **full Hot Reload** right beside your editor in VS Code — no browser switching, with live server health monitoring, 1-click ADB connect, and keep-awake auto-heartbeat.

- **Install from VS Code Marketplace**: [MaftuhIchsan.shipbrick-vscode](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
  ```bash
  code --install-extension MaftuhIchsan.shipbrick-vscode
  ```

![SHIPBRICK VS Code Extension Side-by-Side Demo](assets/vscode-demo.png)

---

[⬅️ Back to README](../README.en.md) · [Install VS Code Extension](https://marketplace.visualstudio.com/items?itemName=MaftuhIchsan.shipbrick-vscode)
