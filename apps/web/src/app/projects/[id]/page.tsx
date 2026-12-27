"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Rocket,
  Save,
  Trash2,
  Wifi,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { api } from "@/lib/api";
import type {
  GitConnectionItem,
  GitProviderKind,
  ProjectDetailResponse,
} from "@/lib/types";

export default function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingGitlab, setTestingGitlab] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: "",
    description: "",
    flutterVersion: "3.29.0",
    targetPlatforms: ["android", "ios"] as ("android" | "ios")[],
    androidPackageName: "",
    iosBundleId: "",
    appleTeamId: "",
    gitProvider: "gitlab" as GitProviderKind,
    gitConnectionId: null as string | null,
    gitlabHost: "https://gitlab.com",
    gitlabProjectId: "",
    gitlabDefaultBranch: "main",
    gitlabAccessToken: "",
    gitlabRunnerTagAndroid: "docker",
    gitlabRunnerTagIos: "saas-macos-medium-m1",
    slackWebhookUrl: "",
    discordWebhookUrl: "",
  });
  const [gitConnections, setGitConnections] = useState<GitConnectionItem[]>([]);

  // Env Var form
  const [envForm, setEnvForm] = useState({
    key: "",
    value: "",
    isSecret: true,
    isDartDefine: true,
    scope: "all",
  });

  const load = async () => {
    setLoading(true);
    try {
      const [data, integ] = await Promise.all([
        api.getProject(id),
        api.listIntegrations().catch(() => null),
      ]);
      setDetail(data);
      if (integ) setGitConnections(integ.connections);
      setForm({
        name: data.project.name,
        description: data.project.description,
        flutterVersion: data.project.flutterVersion,
        targetPlatforms: data.project.targetPlatforms?.length
          ? data.project.targetPlatforms
          : ["android", "ios"],
        androidPackageName: data.project.androidPackageName,
        iosBundleId: data.project.iosBundleId,
        appleTeamId: data.project.appleTeamId,
        gitProvider: data.project.gitProvider || "gitlab",
        gitConnectionId: data.project.gitConnectionId ?? null,
        gitlabHost: data.project.gitlabHost,
        gitlabProjectId: data.project.gitlabProjectId,
        gitlabDefaultBranch: data.project.gitlabDefaultBranch,
        gitlabAccessToken: "",
        gitlabRunnerTagAndroid: data.project.gitlabRunnerTagAndroid,
        gitlabRunnerTagIos: data.project.gitlabRunnerTagIos,
        slackWebhookUrl: data.project.slackWebhookUrl,
        discordWebhookUrl: data.project.discordWebhookUrl,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.updateProject(id, {
        ...form,
        ...(form.gitlabAccessToken
          ? { gitlabAccessToken: form.gitlabAccessToken }
          : {}),
      });
      setMessage({
        type: "success",
        text: "Pengaturan project & GitLab berhasil disimpan ke PostgreSQL.",
      });
      await load();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestGitLab = async () => {
    setTestingGitlab(true);
    setMessage(null);
    try {
      const res = await api.testGitLab(id, {
        gitProvider: form.gitProvider,
        gitConnectionId: form.gitConnectionId,
        gitlabHost: form.gitlabHost,
        gitlabProjectId: form.gitlabProjectId,
        gitlabAccessToken: form.gitlabAccessToken || undefined,
      });
      setMessage({
        type: "success",
        text: `Koneksi ${form.gitProvider === "github" ? "GitHub" : "GitLab"} BERHASIL! Repo: ${res.pathWithNamespace} (${res.branches?.length || 1} branch ditemukan).`,
      });
      await load();
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : `Gagal menghubungi ${form.gitProvider === "github" ? "GitHub" : "GitLab"} API.`,
      });
    } finally {
      setTestingGitlab(false);
    }
  };

  const handleAddEnvVar = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await api.createEnvVar(id, {
        ...envForm,
        key: envForm.key.trim().toUpperCase(),
      });
      setEnvForm({
        key: "",
        value: "",
        isSecret: true,
        isDartDefine: true,
        scope: "all",
      });
      setMessage({
        type: "success",
        text: "Environment variable terenkripsi berhasil ditambahkan.",
      });
      await load();
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menambah environment variable.",
      });
    }
  };

  const handleDeleteEnvVar = async (varId: string) => {
    await api.deleteEnvVar(id, varId);
    await load();
  };

  if (loading || !detail) {
    return (
      <AppShell>
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          Memuat workspace project...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <ProjectHeader project={detail.project} />

      {message && (
        <div
          className={`brutal-box p-4 mb-6 font-bold text-sm ${
            message.type === "success"
              ? "bg-[#42E695] text-[#111111]"
              : "bg-[#FF5C5C] text-[#FFFFFF]"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Top Preflight Summary Grid */}
      {(() => {
        const activeTargets = detail.project.targetPlatforms?.length
          ? detail.project.targetPlatforms
          : (["android", "ios"] as ("android" | "ios")[]);
        const showAndroid = activeTargets.includes("android");
        const showIos = activeTargets.includes("ios");
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-7">
            <div
              className={`brutal-box p-5 ${
                !showAndroid
                  ? "bg-[#F1EADC] opacity-75"
                  : detail.preflight.androidReady
                    ? "bg-[#42E695]"
                    : "bg-[#FF9F1C]"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-bold uppercase">
                  GOOGLE PLAY STORE
                </span>
                {!showAndroid ? (
                  <span className="border-[1.5px] border-[#111111] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold">
                    NONAKTIF
                  </span>
                ) : detail.preflight.androidReady ? (
                  <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                ) : (
                  <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
                )}
              </div>
              <div className="font-display font-bold text-xl">
                {!showAndroid
                  ? "Tidak Ditargetkan"
                  : detail.preflight.androidReady
                    ? "Signing Android Lengkap"
                    : "Butuh Keystore / Play JSON"}
              </div>
              {showAndroid ? (
                <Link
                  href={`/projects/${id}/signing`}
                  className="inline-block mt-3 brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold"
                >
                  Kelola Vault Android →
                </Link>
              ) : (
                <p className="text-xs font-semibold text-[#4B4842] mt-2">
                  Project ini diset khusus App Store. Anda bisa mengaktifkan Play Store kapan saja di pengaturan di bawah.
                </p>
              )}
            </div>

            <div
              className={`brutal-box p-5 ${
                !showIos
                  ? "bg-[#F1EADC] opacity-75"
                  : detail.preflight.iosReady
                    ? "bg-[#4CC9F0]"
                    : "bg-[#FF9F1C]"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-bold uppercase">
                  APPLE APP STORE
                </span>
                {!showIos ? (
                  <span className="border-[1.5px] border-[#111111] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold">
                    NONAKTIF
                  </span>
                ) : detail.preflight.iosReady ? (
                  <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                ) : (
                  <AlertTriangle className="w-5 h-5 stroke-[2.5]" />
                )}
              </div>
              <div className="font-display font-bold text-xl">
                {!showIos
                  ? "Tidak Ditargetkan"
                  : detail.preflight.iosReady
                    ? "Signing iOS Lengkap"
                    : "Butuh .p8 / .p12 / Profile"}
              </div>
              {showIos ? (
                <Link
                  href={`/projects/${id}/signing`}
                  className="inline-block mt-3 brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold"
                >
                  Kelola Vault iOS →
                </Link>
              ) : (
                <p className="text-xs font-semibold text-[#4B4842] mt-2">
                  Project ini diset khusus Play Store. Anda bisa mengaktifkan App Store kapan saja di pengaturan di bawah.
                </p>
              )}
            </div>

            <div className="brutal-box p-5 bg-[#FFE500] flex flex-col justify-between">
              <div>
                <div className="font-mono text-xs font-bold uppercase mb-1">
                  ZERO-MANUAL PUBLISH
                </div>
                <div className="font-display font-bold text-xl">
                  Siap Rilis v{detail.project.currentVersionName}?
                </div>
                <p className="text-xs font-semibold mt-1">
                  Gunakan Wizard 6 tahap agar tidak ada langkah signing atau track yang terlewat.
                </p>
              </div>
              <Link
                href={`/projects/${id}/publish`}
                className="mt-3 brutal-btn bg-[#111111] text-[#FFE500] px-4 py-2 text-xs font-bold inline-flex items-center gap-2 self-start"
              >
                <Rocket className="w-4 h-4" />
                Buka Publish Step-by-Step
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Main 2-Column Settings Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: App Identity + GitLab CI Connection */}
        <form
          onSubmit={handleSaveSettings}
          className="xl:col-span-7 brutal-box bg-[#FFFFFF] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b-[2.5px] border-[#111111] pb-3">
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <GitBranch className="w-5 h-5 stroke-[2.5]" />
              Konfigurasi Aplikasi &amp; GitLab CI/CD
            </h2>
            <button
              type="submit"
              disabled={saving}
              className="brutal-btn bg-[#FFE500] px-4 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </button>
          </div>

          <div>
            <label className="block font-mono text-xs font-bold uppercase mb-1.5">
              Target Store Publish
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  key: "both",
                  label: "Play Store & App Store",
                  platforms: ["android", "ios"] as ("android" | "ios")[],
                  activeBg: "bg-[#FFE500]",
                },
                {
                  key: "android",
                  label: "Play Store Saja",
                  platforms: ["android"] as ("android" | "ios")[],
                  activeBg: "bg-[#42E695]",
                },
                {
                  key: "ios",
                  label: "App Store Saja",
                  platforms: ["ios"] as ("android" | "ios")[],
                  activeBg: "bg-[#4CC9F0]",
                },
              ].map((opt) => {
                const isSelected =
                  form.targetPlatforms.length === opt.platforms.length &&
                  opt.platforms.every((p) => form.targetPlatforms.includes(p));
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() =>
                      setForm({ ...form, targetPlatforms: opt.platforms })
                    }
                    className={`px-3 py-2 border-[2px] border-[#111111] font-display font-bold text-xs text-left transition-all ${
                      isSelected
                        ? `${opt.activeBg} shadow-[3px_3px_0px_#111111]`
                        : "bg-[#FFFFFF] hover:bg-[#F1EADC]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Nama Aplikasi
              </label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="brutal-input w-full px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Flutter SDK Default
              </label>
              <input
                value={form.flutterVersion}
                onChange={(e) =>
                  setForm({ ...form, flutterVersion: e.target.value })
                }
                className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
              />
            </div>
            {form.targetPlatforms.includes("android") && (
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Android Application ID
                </label>
                <input
                  value={form.androidPackageName}
                  onChange={(e) =>
                    setForm({ ...form, androidPackageName: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            )}
            {form.targetPlatforms.includes("ios") && (
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  iOS Bundle Identifier
                </label>
                <input
                  value={form.iosBundleId}
                  onChange={(e) =>
                    setForm({ ...form, iosBundleId: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            )}
            {form.targetPlatforms.includes("ios") && (
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Apple Developer Team ID
                </label>
                <input
                  value={form.appleTeamId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      appleTeamId: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="9K8M2P4Q7R"
                  className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            )}
            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                Default Branch
              </label>
              <input
                value={form.gitlabDefaultBranch}
                onChange={(e) =>
                  setForm({ ...form, gitlabDefaultBranch: e.target.value })
                }
                className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
              />
            </div>
          </div>

          <div className="border-t-[2.5px] border-[#111111] pt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display font-bold text-base">
                Integrasi Git Provider (GitHub Actions / GitLab CI)
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/integrations"
                  className="brutal-btn bg-[#D8B4FE] px-3 py-1.5 text-xs font-bold"
                >
                  Git Plugins (OAuth)
                </Link>
                <button
                  type="button"
                  onClick={() => void handleTestGitLab()}
                  disabled={testingGitlab}
                  className="brutal-btn bg-[#4CC9F0] px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  {testingGitlab
                    ? "Menguji..."
                    : `Test Koneksi ${form.gitProvider === "github" ? "GitHub" : "GitLab"}`}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid grid-cols-2 gap-2">
                {(["github", "gitlab"] as const).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => {
                      const conn =
                        gitConnections.find((c) => c.provider === prov) || null;
                      setForm({
                        ...form,
                        gitProvider: prov,
                        gitConnectionId: conn?.id ?? null,
                        gitlabHost:
                          conn?.host ||
                          (prov === "github"
                            ? "https://github.com"
                            : "https://gitlab.com"),
                      });
                    }}
                    className={`px-3 py-2 border-[2px] border-[#111111] font-display font-bold text-xs ${
                      form.gitProvider === prov
                        ? prov === "github"
                          ? "bg-[#111111] text-[#FFFFFF] shadow-[3px_3px_0px_#FFE500]"
                          : "bg-[#FF9F1C] text-[#111111] shadow-[3px_3px_0px_#111111]"
                        : "bg-[#FFFFFF] hover:bg-[#F1EADC]"
                    }`}
                  >
                    {prov === "github" ? "GitHub Actions" : "GitLab CI/CD"}
                  </button>
                ))}
              </div>

              <div>
                <select
                  value={form.gitConnectionId || ""}
                  onChange={(e) => {
                    const cid = e.target.value || null;
                    const conn = gitConnections.find((c) => c.id === cid);
                    setForm({
                      ...form,
                      gitConnectionId: cid,
                      ...(conn ? { gitlabHost: conn.host } : {}),
                    });
                  }}
                  className="brutal-input w-full px-3 py-2 text-xs font-mono font-bold"
                >
                  <option value="">
                    — Pakai token manual / belum pilih plugin —
                  </option>
                  {gitConnections
                    .filter((c) => c.provider === form.gitProvider)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        Plugin @{c.accountUsername} ({c.authMethod.toUpperCase()})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  {form.gitProvider === "github" ? "GitHub Host URL" : "GitLab Host URL"}
                </label>
                <input
                  value={form.gitlabHost}
                  onChange={(e) =>
                    setForm({ ...form, gitlabHost: e.target.value })
                  }
                  placeholder={
                    form.gitProvider === "github"
                      ? "https://github.com"
                      : "https://gitlab.com"
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  {form.gitProvider === "github"
                    ? "GitHub Repository (owner/repo)"
                    : "GitLab Project ID / Path"}
                </label>
                <input
                  value={form.gitlabProjectId}
                  onChange={(e) =>
                    setForm({ ...form, gitlabProjectId: e.target.value })
                  }
                  placeholder={
                    form.gitProvider === "github"
                      ? "username/repo-name"
                      : "org/flutter-mobile atau 12345678"
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-1">
                {form.gitProvider === "github"
                  ? "GitHub Personal Access Token (opsional jika sudah pilih Plugin OAuth di atas)"
                  : "GitLab Access Token (opsional jika sudah pilih Plugin OAuth di atas)"}
              </label>
              <input
                type="password"
                value={form.gitlabAccessToken}
                onChange={(e) =>
                  setForm({ ...form, gitlabAccessToken: e.target.value })
                }
                placeholder={
                  detail.project.hasGitlabToken
                    ? `Token tersimpan (${detail.project.gitlabTokenHint}) — isi untuk mengganti`
                    : "glpat-xxxxxxxxxxxxxxxxxxxx"
                }
                className="brutal-input w-full px-3 py-2 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  GitLab Runner Tag (Android Linux/Docker)
                </label>
                <input
                  value={form.gitlabRunnerTagAndroid}
                  onChange={(e) =>
                    setForm({ ...form, gitlabRunnerTagAndroid: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  GitLab Runner Tag (iOS macOS Xcode)
                </label>
                <input
                  value={form.gitlabRunnerTagIos}
                  onChange={(e) =>
                    setForm({ ...form, gitlabRunnerTagIos: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            </div>

            <div className="bg-[#FAF6EE] border-[2px] border-[#111111] p-3 font-mono text-xs space-y-1">
              <div className="font-bold uppercase text-[#4B4842]">
                GitLab Pipeline Webhook URL (Opsional untuk update status realtime)
              </div>
              <div className="font-bold break-all">
                POST /api/pipelines/webhook/gitlab (Header: X-Gitlab-Token)
              </div>
            </div>
          </div>
        </form>

        {/* Right: Encrypted Environment Variables & dart-define */}
        <div className="xl:col-span-5 space-y-6">
          <div className="brutal-box bg-[#FFFFFF] p-6 space-y-4">
            <div className="border-b-[2.5px] border-[#111111] pb-3">
              <h2 className="font-display text-xl font-bold flex items-center gap-2">
                <Lock className="w-5 h-5 stroke-[2.5]" />
                Environment &amp; <code className="font-mono text-base">--dart-define</code>
              </h2>
              <p className="text-xs text-[#4B4842] mt-1">
                Terenkripsi AES-256-GCM dan otomatis disinkronkan ke GitLab CI Variables saat publish.
              </p>
            </div>

            <div className="space-y-2">
              {detail.envVariables.length === 0 ? (
                <div className="text-xs font-semibold text-[#4B4842] p-3 border-[2px] border-dashed border-[#111111]">
                  Belum ada environment variable.
                </div>
              ) : (
                detail.envVariables.map((ev) => (
                  <div
                    key={ev.id}
                    className="border-[2px] border-[#111111] bg-[#FAF6EE] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold">
                          {ev.key}
                        </span>
                        {ev.isDartDefine && (
                          <span className="border-[1.5px] border-[#111111] bg-[#4CC9F0] px-1.5 py-0.2 font-mono text-[10px] font-bold">
                            DART-DEFINE
                          </span>
                        )}
                        <span className="border-[1.5px] border-[#111111] bg-[#FFFFFF] px-1.5 py-0.2 font-mono text-[10px] font-bold uppercase">
                          {ev.scope}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-[#4B4842] truncate mt-0.5">
                        {ev.valuePreview}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEnvVar(ev.id)}
                      className="brutal-btn bg-[#FFFFFF] hover:bg-[#FF5C5C] hover:text-white p-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleAddEnvVar}
              className="border-t-[2px] border-[#111111] pt-4 space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={envForm.key}
                  onChange={(e) =>
                    setEnvForm({
                      ...envForm,
                      key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""),
                    })
                  }
                  placeholder="KEY_NAME"
                  className="brutal-input px-3 py-2 text-xs font-mono font-bold"
                />
                <select
                  value={envForm.scope}
                  onChange={(e) =>
                    setEnvForm({ ...envForm, scope: e.target.value })
                  }
                  className="brutal-input px-3 py-2 text-xs font-mono font-bold"
                >
                  <option value="all">Scope: All</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="dev">Dev</option>
                </select>
              </div>
              <input
                required
                type={envForm.isSecret ? "password" : "text"}
                value={envForm.value}
                onChange={(e) =>
                  setEnvForm({ ...envForm, value: e.target.value })
                }
                placeholder="Value rahasia atau API URL..."
                className="brutal-input w-full px-3 py-2 text-xs font-mono"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-4 text-xs font-bold">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={envForm.isSecret}
                      onChange={(e) =>
                        setEnvForm({ ...envForm, isSecret: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Mask Secret
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={envForm.isDartDefine}
                      onChange={(e) =>
                        setEnvForm({
                          ...envForm,
                          isDartDefine: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Inject --dart-define
                  </label>
                </div>
                <button
                  type="submit"
                  className="brutal-btn bg-[#42E695] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  Simpan Var
                </button>
              </div>
            </form>
          </div>

          {/* Quick Signing Vault Card */}
          <div className="brutal-box bg-[#FAF6EE] p-5 flex items-center justify-between gap-3">
            <div>
              <div className="font-mono text-xs font-bold uppercase text-[#4B4842]">
                ENKRIPSI AES-256-GCM
              </div>
              <div className="font-display font-bold text-lg">
                {detail.credentials.length} Kredensial Tersimpan
              </div>
            </div>
            <Link
              href={`/projects/${id}/signing`}
              className="brutal-btn bg-[#FFE500] px-4 py-2 text-xs font-bold flex items-center gap-1.5"
            >
              <KeyRound className="w-4 h-4" />
              Buka Vault
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
