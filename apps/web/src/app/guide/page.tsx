"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Server,
  Smartphone,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

function Snippet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative border-[2.5px] border-[#111111] bg-[#141414] text-[#F4F4EE] p-4 mt-2 overflow-x-auto">
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
        className="absolute top-2.5 right-2.5 bg-[#FFE500] text-[#111111] border-[2px] border-[#111111] px-2.5 py-1 font-mono text-[11px] font-bold flex items-center gap-1 cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className="font-mono text-xs leading-6 pr-20">{code}</pre>
    </div>
  );
}

export default function SetupGuidePage() {
  return (
    <AppShell>
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#4B4842] hover:text-[#111111] mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Control Center
        </Link>

        <div className="brutal-box-lg bg-[#4CC9F0] p-6 sm:p-8">
          <div className="inline-block bg-[#111111] text-[#FFE500] font-mono text-xs font-bold uppercase px-3 py-1 mb-3">
            BLUEPRINT PRODUKSI · ZERO MANUAL PUBLISH
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold">
            Panduan Lengkap Setup Flutter, GitLab Runner, Play Store &amp; App Store
          </h1>
          <p className="text-sm sm:text-base font-semibold mt-2 max-w-3xl">
            Ikuti 4 langkah satu kali ini agar seluruh rilis aplikasi Flutter Anda berjalan 100% otomatis dari ShipBrick ke Google Play Console dan Apple App Store Connect.
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Step 1: Android Keystore & Gradle */}
        <section className="brutal-box bg-[#FFFFFF] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <span className="brutal-badge bg-[#42E695] px-3 py-1 font-mono text-xs font-bold">
              LANGKAH 01
            </span>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <Smartphone className="w-5 h-5 stroke-[2.5]" />
              Siapkan Android Upload Keystore &amp; Gradle Signing
            </h2>
          </div>
          <p className="text-sm text-[#4B4842] font-medium">
            Buat file <code>upload-keystore.jks</code> sekali saja lalu upload ke menu <strong>Signing Vault</strong> di ShipBrick. Pastikan <code>android/app/build.gradle.kts</code> membaca <code>android/key.properties</code> (yang otomatis digenerate runner saat CI berjalan):
          </p>
          <Snippet
            code={`# 1. Generate Android Upload Keystore (cukup sekali per aplikasi)
keytool -genkey -v -keystore upload-keystore.jks \\
  -keyalg RSA -keysize 2048 -validity 10000 \\
  -alias upload

# 2. Pastikan di android/app/build.gradle.kts membaca key.properties:
val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}`}
          />
        </section>

        {/* Step 2: Google Play Service Account */}
        <section className="brutal-box bg-[#FFFFFF] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <span className="brutal-badge bg-[#42E695] px-3 py-1 font-mono text-xs font-bold">
              LANGKAH 02
            </span>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <KeyRound className="w-5 h-5 stroke-[2.5]" />
              Buat Google Play Service Account JSON (Fastlane Supply)
            </h2>
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-sm font-medium text-[#111111]">
            <li>Buka <strong>Google Cloud Console → IAM &amp; Admin → Service Accounts</strong>, buat Service Account baru (misal <code>shipbrick-play-deploy</code>) lalu aktifkan <strong>Google Play Android Developer API</strong>.</li>
            <li>Pada tab <strong>Keys</strong>, klik <em>Add Key → Create new key → JSON</em> dan simpan file <code>.json</code> tersebut.</li>
            <li>Buka <strong>Google Play Console → Users and permissions → Invite new users</strong>, masukkan email Service Account tersebut dan beri izin <em>Releases (Production, Testing tracks)</em>.</li>
            <li>Upload file <code>.json</code> di halaman <strong>Signing Vault → Android</strong> pada ShipBrick.</li>
          </ol>
        </section>

        {/* Step 3: Apple App Store Connect API Key */}
        <section className="brutal-box bg-[#FFFFFF] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <span className="brutal-badge bg-[#4CC9F0] px-3 py-1 font-mono text-xs font-bold">
              LANGKAH 03
            </span>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <KeyRound className="w-5 h-5 stroke-[2.5]" />
              Setup Apple App Store Connect API Key (.p8), Cert (.p12) &amp; Profile
            </h2>
          </div>
          <ol className="list-decimal pl-5 space-y-1.5 text-sm font-medium text-[#111111]">
            <li>Buka <strong>App Store Connect → Users and Access → Integrations → App Store Connect API</strong>, buat key baru dengan akses <strong>App Manager</strong>. Catat <strong>Key ID</strong>, <strong>Issuer ID</strong>, dan download file <code>AuthKey_XXXX.p8</code> (hanya bisa didownload 1x!).</li>
            <li>Export sertifikat <strong>Apple Distribution</strong> dari Keychain Access di Mac dalam format <code>.p12</code> beserta passwordnya.</li>
            <li>Download <strong>App Store Distribution Provisioning Profile</strong> (<code>.mobileprovision</code>) dari Apple Developer Portal sesuai Bundle ID aplikasi Anda.</li>
            <li>Upload ketiganya ke <strong>Signing Vault → iOS</strong> di ShipBrick. Semua terenkripsi AES-256-GCM dan otomatis disinkronkan ke GitLab CI Variables!</li>
          </ol>
        </section>

        {/* Step 4: GitLab Runner (Linux Android + macOS iOS) */}
        <section className="brutal-box bg-[#FFFFFF] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <span className="brutal-badge bg-[#FFE500] px-3 py-1 font-mono text-xs font-bold">
              LANGKAH 04
            </span>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <Server className="w-5 h-5 stroke-[2.5]" />
              Aktifkan GitLab Runner (Linux Docker untuk Android &amp; macOS untuk iOS)
            </h2>
          </div>
          <p className="text-sm text-[#4B4842] font-medium">
            Untuk <strong>Android</strong>, Anda bisa memakai GitLab Shared Runner (tag <code>docker</code>) atau VPS Docker Anda sendiri. Untuk <strong>iOS (Xcode)</strong>, Apple mewajibkan runner macOS — gunakan <strong>GitLab SaaS macOS Runner</strong> (tag <code>saas-macos-medium-m1</code>) atau pasang GitLab Runner di Mac Mini kantor Anda:
          </p>
          <Snippet
            code={`# Contoh registrasi Self-Hosted Linux Docker Runner untuk Android:
docker run -d --name gitlab-runner --restart always \\
  -v /var/run/docker.sock:/var/run/docker.sock \\
  -v gitlab-runner-config:/etc/gitlab-runner \\
  gitlab/gitlab-runner:latest

# Registrasi Self-Hosted macOS Runner (di Mac Mini dengan Xcode & Flutter):
brew install gitlab-runner fastlane cocoapods
gitlab-runner register --executor shell --tag-list "macos-ios-builder"
brew services start gitlab-runner`}
          />
        </section>

        {/* Step 5: Self-Host ShipBrick with Docker Compose */}
        <section className="brutal-box bg-[#FFE500] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <span className="brutal-badge bg-[#111111] text-[#FFE500] px-3 py-1 font-mono text-xs font-bold">
              DOCKER DEPLOY
            </span>
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <Cpu className="w-5 h-5 stroke-[2.5]" />
              Menjalankan SHIPBRICK di Server Anda dengan Docker
            </h2>
          </div>
          <Snippet
            code={`cp .env.example .env
# Edit ENCRYPTION_SECRET & POSTGRES_PASSWORD di file .env
docker compose up -d --build

# Akses Dashboard ShipBrick di http://localhost:3000
# Backend Hono.js + PostgreSQL otomatis terinisialisasi!`}
          />
        </section>
      </div>
    </AppShell>
  );
}
