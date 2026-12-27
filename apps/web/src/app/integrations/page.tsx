"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderGit2,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  Plug,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type {
  GitConnectionItem,
  GitProviderKind,
  GitRepoItem,
  OAuthAppMeta,
} from "@/lib/types";

function GitPluginsContent() {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [connections, setConnections] = useState<GitConnectionItem[]>([]);
  const [oauthApps, setOauthApps] = useState<{
    github: OAuthAppMeta;
    gitlab: OAuthAppMeta;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Setup OAuth App drawer state
  const [setupProvider, setSetupProvider] = useState<GitProviderKind | null>(null);
  const [oauthForm, setOauthForm] = useState({
    host: "",
    clientId: "",
    clientSecret: "",
  });
  const [savingOAuth, setSavingOAuth] = useState(false);

  // Quick PAT Connect fallback state
  const [patProvider, setPatProvider] = useState<GitProviderKind | null>(null);
  const [patForm, setPatForm] = useState({ host: "", accessToken: "" });
  const [connectingPat, setConnectingPat] = useState(false);

  // Repo explorer for a connected account
  const [activeRepoConn, setActiveRepoConn] = useState<GitConnectionItem | null>(
    null
  );
  const [repos, setRepos] = useState<GitRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listIntegrations();
      setConnections(data.connections);
      setOauthApps(data.oauthApps);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat daftar Git Plugins.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntegrations();
  }, [loadIntegrations]);

  useEffect(() => {
    const connected = searchParams.get("connected");
    const user = searchParams.get("user");
    const oauthErr = searchParams.get("oauthError");
    const setupParam = searchParams.get("setup");

    if (connected) {
      setFeedback({
        type: "success",
        text: t(
          `Berhasil terhubung ke ${connected === "github" ? "GitHub" : "GitLab"} melalui OAuth sebagai @${user || "user"}!`,
          `Successfully connected to ${connected === "github" ? "GitHub" : "GitLab"} via OAuth as @${user || "user"}!`
        ),
      });
    } else if (oauthErr) {
      setFeedback({ type: "error", text: oauthErr });
    }
    if (setupParam === "github" || setupParam === "gitlab") {
      setSetupProvider(setupParam);
      setOauthForm({
        host:
          setupParam === "github"
            ? "https://github.com"
            : "https://gitlab.com",
        clientId: "",
        clientSecret: "",
      });
    }
  }, [searchParams, t]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const openOAuthSetup = (provider: GitProviderKind) => {
    const meta = oauthApps?.[provider];
    setSetupProvider(setupProvider === provider ? null : provider);
    setPatProvider(null);
    setOauthForm({
      host:
        meta?.host ||
        (provider === "github" ? "https://github.com" : "https://gitlab.com"),
      clientId: "",
      clientSecret: "",
    });
  };

  const openPatConnect = (provider: GitProviderKind) => {
    const meta = oauthApps?.[provider];
    setPatProvider(patProvider === provider ? null : provider);
    setSetupProvider(null);
    setPatForm({
      host:
        meta?.host ||
        (provider === "github" ? "https://github.com" : "https://gitlab.com"),
      accessToken: "",
    });
  };

  const handleSaveOAuthConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupProvider) return;
    setSavingOAuth(true);
    setFeedback(null);
    try {
      await api.saveOAuthAppConfig(setupProvider, {
        host: oauthForm.host.trim() || undefined,
        clientId: oauthForm.clientId.trim(),
        clientSecret: oauthForm.clientSecret.trim(),
      });
      setFeedback({
        type: "success",
        text: t(
          `Konfigurasi OAuth ${setupProvider === "github" ? "GitHub" : "GitLab"} tersimpan terenkripsi! Sekarang Anda bisa klik tombol 'Connect via OAuth'.`,
          `${setupProvider === "github" ? "GitHub" : "GitLab"} OAuth App saved (encrypted)! You can now click 'Connect via OAuth'.`
        ),
      });
      setSetupProvider(null);
      await loadIntegrations();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan konfigurasi OAuth App.",
      });
    } finally {
      setSavingOAuth(false);
    }
  };

  const handleConnectPat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patProvider) return;
    setConnectingPat(true);
    setFeedback(null);
    try {
      const res = await api.connectGitToken(patProvider, {
        host: patForm.host.trim() || undefined,
        accessToken: patForm.accessToken.trim(),
      });
      setFeedback({
        type: "success",
        text: t(
          `Akun ${patProvider === "github" ? "GitHub" : "GitLab"} (@${res.connection.accountUsername}) berhasil terhubung dan disimpan sebagai plugin!`,
          `${patProvider === "github" ? "GitHub" : "GitLab"} account (@${res.connection.accountUsername}) connected and saved as a plugin!`
        ),
      });
      setPatProvider(null);
      setPatForm({ host: "", accessToken: "" });
      await loadIntegrations();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menghubungkan akun Git.",
      });
    } finally {
      setConnectingPat(false);
    }
  };

  const handleDisconnect = async (conn: GitConnectionItem) => {
    if (
      !window.confirm(
        t(
          `Putuskan koneksi ${conn.provider.toUpperCase()} (@${conn.accountUsername})?`,
          `Disconnect ${conn.provider.toUpperCase()} (@${conn.accountUsername})?`
        )
      )
    ) {
      return;
    }
    await api.deleteConnection(conn.id);
    if (activeRepoConn?.id === conn.id) {
      setActiveRepoConn(null);
      setRepos([]);
    }
    await loadIntegrations();
  };

  const handleBrowseRepos = async (conn: GitConnectionItem) => {
    setActiveRepoConn(conn);
    setLoadingRepos(true);
    setRepoSearch("");
    try {
      const res = await api.listConnectionRepos(conn.id);
      setRepos(res.repos);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat repositori dari akun tersebut.",
      });
    } finally {
      setLoadingRepos(false);
    }
  };

  const renderProviderCard = (provider: GitProviderKind) => {
    const isGithub = provider === "github";
    const meta = oauthApps?.[provider];
    const providerConns = connections.filter((c) => c.provider === provider);
    const title = isGithub ? "GitHub Plugin" : "GitLab Plugin";
    const subtitle = isGithub
      ? t(
          "OAuth 1-Klik + GitHub Actions (.github/workflows/shipbrick-release.yml)",
          "1-Click OAuth + GitHub Actions (.github/workflows/shipbrick-release.yml)"
        )
      : t(
          "OAuth 1-Klik + GitLab CI/CD (.gitlab-ci.yml) — Cloud & Self-Hosted",
          "1-Click OAuth + GitLab CI/CD (.gitlab-ci.yml) — Cloud & Self-Hosted"
        );
    const accentBg = isGithub ? "bg-[#111111] text-[#FFFFFF]" : "bg-[#FF9F1C] text-[#111111]";

    return (
      <div key={provider} className="brutal-box bg-[#FFFFFF] overflow-hidden flex flex-col">
        {/* Card Header */}
        <div
          className={`px-5 py-4 border-b-[3px] border-[#111111] flex items-center justify-between gap-3 ${accentBg}`}
        >
          <div>
            <div className="font-display text-xl font-bold flex items-center gap-2">
              <Plug className="w-5 h-5 stroke-[2.5]" />
              {title}
            </div>
            <p
              className={`text-xs font-semibold mt-0.5 ${
                isGithub ? "text-[#E4E4E7]" : "text-[#111111]/80"
              }`}
            >
              {subtitle}
            </p>
          </div>
          <span
            className={`border-[2px] border-[#111111] px-2.5 py-1 font-mono text-[10px] font-bold shrink-0 ${
              providerConns.length > 0
                ? "bg-[#42E695] text-[#111111]"
                : meta?.configured
                  ? "bg-[#FFE500] text-[#111111]"
                  : "bg-[#FFFFFF] text-[#111111]"
            }`}
          >
            {providerConns.length > 0
              ? `${providerConns.length} ${t("TERHUBUNG", "CONNECTED")}`
              : meta?.configured
                ? "OAUTH READY"
                : t("BELUM SETUP", "SETUP NEEDED")}
          </span>
        </div>

        {/* Card Body */}
        <div className="p-5 space-y-4 flex-1">
          {/* Primary 1-Click OAuth Auth Button */}
          <div className="flex flex-wrap items-center gap-2.5">
            {meta?.configured ? (
              <a
                href={`/api/integrations/${provider}/oauth/start?returnTo=/integrations`}
                className="brutal-btn bg-[#FFE500] text-[#111111] px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                {isGithub
                  ? t("Hubungkan dengan GitHub (OAuth)", "Connect with GitHub (OAuth)")
                  : t("Hubungkan dengan GitLab (OAuth)", "Connect with GitLab (OAuth)")}
              </a>
            ) : (
              <button
                type="button"
                onClick={() => openOAuthSetup(provider)}
                className="brutal-btn bg-[#FFE500] text-[#111111] px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2"
              >
                <Settings className="w-4 h-4 stroke-[2.5]" />
                {t("Aktifkan Tombol OAuth", "Enable OAuth Button")}
              </button>
            )}

            <button
              type="button"
              onClick={() => openOAuthSetup(provider)}
              className="brutal-btn bg-[#FFFFFF] px-3 py-2.5 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5" />
              {t("Konfigurasi OAuth App", "Configure OAuth App")}
            </button>

            <button
              type="button"
              onClick={() => openPatConnect(provider)}
              className="brutal-btn bg-[#FAF6EE] px-3 py-2.5 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {t("Quick Connect Token", "Quick Connect Token")}
            </button>
          </div>

          {/* OAuth App Setup Drawer */}
          {setupProvider === provider && meta && (
            <form
              onSubmit={handleSaveOAuthConfig}
              className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-xs font-bold uppercase">
                  {t(
                    `Setup OAuth App ${isGithub ? "GitHub" : "GitLab"} (Sekali Saja)`,
                    `${isGithub ? "GitHub" : "GitLab"} OAuth App Setup (One-Time)`
                  )}
                </div>
                <a
                  href={meta.createAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] font-bold underline inline-flex items-center gap-1"
                >
                  {t("Buat OAuth App Baru", "Create New OAuth App")}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-2.5 space-y-1">
                <div className="font-mono text-[10px] font-bold uppercase text-[#4B4842]">
                  {t("Callback / Redirect URL (Salin ke OAuth App)", "Callback / Redirect URL (Copy to OAuth App)")}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs font-bold break-all">
                    {meta.callbackUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy(meta.callbackUrl, provider)}
                    className="brutal-btn bg-[#FFE500] px-2 py-1 text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                    {copiedKey === provider ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-2.5 space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase text-[#4B4842]">
                  {t(
                    "Scopes / Permission yang Dibutuhkan (OAuth)",
                    "Required Scopes / Permissions (OAuth)"
                  )}
                </div>
                {isGithub ? (
                  <div className="space-y-1 text-[11px]">
                    <div className="flex flex-wrap gap-1.5 font-mono font-bold">
                      <span className="bg-[#FFE500] border border-[#111111] px-1.5 py-0.5">repo</span>
                      <span className="bg-[#42E695] border border-[#111111] px-1.5 py-0.5">workflow</span>
                      <span className="bg-[#4CC9F0] border border-[#111111] px-1.5 py-0.5">read:user</span>
                    </div>
                    <p className="text-[10px] text-[#4B4842] font-medium">
                      {t(
                        "Di GitHub OAuth App, cukup isi Homepage URL & Callback URL — 3 scope di atas diminta otomatis saat tombol Auth diklik.",
                        "In a GitHub OAuth App, just fill Homepage URL & Callback URL — these 3 scopes are requested automatically on login."
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1 text-[11px]">
                    <div className="flex flex-wrap gap-1.5 font-mono font-bold">
                      <span className="bg-[#FFE500] border border-[#111111] px-1.5 py-0.5">api</span>
                      <span className="bg-[#42E695] border border-[#111111] px-1.5 py-0.5">read_user</span>
                      <span className="bg-[#4CC9F0] border border-[#111111] px-1.5 py-0.5">write_repository</span>
                    </div>
                    <p className="text-[10px] text-[#4B4842] font-medium">
                      {t(
                        "Centang ketiga scope di atas saat membuat Application di GitLab User Settings → Applications.",
                        "Check all three scopes above when creating the Application in GitLab User Settings → Applications."
                      )}
                    </p>
                  </div>
                )}
              </div>

              {!isGithub && (
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                    GitLab Host URL
                  </label>
                  <input
                    required
                    value={oauthForm.host}
                    onChange={(e) =>
                      setOauthForm({ ...oauthForm, host: e.target.value })
                    }
                    placeholder="https://gitlab.com"
                    className="brutal-input w-full px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                    Client ID / Application ID *
                  </label>
                  <input
                    required
                    value={oauthForm.clientId}
                    onChange={(e) =>
                      setOauthForm({ ...oauthForm, clientId: e.target.value })
                    }
                    placeholder={isGithub ? "Ov23li..." : "app-id..."}
                    className="brutal-input w-full px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] font-bold uppercase mb-1">
                    Client Secret *
                  </label>
                  <input
                    required
                    type="password"
                    value={oauthForm.clientSecret}
                    onChange={(e) =>
                      setOauthForm({ ...oauthForm, clientSecret: e.target.value })
                    }
                    placeholder="••••••••••••••••"
                    className="brutal-input w-full px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSetupProvider(null)}
                  className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold"
                >
                  {t("Batal", "Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingOAuth}
                  className="brutal-btn bg-[#42E695] px-4 py-1.5 text-xs font-bold"
                >
                  {savingOAuth
                    ? t("Menyimpan...", "Saving...")
                    : t("Simpan OAuth App (Terenkripsi)", "Save OAuth App (Encrypted)")}
                </button>
              </div>
            </form>
          )}

          {/* Quick Connect PAT Fallback Drawer */}
          {patProvider === provider && (
            <form
              onSubmit={handleConnectPat}
              className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-3"
            >
              <div className="font-mono text-xs font-bold uppercase">
                {t(
                  `Quick Connect ${isGithub ? "GitHub" : "GitLab"} via Personal Access Token`,
                  `Quick Connect ${isGithub ? "GitHub" : "GitLab"} via Personal Access Token`
                )}
              </div>
              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-2.5 space-y-1.5 text-[11px]">
                <div className="font-mono text-[10px] font-bold uppercase text-[#4B4842]">
                  {isGithub
                    ? t(
                        "Permission Wajib untuk Token GitHub",
                        "Required Permissions for GitHub Token"
                      )
                    : t(
                        "Permission Wajib untuk Token GitLab",
                        "Required Permissions for GitLab Token"
                      )}
                </div>
                {isGithub ? (
                  <ul className="space-y-1 text-[#111111] font-medium list-disc pl-4">
                    <li>
                      <strong>Classic Token (<code>ghp_...</code>):</strong>{" "}
                      centang <code className="font-mono font-bold bg-[#FFE500] px-1">repo</code>,{" "}
                      <code className="font-mono font-bold bg-[#42E695] px-1">workflow</code>,{" "}
                      <code className="font-mono font-bold bg-[#4CC9F0] px-1">read:user</code>
                    </li>
                    <li>
                      <strong>Fine-Grained Token (<code>github_pat_...</code>):</strong>{" "}
                      <code className="font-mono font-bold">Contents: Read &amp; Write</code>,{" "}
                      <code className="font-mono font-bold">Workflows: Read &amp; Write</code>,{" "}
                      <code className="font-mono font-bold">Actions: Read &amp; Write</code>,{" "}
                      <code className="font-mono font-bold">Metadata: Read-only</code>
                    </li>
                  </ul>
                ) : (
                  <ul className="space-y-1 text-[#111111] font-medium list-disc pl-4">
                    <li>
                      <strong>Personal / Project Access Token (<code>glpat-...</code>):</strong>{" "}
                      centang <code className="font-mono font-bold bg-[#FFE500] px-1">api</code>,{" "}
                      <code className="font-mono font-bold bg-[#42E695] px-1">read_user</code>,{" "}
                      <code className="font-mono font-bold bg-[#4CC9F0] px-1">write_repository</code>
                    </li>
                  </ul>
                )}
              </div>
              {!isGithub && (
                <input
                  required
                  value={patForm.host}
                  onChange={(e) =>
                    setPatForm({ ...patForm, host: e.target.value })
                  }
                  placeholder="https://gitlab.com"
                  className="brutal-input w-full px-3 py-1.5 text-xs font-mono"
                />
              )}
              <input
                required
                type="password"
                value={patForm.accessToken}
                onChange={(e) =>
                  setPatForm({ ...patForm, accessToken: e.target.value })
                }
                placeholder={isGithub ? "ghp_xxxxxxxxxxxxxxxxxxxx" : "glpat-xxxxxxxxxxxxxxxxxxxx"}
                className="brutal-input w-full px-3 py-1.5 text-xs font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPatProvider(null)}
                  className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold"
                >
                  {t("Batal", "Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={connectingPat}
                  className="brutal-btn bg-[#4CC9F0] px-4 py-1.5 text-xs font-bold"
                >
                  {connectingPat
                    ? t("Memverifikasi...", "Verifying...")
                    : t("Verifikasi & Hubungkan", "Verify & Connect")}
                </button>
              </div>
            </form>
          )}

          {/* Connected Accounts List */}
          <div className="space-y-2.5 pt-1">
            <div className="font-mono text-[11px] font-bold uppercase text-[#4B4842]">
              {t("Akun Terhubung", "Connected Accounts")}
            </div>

            {providerConns.length === 0 ? (
              <div className="border-[2px] border-dashed border-[#111111] p-4 text-xs font-semibold text-[#4B4842]">
                {t(
                  `Belum ada akun ${isGithub ? "GitHub" : "GitLab"} terhubung. Klik tombol di atas untuk autentikasi.`,
                  `No ${isGithub ? "GitHub" : "GitLab"} account connected yet. Click the button above to authenticate.`
                )}
              </div>
            ) : (
              providerConns.map((conn) => (
                <div
                  key={conn.id}
                  className="border-[2px] border-[#111111] bg-[#FAF6EE] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {conn.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={conn.avatarUrl}
                        alt={conn.accountUsername}
                        className="w-9 h-9 border-[2px] border-[#111111] object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 bg-[#FFE500] border-[2px] border-[#111111] flex items-center justify-center font-mono font-bold text-xs shrink-0">
                        {conn.accountUsername.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm truncate flex items-center gap-1.5">
                        <span>@{conn.accountUsername}</span>
                        <span className="border-[1.5px] border-[#111111] bg-[#42E695] px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase">
                          {conn.authMethod}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#4B4842] truncate">
                        {conn.host} · {conn.tokenHint}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleBrowseRepos(conn)}
                      className="brutal-btn bg-[#4CC9F0] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <FolderGit2 className="w-3.5 h-3.5" />
                      {t("Lihat Repo", "Browse Repos")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect(conn)}
                      className="brutal-btn bg-[#FFFFFF] hover:bg-[#FF5C5C] hover:text-[#FFFFFF] p-1.5"
                      title={t("Putuskan koneksi", "Disconnect")}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  const filteredRepos = repos.filter(
    (r) =>
      !repoSearch.trim() ||
      r.fullName.toLowerCase().includes(repoSearch.toLowerCase())
  );

  return (
    <AppShell>
      {/* Hero */}
      <section className="brutal-box-lg bg-[#D8B4FE] p-6 sm:p-8 mb-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl space-y-2">
            <div className="inline-block bg-[#111111] text-[#D8B4FE] font-mono text-xs font-bold uppercase tracking-wider px-3 py-1">
              GIT PROVIDER PLUGINS · GITHUB &amp; GITLAB OAUTH
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111111]">
              {t(
                "Hubungkan GitHub & GitLab via Tombol Auth",
                "Connect GitHub & GitLab via One-Click Auth"
              )}
            </h1>
            <p className="text-sm font-semibold text-[#111111]/85 leading-relaxed">
              {t(
                "Autentikasi sekali lewat OAuth (atau simpan token terenkripsi AES-256-GCM), lalu pilih repositori GitHub Actions atau GitLab CI/CD langsung dari dropdown tanpa mengetik token manual di setiap project.",
                "Authenticate once via OAuth (or save an AES-256-GCM encrypted token), then pick GitHub Actions or GitLab CI/CD repositories straight from a dropdown without manually pasting tokens on every project."
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadIntegrations()}
            className="brutal-btn bg-[#FFFFFF] px-4 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 self-start lg:self-auto"
          >
            <RefreshCw className="w-4 h-4" />
            {t("Refresh Plugin", "Refresh Plugins")}
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`brutal-box p-4 mb-6 font-bold text-sm flex items-center justify-between gap-3 ${
            feedback.type === "success"
              ? "bg-[#42E695] text-[#111111]"
              : "bg-[#FF5C5C] text-[#FFFFFF]"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="brutal-btn bg-[#FFFFFF] text-[#111111] px-2.5 py-1 text-xs"
          >
            {t("Tutup", "Close")}
          </button>
        </div>
      )}

      {loading ? (
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-2 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t("Memuat Git Plugins...", "Loading Git Plugins...")}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          {renderProviderCard("github")}
          {renderProviderCard("gitlab")}
        </div>
      )}

      {/* Repository Explorer for Selected Connected Account */}
      {activeRepoConn && (
        <section className="brutal-box bg-[#FFFFFF] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-[2.5px] border-[#111111] pb-3">
            <div>
              <h2 className="font-display text-xl font-bold flex items-center gap-2">
                <FolderGit2 className="w-5 h-5 stroke-[2.5]" />
                {t("Repositori dari", "Repositories from")}{" "}
                {activeRepoConn.provider.toUpperCase()} (@
                {activeRepoConn.accountUsername})
              </h2>
              <p className="text-xs text-[#4B4842] font-medium">
                {t(
                  "Semua repositori ini otomatis tersedia di dropdown saat membuat atau mengedit project di Control Center.",
                  "All of these repositories are automatically available in the dropdown when creating or editing projects in Control Center."
                )}
              </p>
            </div>
            <input
              value={repoSearch}
              onChange={(e) => setRepoSearch(e.target.value)}
              placeholder={t("Cari repository...", "Search repositories...")}
              className="brutal-input px-3 py-1.5 text-xs font-mono sm:w-64"
            />
          </div>

          {loadingRepos ? (
            <div className="py-8 flex items-center justify-center gap-2 font-mono text-xs font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("Mengambil daftar repositori...", "Fetching repositories...")}
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="py-6 text-center text-xs font-bold text-[#4B4842]">
              {t("Tidak ada repositori yang cocok.", "No matching repositories found.")}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
              {filteredRepos.map((repo) => (
                <div
                  key={repo.id}
                  className="border-[2px] border-[#111111] bg-[#FAF6EE] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                      {repo.isPrivate && <Lock className="w-3 h-3 shrink-0" />}
                      <span className="truncate">{repo.fullName}</span>
                    </div>
                    <div className="font-mono text-[10px] text-[#4B4842] flex items-center gap-2 mt-1">
                      <span className="inline-flex items-center gap-0.5">
                        <GitBranch className="w-3 h-3" />
                        {repo.defaultBranch}
                      </span>
                      <span>·</span>
                      <span>{repo.isPrivate ? "Private" : "Public"}</span>
                    </div>
                  </div>
                  <a
                    href={repo.webUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="brutal-btn bg-[#FFFFFF] p-1.5 shrink-0"
                    title="Open repository"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}

export default function GitPluginsPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-2 font-mono text-sm font-bold">
            <Loader2 className="w-5 h-5 animate-spin" />
            Loading Git Plugins...
          </div>
        </AppShell>
      }
    >
      <GitPluginsContent />
    </Suspense>
  );
}
