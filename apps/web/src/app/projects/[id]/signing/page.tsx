"use client";

import React, { use, useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { api } from "@/lib/api";
import type {
  CredentialKind,
  ProjectDetailResponse,
  SigningCredential,
} from "@/lib/types";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function fileToText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export default function ProjectSigningVaultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"android" | "ios">("android");
  const [submittingKind, setSubmittingKind] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Android Keystore form
  const [ksForm, setKsForm] = useState({
    label: "Production Upload Keystore",
    fileName: "",
    keystoreBase64: "",
    storePassword: "",
    keyAlias: "",
    keyPassword: "",
  });

  // Google Play Service Account JSON form
  const [playForm, setPlayForm] = useState({
    label: "Google Play Fastlane Service Account",
    fileName: "play-service-account.json",
    serviceAccountJson: "",
  });

  // Apple App Store Connect API (.p8) form
  const [ascForm, setAscForm] = useState({
    label: "App Store Connect API Key",
    fileName: "AuthKey.p8",
    keyId: "",
    issuerId: "",
    p8Content: "",
  });

  // iOS Distribution Cert (.p12) form
  const [certForm, setCertForm] = useState({
    label: "Apple Distribution Certificate",
    fileName: "",
    p12Base64: "",
    p12Password: "",
  });

  // iOS Provisioning Profile (.mobileprovision) form
  const [provForm, setProvForm] = useState({
    label: "App Store Provisioning Profile",
    fileName: "",
    profileBase64: "",
    profileName: "",
    profileUuid: "",
  });

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.getProject(id);
      setDetail(data);
      const targets = data.project.targetPlatforms;
      if (targets?.length === 1) {
        setActiveTab(targets[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const upload = async (
    platform: "android" | "ios",
    kind: CredentialKind,
    label: string,
    fileName: string,
    payload: Record<string, string>
  ) => {
    setSubmittingKind(kind);
    setFeedback(null);
    try {
      await api.uploadCredential(id, {
        platform,
        kind,
        label,
        fileName,
        payload,
      });
      setFeedback({
        type: "success",
        text: `Kredensial '${label}' berhasil divalidasi & dienkripsi AES-256-GCM ke PostgreSQL!`,
      });
      await load();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal menyimpan kredensial.",
      });
    } finally {
      setSubmittingKind(null);
    }
  };

  const handleDelete = async (credId: string) => {
    await api.deleteCredential(credId);
    await load();
  };

  if (loading || !detail) {
    return (
      <AppShell>
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          Membuka Encrypted Signing Vault...
        </div>
      </AppShell>
    );
  }

  const byKind = new Map<CredentialKind, SigningCredential>(
    detail.credentials.map((c) => [c.kind, c])
  );

  const renderSavedCard = (kind: CredentialKind, title: string) => {
    const existing = byKind.get(kind);
    if (!existing) {
      return (
        <div className="border-[2px] border-dashed border-[#111111] bg-[#FAF6EE] p-3 font-mono text-xs font-bold text-[#4B4842]">
          STATUS: BELUM ADA {title.toUpperCase()} TERSIMPAN
        </div>
      );
    }
    return (
      <div className="border-[2px] border-[#111111] bg-[#42E695]/30 p-3.5 flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="w-4 h-4 stroke-[2.5] shrink-0" />
            <span className="font-bold text-sm">{existing.label}</span>
            <span className="font-mono text-[10px] font-bold bg-[#FFFFFF] border-[1.5px] border-[#111111] px-2 py-0.5">
              SHA: {existing.fingerprint}
            </span>
          </div>
          <div className="text-xs font-medium text-[#111111]/85">
            {existing.validationNote}
          </div>
          <div className="font-mono text-[11px] text-[#4B4842]">
            File: {existing.fileName || "-"} ·{" "}
            {Object.entries(existing.metadata)
              .map(([k, v]) => `${k}: ${v}`)
              .join(" · ")}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleDelete(existing.id)}
          className="brutal-btn bg-[#FFFFFF] hover:bg-[#FF5C5C] hover:text-white p-1.5 shrink-0"
          title="Hapus kredensial"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    );
  };

  return (
    <AppShell>
      <ProjectHeader project={detail.project} />

      {/* Vault Encryption Banner */}
      <div className="brutal-box bg-[#111111] text-[#FAF6EE] p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#FFE500] text-[#111111] border-[2px] border-[#FAF6EE] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="font-display font-bold text-base">
              Encrypted Code Signing Vault (AES-256-GCM)
            </div>
            <div className="text-xs text-[#D6D3D1]">
              Semua file .jks, Service Account JSON, .p8, .p12, dan .mobileprovision dienkripsi sebelum masuk PostgreSQL dan hanya didekode di dalam runner saat build.
            </div>
          </div>
        </div>
        <span className="font-mono text-xs font-bold bg-[#42E695] text-[#111111] px-3 py-1 self-start sm:self-center shrink-0">
          {detail.credentials.length} SECRETS AKTIF
        </span>
      </div>

      {feedback && (
        <div
          className={`brutal-box p-4 mb-6 font-bold text-sm flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-[#42E695] text-[#111111]"
              : "bg-[#FF5C5C] text-[#FFFFFF]"
          }`}
        >
          {feedback.type === "success" ? (
            <ShieldCheck className="w-5 h-5 shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Platform Switcher */}
      <div className="flex gap-3 mb-6">
        <button
          type="button"
          id="vault-tab-android"
          onClick={() => setActiveTab("android")}
          className={`brutal-btn px-5 py-3 text-sm font-bold flex items-center gap-2 ${
            activeTab === "android" ? "bg-[#42E695]" : "bg-[#FFFFFF]"
          }`}
        >
          <KeyRound className="w-4 h-4 stroke-[2.5]" />
          Android Play Store (2 Kredensial)
        </button>
        <button
          type="button"
          id="vault-tab-ios"
          onClick={() => setActiveTab("ios")}
          className={`brutal-btn px-5 py-3 text-sm font-bold flex items-center gap-2 ${
            activeTab === "ios" ? "bg-[#4CC9F0]" : "bg-[#FFFFFF]"
          }`}
        >
          <KeyRound className="w-4 h-4 stroke-[2.5]" />
          Apple App Store / iOS (3 Kredensial)
        </button>
      </div>

      {/* ANDROID VAULT */}
      {activeTab === "android" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Android Upload Keystore (.jks) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void upload("android", "android_keystore", ksForm.label, ksForm.fileName, {
                keystoreBase64: ksForm.keystoreBase64,
                storePassword: ksForm.storePassword,
                keyAlias: ksForm.keyAlias,
                keyPassword: ksForm.keyPassword,
              });
            }}
            className="brutal-box bg-[#FFFFFF] p-6 space-y-4"
          >
            <div className="inline-block bg-[#42E695] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
              ANDROID 01 / 02 · UPLOAD KEYSTORE
            </div>
            <h3 className="font-display text-xl font-bold">
              Android Upload Keystore (.jks / .keystore)
            </h3>

            {renderSavedCard("android_keystore", "Keystore")}

            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Pilih File .jks / .keystore *
              </label>
              <label className="brutal-btn bg-[#FAF6EE] px-4 py-3 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                {ksForm.fileName || "Klik untuk upload file upload-keystore.jks"}
                <input
                  type="file"
                  accept=".jks,.keystore"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const b64 = await fileToBase64(f);
                    setKsForm((prev) => ({
                      ...prev,
                      fileName: f.name,
                      keystoreBase64: b64,
                    }));
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Key Alias *
                </label>
                <input
                  required
                  value={ksForm.keyAlias}
                  onChange={(e) =>
                    setKsForm({ ...ksForm, keyAlias: e.target.value })
                  }
                  placeholder="upload"
                  className="brutal-input w-full px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Store Password *
                </label>
                <input
                  required
                  type="password"
                  value={ksForm.storePassword}
                  onChange={(e) =>
                    setKsForm({ ...ksForm, storePassword: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Key Password *
              </label>
              <input
                required
                type="password"
                value={ksForm.keyPassword}
                onChange={(e) =>
                  setKsForm({ ...ksForm, keyPassword: e.target.value })
                }
                className="brutal-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={submittingKind === "android_keystore"}
              className="brutal-btn bg-[#FFE500] w-full py-2.5 text-sm font-bold"
            >
              {submittingKind === "android_keystore"
                ? "Mengenkripsi..."
                : "Simpan & Enkripsi Keystore"}
            </button>
          </form>

          {/* 2. Google Play Service Account JSON */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void upload(
                "android",
                "google_play_service_account",
                playForm.label,
                playForm.fileName,
                { serviceAccountJson: playForm.serviceAccountJson }
              );
            }}
            className="brutal-box bg-[#FFFFFF] p-6 space-y-4"
          >
            <div className="inline-block bg-[#42E695] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
              ANDROID 02 / 02 · GOOGLE PLAY API
            </div>
            <h3 className="font-display text-xl font-bold">
              Google Play Service Account JSON
            </h3>

            {renderSavedCard("google_play_service_account", "Play JSON")}

            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Upload File .json dari Google Cloud IAM
              </label>
              <label className="brutal-btn bg-[#FAF6EE] px-4 py-2.5 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                Pilih file service-account.json
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const txt = await fileToText(f);
                    setPlayForm((prev) => ({
                      ...prev,
                      fileName: f.name,
                      serviceAccountJson: txt,
                    }));
                  }}
                />
              </label>
            </div>

            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Atau Paste Isi Service Account JSON *
              </label>
              <textarea
                required
                rows={5}
                value={playForm.serviceAccountJson}
                onChange={(e) =>
                  setPlayForm({ ...playForm, serviceAccountJson: e.target.value })
                }
                placeholder='{"type": "service_account", "project_id": "...", "client_email": "...", "private_key": "..."}'
                className="brutal-input w-full p-3 text-xs font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={submittingKind === "google_play_service_account"}
              className="brutal-btn bg-[#FFE500] w-full py-2.5 text-sm font-bold"
            >
              {submittingKind === "google_play_service_account"
                ? "Memvalidasi JSON..."
                : "Validasi & Enkripsi Play JSON"}
            </button>
          </form>
        </div>
      )}

      {/* IOS VAULT */}
      {activeTab === "ios" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 1. App Store Connect API Key (.p8) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void upload(
                "ios",
                "apple_app_store_connect_api",
                ascForm.label,
                ascForm.fileName,
                {
                  keyId: ascForm.keyId,
                  issuerId: ascForm.issuerId,
                  p8Content: ascForm.p8Content,
                }
              );
            }}
            className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5"
          >
            <div className="inline-block bg-[#4CC9F0] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
              IOS 01 / 03 · ASC API KEY
            </div>
            <h3 className="font-display text-lg font-bold">
              App Store Connect API (.p8)
            </h3>
            {renderSavedCard("apple_app_store_connect_api", "ASC API Key")}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                  Key ID *
                </label>
                <input
                  required
                  value={ascForm.keyId}
                  onChange={(e) =>
                    setAscForm({ ...ascForm, keyId: e.target.value })
                  }
                  placeholder="8X4L2M9P3Q"
                  className="brutal-input w-full px-2.5 py-2 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                  Issuer ID *
                </label>
                <input
                  required
                  value={ascForm.issuerId}
                  onChange={(e) =>
                    setAscForm({ ...ascForm, issuerId: e.target.value })
                  }
                  placeholder="69a6de71-..."
                  className="brutal-input w-full px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <label className="brutal-btn bg-[#FAF6EE] px-3 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              Upload file AuthKey_*.p8
              <input
                type="file"
                accept=".p8"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const txt = await fileToText(f);
                  setAscForm((prev) => ({
                    ...prev,
                    fileName: f.name,
                    p8Content: txt,
                  }));
                }}
              />
            </label>

            <textarea
              required
              rows={4}
              value={ascForm.p8Content}
              onChange={(e) =>
                setAscForm({ ...ascForm, p8Content: e.target.value })
              }
              placeholder="-----BEGIN PRIVATE KEY-----"
              className="brutal-input w-full p-2.5 text-xs font-mono"
            />

            <button
              type="submit"
              disabled={submittingKind === "apple_app_store_connect_api"}
              className="brutal-btn bg-[#FFE500] w-full py-2.5 text-xs font-bold"
            >
              Simpan App Store Connect API
            </button>
          </form>

          {/* 2. Distribution Certificate (.p12) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void upload(
                "ios",
                "ios_distribution_cert",
                certForm.label,
                certForm.fileName,
                {
                  p12Base64: certForm.p12Base64,
                  p12Password: certForm.p12Password,
                }
              );
            }}
            className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5"
          >
            <div className="inline-block bg-[#4CC9F0] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
              IOS 02 / 03 · CERT .P12
            </div>
            <h3 className="font-display text-lg font-bold">
              Apple Distribution Cert (.p12)
            </h3>
            {renderSavedCard("ios_distribution_cert", "Distribution Cert")}

            <label className="brutal-btn bg-[#FAF6EE] px-3 py-3 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              {certForm.fileName || "Pilih file AppleDistribution.p12"}
              <input
                type="file"
                accept=".p12,.pfx"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const b64 = await fileToBase64(f);
                  setCertForm((prev) => ({
                    ...prev,
                    fileName: f.name,
                    p12Base64: b64,
                  }));
                }}
              />
            </label>

            <div>
              <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                Password Sertifikat .p12 *
              </label>
              <input
                required
                type="password"
                value={certForm.p12Password}
                onChange={(e) =>
                  setCertForm({ ...certForm, p12Password: e.target.value })
                }
                className="brutal-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={submittingKind === "ios_distribution_cert"}
              className="brutal-btn bg-[#FFE500] w-full py-2.5 text-xs font-bold"
            >
              Simpan Sertifikat .p12
            </button>
          </form>

          {/* 3. Provisioning Profile (.mobileprovision) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void upload(
                "ios",
                "ios_provisioning_profile",
                provForm.label,
                provForm.fileName,
                {
                  profileBase64: provForm.profileBase64,
                  profileName: provForm.profileName,
                  profileUuid: provForm.profileUuid,
                  bundleId: detail.project.iosBundleId,
                }
              );
            }}
            className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5"
          >
            <div className="inline-block bg-[#4CC9F0] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
              IOS 03 / 03 · PROFILE
            </div>
            <h3 className="font-display text-lg font-bold">
              Provisioning Profile
            </h3>
            {renderSavedCard("ios_provisioning_profile", "Provisioning Profile")}

            <label className="brutal-btn bg-[#FAF6EE] px-3 py-3 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              {provForm.fileName || "Pilih file *.mobileprovision"}
              <input
                type="file"
                accept=".mobileprovision"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const b64 = await fileToBase64(f);
                  setProvForm((prev) => ({
                    ...prev,
                    fileName: f.name,
                    profileName: prev.profileName || f.name.replace(/\.mobileprovision$/i, ""),
                    profileBase64: b64,
                  }));
                }}
              />
            </label>

            <div>
              <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                Nama Provisioning Profile (persis seperti di Apple Portal) *
              </label>
              <input
                required
                value={provForm.profileName}
                onChange={(e) =>
                  setProvForm({ ...provForm, profileName: e.target.value })
                }
                placeholder="MyApp_AppStore_Prod"
                className="brutal-input w-full px-3 py-2 text-xs font-mono font-bold"
              />
            </div>

            <button
              type="submit"
              disabled={submittingKind === "ios_provisioning_profile"}
              className="brutal-btn bg-[#FFE500] w-full py-2.5 text-xs font-bold"
            >
              Simpan Provisioning Profile
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
