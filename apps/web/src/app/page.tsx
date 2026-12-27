"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCode2,
  FolderOpen,
  GitBranch,
  KeyRound,
  Layers,
  Plug,
  Plus,
  Rocket,
  Sliders,
  Smartphone,
  Sparkles,
  Terminal,
  X,
  AlertTriangle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  inspectDirectoryHandle,
  inspectFileList,
  type FlutterProjectInspectionResult,
} from "@/lib/flutterProjectParser";
import type {
  GitConnectionItem,
  GitProviderKind,
  GitRepoItem,
  OAuthAppMeta,
  PipelineRun,
  ProjectSummary,
  ProjectType,
} from "@/lib/types";

const STACK_META: Record<
  ProjectType,
  {
    label: string;
    modalTitle: string;
    headerBg: string;
    badgeBg: string;
    sdkLabel: string;
    defaultSdk: string;
    defaultPlatforms: ("android" | "ios")[];
    namePlaceholder: string;
    descPlaceholder: string;
    folderHint: string;
    presets: Array<{ value: string; label: string }>;
  }
> = {
  flutter: {
    label: "Flutter",
    modalTitle: "Tambah Project Flutter Baru",
    headerBg: "bg-[#FFE500]",
    badgeBg: "bg-[#4CC9F0]",
    sdkLabel: "Versi Flutter SDK *",
    defaultSdk: "3.29.0",
    defaultPlatforms: ["android", "ios"],
    namePlaceholder: "Contoh: TokoNusantara App",
    descPlaceholder: "Aplikasi mobile Flutter untuk Android & iOS",
    folderHint: "pubspec.yaml",
    presets: [
      { value: "3.29.0", label: "3.29.0 (Recommended)" },
      { value: "3.27.4", label: "3.27.4" },
      { value: "3.24.5", label: "3.24.5" },
      { value: "3.22.3", label: "3.22.3" },
    ],
  },
  kotlin: {
    label: "Kotlin",
    modalTitle: "Tambah Project Kotlin Baru",
    headerBg: "bg-[#D8B4FE]",
    badgeBg: "bg-[#D8B4FE]",
    sdkLabel: "Versi Kotlin & JDK *",
    defaultSdk: "Kotlin 2.1.0 · JDK 17",
    defaultPlatforms: ["android"],
    namePlaceholder: "Contoh: KasirKu Android Kotlin",
    descPlaceholder: "Aplikasi Android native berbasis Kotlin / Jetpack Compose",
    folderHint: "app/build.gradle.kts",
    presets: [
      { value: "Kotlin 2.1.0 · JDK 17", label: "Kotlin 2.1.0 · JDK 17 (Recommended)" },
      { value: "Kotlin 2.0.21 · JDK 17", label: "Kotlin 2.0.21 · JDK 17" },
      { value: "Kotlin 2.1.0 · JDK 21", label: "Kotlin 2.1.0 · JDK 21" },
      { value: "Kotlin 1.9.25 · JDK 17", label: "Kotlin 1.9.25 · JDK 17" },
    ],
  },
  java: {
    label: "Java",
    modalTitle: "Tambah Project Java Baru",
    headerBg: "bg-[#FF9F1C]",
    badgeBg: "bg-[#FF9F1C]",
    sdkLabel: "Versi JDK & Gradle *",
    defaultSdk: "JDK 17 · Gradle 8.9",
    defaultPlatforms: ["android"],
    namePlaceholder: "Contoh: AbsensiKu Android Java",
    descPlaceholder: "Aplikasi Android native berbasis Java & Gradle",
    folderHint: "app/build.gradle",
    presets: [
      { value: "JDK 17 · Gradle 8.9", label: "JDK 17 · Gradle 8.9 (Recommended)" },
      { value: "JDK 21 · Gradle 8.11", label: "JDK 21 · Gradle 8.11" },
      { value: "JDK 17 · Gradle 8.7", label: "JDK 17 · Gradle 8.7" },
      { value: "JDK 11 · Gradle 8.4", label: "JDK 11 · Gradle 8.4 (Legacy)" },
    ],
  },
};

function createEmptyForm(projectType: ProjectType = "flutter") {
  const meta = STACK_META[projectType];
  return {
    name: "",
    description: "",
    projectType,
    flutterVersion: meta.defaultSdk,
    flutterChannel: "stable" as "stable" | "beta",
    targetPlatforms: [...meta.defaultPlatforms] as ("android" | "ios")[],
    androidPackageName: "",
    iosBundleId: "",
    appleTeamId: "",
    currentVersionName: "1.0.0",
    lastBuildNumber: 1,
    gitProvider: "gitlab" as GitProviderKind,
    gitConnectionId: null as string | null,
    gitlabHost: "https://gitlab.com",
    gitlabProjectId: "",
    gitlabDefaultBranch: "main",
    gitlabAccessToken: "",
  };
}

export default function HomePage() {
  const { t } = useI18n();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [recentPipelines, setRecentPipelines] = useState<PipelineRun[]>([]);
  const [stats, setStats] = useState({
    projects: 0,
    workflows: 0,
    credentials: 0,
    pipelineRuns: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [stackFilter, setStackFilter] = useState<"all" | ProjectType>("all");

  // Create Project Form State
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [scanningFolder, setScanningFolder] = useState(false);
  const [localPathInput, setLocalPathInput] = useState("");
  const [showPathScanner, setShowPathScanner] = useState(false);
  const [inspectionResult, setInspectionResult] =
    useState<FlutterProjectInspectionResult | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState(() => createEmptyForm("flutter"));

  // Connected GitHub & GitLab OAuth plugins for 1-click repo picking
  const [gitConnections, setGitConnections] = useState<GitConnectionItem[]>([]);
  const [oauthApps, setOauthApps] = useState<{
    github: OAuthAppMeta;
    gitlab: OAuthAppMeta;
  } | null>(null);
  const [pluginRepos, setPluginRepos] = useState<GitRepoItem[]>([]);
  const [loadingPluginRepos, setLoadingPluginRepos] = useState(false);

  const activeStackMeta = STACK_META[form.projectType];
  const hasAndroidTarget = form.targetPlatforms.includes("android");
  const hasIosTarget = form.targetPlatforms.includes("ios");

  const openCreateModalFor = (projectType: ProjectType) => {
    setForm(createEmptyForm(projectType));
    setFormError(null);
    setInspectionResult(null);
    setLocalPathInput("");
    setShowPathScanner(false);
    setCreateOpen(true);
  };

  const switchModalStack = (projectType: ProjectType) => {
    const meta = STACK_META[projectType];
    setForm((prev) => ({
      ...prev,
      projectType,
      flutterVersion: meta.defaultSdk,
      targetPlatforms: [...meta.defaultPlatforms],
    }));
  };

  const applyInspectionToForm = (result: FlutterProjectInspectionResult) => {
    setInspectionResult(result);
    setFormError(null);
    setForm((prev) => {
      const nextType = result.detectedProjectType || prev.projectType;
      let nextTargets = prev.targetPlatforms;
      if (nextType === "java") {
        nextTargets = ["android"];
      } else if (result.androidPackageName && !result.iosBundleId) {
        nextTargets = ["android"];
      } else if (result.iosBundleId && !result.androidPackageName) {
        nextTargets = ["ios"];
      } else if (result.androidPackageName && result.iosBundleId) {
        nextTargets = ["android", "ios"];
      }
      const nextGitProvider = result.detectedGitProvider || prev.gitProvider;
      const matchingConn = gitConnections.find(
        (c) => c.provider === nextGitProvider
      );
      return {
        ...prev,
        projectType: nextType,
        gitProvider: nextGitProvider,
        gitConnectionId: matchingConn?.id ?? prev.gitConnectionId,
        name: result.name || prev.name,
        description: result.description || prev.description,
        flutterVersion:
          result.flutterVersion ||
          (nextType !== prev.projectType
            ? STACK_META[nextType].defaultSdk
            : prev.flutterVersion),
        targetPlatforms: nextTargets,
        androidPackageName: result.androidPackageName || prev.androidPackageName,
        iosBundleId:
          result.iosBundleId ||
          (nextTargets.includes("ios")
            ? result.androidPackageName || prev.iosBundleId
            : prev.iosBundleId),
        appleTeamId: result.appleTeamId || prev.appleTeamId,
        currentVersionName: result.currentVersionName || prev.currentVersionName,
        lastBuildNumber: result.lastBuildNumber || prev.lastBuildNumber,
        gitlabHost: result.gitlabHost || prev.gitlabHost,
        gitlabProjectId: result.gitlabProjectId || prev.gitlabProjectId,
        gitlabDefaultBranch:
          result.gitlabDefaultBranch || prev.gitlabDefaultBranch,
      };
    });
  };

  const handlePickFlutterFolder = async () => {
    setFormError(null);
    if (typeof window !== "undefined" && typeof window.showDirectoryPicker === "function") {
      try {
        setScanningFolder(true);
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        const result = await inspectDirectoryHandle(dirHandle);
        applyInspectionToForm(result);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setFormError(
          err instanceof Error
            ? err.message
            : "Gagal membaca folder project Flutter."
        );
      } finally {
        setScanningFolder(false);
      }
      return;
    }

    // Fallback for browsers without File System Access API (Safari / Firefox)
    folderInputRef.current?.click();
  };

  const handleFallbackFolderChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setScanningFolder(true);
    setFormError(null);
    try {
      const result = await inspectFileList(files);
      applyInspectionToForm(result);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Gagal memindai file project Flutter."
      );
    } finally {
      setScanningFolder(false);
      e.target.value = "";
    }
  };

  const handleScanLocalPath = async () => {
    if (!localPathInput.trim()) return;
    setScanningFolder(true);
    setFormError(null);
    try {
      const { inspection } = await api.inspectLocalProject(localPathInput.trim());
      applyInspectionToForm(inspection);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Gagal membaca folder lokal tersebut."
      );
    } finally {
      setScanningFolder(false);
    }
  };

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, pipeRes, statsRes, integRes] = await Promise.all([
        api.listProjects(),
        api.listGlobalPipelines(),
        api.stats(),
        api.listIntegrations().catch(() => null),
      ]);
      setProjects(projRes.projects);
      setRecentPipelines(pipeRes.pipelines);
      setStats(statsRes);
      if (integRes) {
        setGitConnections(integRes.connections);
        setOauthApps(integRes.oauthApps);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memuat data Control Center."
      );
    } finally {
      setLoading(false);
    }
  };

  const loadReposForConnection = async (connectionId: string) => {
    setLoadingPluginRepos(true);
    try {
      const res = await api.listConnectionRepos(connectionId);
      setPluginRepos(res.repos);
    } catch {
      setPluginRepos([]);
    } finally {
      setLoadingPluginRepos(false);
    }
  };

  const handleSelectGitProvider = (provider: GitProviderKind) => {
    const conn = gitConnections.find((c) => c.provider === provider) || null;
    setPluginRepos([]);
    setForm((prev) => ({
      ...prev,
      gitProvider: provider,
      gitConnectionId: conn?.id ?? null,
      gitlabHost:
        conn?.host ||
        (provider === "github" ? "https://github.com" : "https://gitlab.com"),
    }));
    if (conn) {
      void loadReposForConnection(conn.id);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  // Lock background page scroll and allow Escape key to close modal
  useEffect(() => {
    if (!createOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [createOpen]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      await api.createProject({
        ...form,
        androidPackageName: hasAndroidTarget ? form.androidPackageName : "",
        iosBundleId: hasIosTarget ? form.iosBundleId : "",
        appleTeamId: hasIosTarget ? form.appleTeamId : "",
        lastBuildNumber: Number(form.lastBuildNumber) || 1,
      });
      setCreateOpen(false);
      setInspectionResult(null);
      setLocalPathInput("");
      setShowPathScanner(false);
      setForm(createEmptyForm("flutter"));
      await loadDashboard();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Gagal membuat project."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      {/* Hero Banner */}
      <section className="brutal-box-lg bg-[#FFE500] p-6 sm:p-8 mb-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <div className="inline-block bg-[#111111] text-[#FFE500] font-mono text-xs font-bold uppercase tracking-wider px-3 py-1">
              FLUTTER · KOTLIN · JAVA ZERO-MANUAL RELEASE ENGINE
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#111111] leading-[1.08]">
              {t(
                "Build, Sign & Publish Mobile App ke Play Store & App Store.",
                "Build, Sign & Publish Mobile Apps to Play Store & App Store."
              )}
            </h1>
            <p className="text-sm sm:text-base font-semibold text-[#111111]/85 leading-relaxed">
              {t(
                "Platform CI/CD self-hosted untuk ",
                "Self-hosted CI/CD platform for "
              )}
              <strong>Flutter, Kotlin, &amp; Java</strong>{" "}
              {t("dengan alur ", "with a ")}
              <strong>
                {t("Publish Step-by-Step 6 Tahap", "6-Step Guided Publish Flow")}
              </strong>
              {t(
                ", Vault enkripsi AES-256-GCM, serta generator otomatis ",
                ", AES-256-GCM encrypted Vault, and automatic "
              )}
              <code className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-1.5 py-0.5 text-xs font-bold">
                .gitlab-ci.yml
              </code>{" "}
              &amp;{" "}
              <code className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-1.5 py-0.5 text-xs font-bold">
                Fastlane
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              id="open-create-project-btn"
              onClick={() => openCreateModalFor("flutter")}
              className="brutal-btn bg-[#111111] text-[#FFFFFF] hover:bg-[#222222] px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              {t("Tambah Project Flutter", "Add Flutter Project")}
            </button>
            <button
              type="button"
              id="open-create-kotlin-btn"
              onClick={() => openCreateModalFor("kotlin")}
              className="brutal-btn bg-[#D8B4FE] text-[#111111] px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              {t("Tambah Project Kotlin", "Add Kotlin Project")}
            </button>
            <button
              type="button"
              id="open-create-java-btn"
              onClick={() => openCreateModalFor("java")}
              className="brutal-btn bg-[#FF9F1C] text-[#111111] px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              {t("Tambah Project Java", "Add Java Project")}
            </button>
            <Link
              href="/guide"
              className="brutal-btn bg-[#FFFFFF] text-[#111111] px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              {t("Panduan Runner", "Runner Guide")}
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </Link>
          </div>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          {
            label: t("MOBILE PROJECTS", "MOBILE PROJECTS"),
            value: stats.projects,
            bg: "bg-[#FFFFFF]",
            icon: Smartphone,
          },
          {
            label: "WORKFLOW CONFIGS",
            value: stats.workflows,
            bg: "bg-[#D8B4FE]",
            icon: Sliders,
          },
          {
            label: "SIGNING SECRETS",
            value: stats.credentials,
            bg: "bg-[#42E695]",
            icon: KeyRound,
          },
          {
            label: "PIPELINE RUNS",
            value: stats.pipelineRuns,
            bg: "bg-[#4CC9F0]",
            icon: Terminal,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`brutal-box ${kpi.bg} p-4 sm:p-5 flex items-start justify-between`}
            >
              <div>
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#111111]/80">
                  {kpi.label}
                </div>
                <div className="font-display text-3xl sm:text-4xl font-bold mt-1">
                  {loading ? "—" : kpi.value}
                </div>
              </div>
              <div className="w-10 h-10 bg-[#FFFFFF] border-[2px] border-[#111111] shadow-[2px_2px_0px_#111111] flex items-center justify-center">
                <Icon className="w-5 h-5 stroke-[2.5]" />
              </div>
            </div>
          );
        })}
      </section>

      {error && (
        <div className="brutal-box bg-[#FF5C5C] text-[#FFFFFF] p-4 mb-6 font-bold text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="brutal-btn bg-[#FFFFFF] text-[#111111] px-3 py-1 text-xs"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Projects Section */}
      <section className="mb-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-2xl font-bold">
              {t("Project Mobile Anda", "Your Mobile Projects")}
            </h2>
            <p className="text-sm text-[#4B4842] font-medium">
              {t(
                "Kelola project Flutter, Kotlin, & Java — atur Signing Vault, Workflow Flavor, atau langsung mulai Publish Step-by-Step.",
                "Manage Flutter, Kotlin, & Java projects — configure Signing Vault, Workflow Flavors, or start Step-by-Step Publish."
              )}
            </p>
          </div>

          {projects.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: t("Semua", "All"), bg: "bg-[#FFE500]" },
                  { key: "flutter", label: "Flutter", bg: "bg-[#4CC9F0]" },
                  { key: "kotlin", label: "Kotlin", bg: "bg-[#D8B4FE]" },
                  { key: "java", label: "Java", bg: "bg-[#FF9F1C]" },
                ] as const
              ).map((tab) => {
                const countVal =
                  tab.key === "all"
                    ? projects.length
                    : projects.filter(
                        (p) => (p.projectType || "flutter") === tab.key
                      ).length;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStackFilter(tab.key)}
                    className={`border-[2px] border-[#111111] px-2.5 py-1 font-mono text-xs font-bold transition-all ${
                      stackFilter === tab.key
                        ? `${tab.bg} shadow-[2px_2px_0px_#111111]`
                        : "bg-[#FFFFFF] hover:bg-[#F1EADC]"
                    }`}
                  >
                    {tab.label} ({countVal})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="brutal-box p-6 bg-[#FFFFFF] h-56 animate-pulse"
              />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="brutal-box p-10 bg-[#FFFFFF] text-center space-y-4">
            <h3 className="font-display text-xl font-bold">
              Belum ada project mobile
            </h3>
            <p className="text-sm text-[#4B4842] max-w-md mx-auto">
              Buat project pertama Anda (Flutter, Kotlin, atau Java) untuk menghubungkan repository GitLab, menyimpan Keystore / App Store Connect API Key, dan mempublish otomatis.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => openCreateModalFor("flutter")}
                className="brutal-btn bg-[#FFE500] px-4 py-2.5 text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Tambah Flutter
              </button>
              <button
                type="button"
                onClick={() => openCreateModalFor("kotlin")}
                className="brutal-btn bg-[#D8B4FE] px-4 py-2.5 text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Tambah Kotlin
              </button>
              <button
                type="button"
                onClick={() => openCreateModalFor("java")}
                className="brutal-btn bg-[#FF9F1C] px-4 py-2.5 text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                Tambah Java
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {projects
              .filter(
                (p) =>
                  stackFilter === "all" ||
                  (p.projectType || "flutter") === stackFilter
              )
              .map((proj) => {
                const pType = proj.projectType || "flutter";
                const stackStyle = STACK_META[pType];
                const badgeText =
                  pType === "kotlin"
                    ? proj.flutterVersion.toLowerCase().startsWith("kotlin")
                      ? proj.flutterVersion
                      : `Kotlin · ${proj.flutterVersion}`
                    : pType === "java"
                      ? `Java · ${proj.flutterVersion}`
                      : `Flutter ${proj.flutterVersion}`;
                return (
              <article
                key={proj.id}
                className="brutal-card-interactive bg-[#FFFFFF] p-5 sm:p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/projects/${proj.id}`}
                          className="font-display text-xl font-bold hover:underline"
                        >
                          {proj.name}
                        </Link>
                        <span
                          className={`brutal-badge ${stackStyle.badgeBg} px-2 py-0.5 font-mono text-[11px] font-bold`}
                        >
                          {badgeText}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#4B4842] mt-1 line-clamp-2">
                        {proj.description ||
                          `Aplikasi ${stackStyle.label} CI/CD otomatis.`}
                      </p>
                    </div>
                    <span className="brutal-badge bg-[#FFE500] px-2.5 py-1 font-mono text-xs font-bold shrink-0">
                      v{proj.currentVersionName}+{proj.lastBuildNumber}
                    </span>
                  </div>

                  {/* Identifiers */}
                  {(() => {
                    const targets = proj.targetPlatforms?.length
                      ? proj.targetPlatforms
                      : (["android", "ios"] as ("android" | "ios")[]);
                    const projHasAndroid = targets.includes("android");
                    const projHasIos = targets.includes("ios");
                    return (
                      <>
                        <div
                          className={`grid grid-cols-1 ${
                            projHasAndroid && projHasIos ? "sm:grid-cols-2" : ""
                          } gap-2.5 bg-[#FAF6EE] border-[2px] border-[#111111] p-3 font-mono text-xs`}
                        >
                          {projHasAndroid && (
                            <div>
                              <div className="text-[10px] font-bold uppercase text-[#4B4842]">
                                Android Package
                              </div>
                              <div className="font-bold truncate">
                                {proj.androidPackageName || "—"}
                              </div>
                            </div>
                          )}
                          {projHasIos && (
                            <div>
                              <div className="text-[10px] font-bold uppercase text-[#4B4842]">
                                iOS Bundle ID
                              </div>
                              <div className="font-bold truncate">
                                {proj.iosBundleId || "—"}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Readiness Matrix Stamps */}
                        <div className="flex flex-wrap items-center gap-2">
                          {projHasAndroid && (
                            <span
                              className={`border-[2px] border-[#111111] px-2.5 py-1 font-mono text-[11px] font-bold flex items-center gap-1.5 ${
                                proj.androidReady ? "bg-[#42E695]" : "bg-[#FF9F1C]"
                              }`}
                            >
                              {proj.androidReady ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              PLAY STORE:{" "}
                              {proj.androidReady
                                ? t("SIAP", "READY")
                                : t("BUTUH SIGNING", "NEEDS SIGNING")}
                            </span>
                          )}
                          {projHasIos && (
                            <span
                              className={`border-[2px] border-[#111111] px-2.5 py-1 font-mono text-[11px] font-bold flex items-center gap-1.5 ${
                                proj.iosReady ? "bg-[#4CC9F0]" : "bg-[#FF9F1C]"
                              }`}
                            >
                              {proj.iosReady ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5" />
                              )}
                              APP STORE:{" "}
                              {proj.iosReady
                                ? t("SIAP", "READY")
                                : t("BUTUH SIGNING", "NEEDS SIGNING")}
                            </span>
                          )}
                          {!(projHasAndroid && projHasIos) && (
                            <span className="border-[2px] border-[#111111] bg-[#D8B4FE] px-2.5 py-1 font-mono text-[11px] font-bold">
                              {projHasAndroid
                                ? t("PLAY STORE SAJA", "PLAY STORE ONLY")
                                : t("APP STORE SAJA", "APP STORE ONLY")}
                            </span>
                          )}
                          <span className="border-[2px] border-[#111111] bg-[#F1EADC] px-2.5 py-1 font-mono text-[11px] font-bold flex items-center gap-1">
                            <GitBranch className="w-3 h-3" />
                            {proj.workflowCount ?? 1} WORKFLOW
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Action Footer */}
                <div className="pt-4 border-t-[2px] border-[#111111] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/projects/${proj.id}`}
                      className="brutal-btn bg-[#FFFFFF] px-3 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Workspace
                    </Link>
                    <Link
                      href={`/projects/${proj.id}/signing`}
                      className="brutal-btn bg-[#FFFFFF] px-3 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Vault
                    </Link>
                    <Link
                      href={`/projects/${proj.id}/config`}
                      className="brutal-btn bg-[#FFFFFF] px-3 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <FileCode2 className="w-3.5 h-3.5" />
                      YAML
                    </Link>
                  </div>

                  <Link
                    href={`/projects/${proj.id}/publish`}
                    id={`publish-wizard-link-${proj.slug}`}
                    className="brutal-btn bg-[#FFE500] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5"
                  >
                    <Rocket className="w-4 h-4 stroke-[2.5]" />
                    Publish Step-by-Step
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </Link>
                </div>
              </article>
                );
              })}
          </div>
        )}
      </section>

      {/* Recent Pipelines Activity */}
      <section>
        <div className="mb-4">
          <h2 className="font-display text-2xl font-bold">
            {t("Aktivitas Pipeline Terbaru", "Recent Pipeline Activity")}
          </h2>
          <p className="text-sm text-[#4B4842] font-medium">
            {t(
              "Riwayat eksekusi build & upload otomatis ke Google Play Store dan Apple App Store.",
              "Recent automated build & store upload executions to Google Play Store and Apple App Store."
            )}
          </p>
        </div>

        <div className="brutal-box bg-[#FFFFFF] overflow-hidden">
          {recentPipelines.length === 0 ? (
            <div className="p-8 text-center text-sm font-semibold text-[#4B4842]">
              Belum ada pipeline yang dijalankan. Buka salah satu project dan jalankan Publish Step-by-Step!
            </div>
          ) : (
            <div className="divide-y-[2.5px] divide-[#111111]">
              {recentPipelines.map((run) => {
                const statusBg =
                  run.status === "success"
                    ? "bg-[#42E695]"
                    : run.status === "failed"
                      ? "bg-[#FF5C5C] text-white"
                      : run.status === "running"
                        ? "bg-[#FFE500]"
                        : "bg-[#F1EADC]";
                return (
                  <Link
                    key={run.id}
                    href={`/projects/${run.projectId}/pipelines?run=${run.id}`}
                    className="p-4 hover:bg-[#FAF6EE] flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${statusBg}`}
                      >
                        {run.status}
                      </span>
                      <span className="font-display font-bold text-base">
                        {run.projectName || "Flutter App"}
                      </span>
                      <span className="font-mono text-xs font-bold bg-[#F1EADC] border-[1.5px] border-[#111111] px-2 py-0.5">
                        v{run.versionName}+{run.buildNumber}
                      </span>
                      {run.flavor && (
                        <span className="font-mono text-xs font-bold bg-[#D8B4FE] border-[1.5px] border-[#111111] px-2 py-0.5">
                          flavor:{run.flavor}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
                      {run.platforms.includes("android") && (
                        <span className="border-[1.5px] border-[#111111] bg-[#42E695] px-2 py-0.5 font-bold">
                          PLAY:{run.androidTrack}
                        </span>
                      )}
                      {run.platforms.includes("ios") && (
                        <span className="border-[1.5px] border-[#111111] bg-[#4CC9F0] px-2 py-0.5 font-bold">
                          IOS:{run.iosTarget}
                        </span>
                      )}
                      <span className="text-[#4B4842] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {run.durationSec}s
                      </span>
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Create Project Neobrutalism Modal (Flutter / Kotlin / Java) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#111111]/65 flex items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateOpen(false);
          }}
        >
          <div className="brutal-box-lg bg-[#FAF6EE] w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            {/* Sticky Modal Header */}
            <div
              className={`shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 ${activeStackMeta.headerBg} border-b-[3px] border-[#111111] flex items-center justify-between gap-3`}
            >
              <h2 className="font-display text-lg sm:text-xl font-bold truncate">
                {t(
                  activeStackMeta.modalTitle,
                  `Add New ${activeStackMeta.label} Project`
                )}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setCreateOpen(false)}
                className="brutal-btn bg-[#FFFFFF] p-1.5 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCreateProject}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              {/* Scrollable Form Body */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              {formError && (
                <div className="border-[2px] border-[#111111] bg-[#FF5C5C] text-[#FFFFFF] p-3 text-xs font-bold">
                  {formError}
                </div>
              )}

              {/* Stack Switcher inside Modal */}
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  {t("Jenis Project / Bahasa *", "Project Stack / Language *")}
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(["flutter", "kotlin", "java"] as const).map((st) => {
                    const meta = STACK_META[st];
                    const selected = form.projectType === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => switchModalStack(st)}
                        className={`p-2.5 border-[2px] border-[#111111] text-left transition-all ${
                          selected
                            ? `${meta.headerBg} shadow-[3px_3px_0px_#111111] -translate-y-0.5`
                            : "bg-[#FFFFFF] hover:bg-[#F1EADC]"
                        }`}
                      >
                        <div className="font-display font-bold text-sm">
                          {meta.label}
                        </div>
                        <div className="font-mono text-[10px] font-bold text-[#4B4842]">
                          {st === "flutter"
                            ? "Android + iOS"
                            : st === "kotlin"
                              ? "Android / KMP"
                              : "Android Native"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto-Detect from Local Project Folder */}
              <div className="border-[2.5px] border-[#111111] bg-[#FFFFFF] p-4 shadow-[3px_3px_0px_#111111] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-bold uppercase flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 stroke-[2.5]" />
                      {t(
                        `Auto-Isi dari Folder Project ${activeStackMeta.label}`,
                        `Auto-Fill from Local ${activeStackMeta.label} Folder`
                      )}
                    </div>
                    <p className="text-xs text-[#4B4842] font-medium mt-0.5">
                      {t(
                        "Pilih folder root project (berisi ",
                        "Pick your project root folder (containing "
                      )}
                      <code className="font-mono font-bold">
                        {activeStackMeta.folderHint}
                      </code>
                      {t(
                        ") untuk mengisi otomatis nama, versi, Application ID, SDK, & GitLab.",
                        ") to auto-fill app name, version, Application ID, SDK, & GitLab."
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      id="pick-flutter-folder-btn"
                      disabled={scanningFolder}
                      onClick={() => void handlePickFlutterFolder()}
                      className="brutal-btn bg-[#4CC9F0] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-4 h-4 stroke-[2.5]" />
                      {scanningFolder
                        ? t("Memindai...", "Scanning...")
                        : t("Pilih Folder Project", "Pick Project Folder")}
                    </button>
                  </div>
                </div>

                {/* Hidden fallback input for Safari/Firefox */}
                <input
                  ref={folderInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => void handleFallbackFolderChange(e)}
                  {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
                />

                <div className="pt-1 border-t-[1.5px] border-dashed border-[#111111]/30">
                  <button
                    type="button"
                    onClick={() => setShowPathScanner((prev) => !prev)}
                    className="font-mono text-[11px] font-bold underline text-[#4B4842] hover:text-[#111111]"
                  >
                    {showPathScanner
                      ? "Sembunyikan input path lokal"
                      : "Atau tempel path folder lokal (membaca .git & .fvm juga)"}
                  </button>

                  {showPathScanner && (
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={localPathInput}
                        onChange={(e) => setLocalPathInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleScanLocalPath();
                          }
                        }}
                        placeholder="/Users/nama/Projects/my_flutter_app"
                        className="brutal-input flex-1 px-3 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={scanningFolder || !localPathInput.trim()}
                        onClick={() => void handleScanLocalPath()}
                        className="brutal-btn bg-[#FFE500] px-3 py-1.5 text-xs font-bold shrink-0"
                      >
                        Scan Path
                      </button>
                    </div>
                  )}
                </div>

                {inspectionResult && (
                  <div className="space-y-2 pt-1">
                    {inspectionResult.detectedFields.length > 0 && (
                      <div className="border-[2px] border-[#111111] bg-[#42E695]/30 p-2.5 space-y-1.5">
                        <div className="font-mono text-[11px] font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                          Terdeteksi dari folder{" "}
                          <span className="underline">{inspectionResult.folderName}</span>:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {inspectionResult.detectedFields.map((field) => (
                            <span
                              key={field}
                              className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold"
                            >
                              ✓ {field}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {inspectionResult.warnings.map((warn, idx) => (
                      <div
                        key={idx}
                        className="border-[2px] border-[#111111] bg-[#FFE500]/60 p-2 text-[11px] font-bold flex items-start gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{warn}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Nama Aplikasi {activeStackMeta.label} *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={activeStackMeta.namePlaceholder}
                    className="brutal-input w-full px-3 py-2 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    {activeStackMeta.sdkLabel}
                  </label>
                  <select
                    value={form.flutterVersion}
                    onChange={(e) =>
                      setForm({ ...form, flutterVersion: e.target.value })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  >
                    {!activeStackMeta.presets.some(
                      (v) => v.value === form.flutterVersion
                    ) && (
                      <option value={form.flutterVersion}>
                        {form.flutterVersion} (Terdeteksi)
                      </option>
                    )}
                    {activeStackMeta.presets.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder={activeStackMeta.descPlaceholder}
                  className="brutal-input w-full px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  {t("Target Store Publish *", "Target Store Publish *")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      key: "both",
                      label: t("Play Store & App Store", "Play Store & App Store"),
                      sub: "Android + iOS",
                      platforms: ["android", "ios"] as ("android" | "ios")[],
                      activeBg: "bg-[#FFE500]",
                    },
                    {
                      key: "android",
                      label: t("Play Store Saja", "Play Store Only"),
                      sub: t("Hanya Android (.aab)", "Android Only (.aab)"),
                      platforms: ["android"] as ("android" | "ios")[],
                      activeBg: "bg-[#42E695]",
                    },
                    {
                      key: "ios",
                      label: t("App Store Saja", "App Store Only"),
                      sub: t("Hanya iOS (.ipa)", "iOS Only (.ipa)"),
                      platforms: ["ios"] as ("android" | "ios")[],
                      activeBg: "bg-[#4CC9F0]",
                    },
                  ].map((opt) => {
                    const isSelected =
                      form.targetPlatforms.length === opt.platforms.length &&
                      opt.platforms.every((p) =>
                        form.targetPlatforms.includes(p)
                      );
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, targetPlatforms: opt.platforms })
                        }
                        className={`text-left p-2.5 border-[2px] border-[#111111] transition-all ${
                          isSelected
                            ? `${opt.activeBg} shadow-[3px_3px_0px_#111111] -translate-y-0.5`
                            : "bg-[#FFFFFF] hover:bg-[#F1EADC]"
                        }`}
                      >
                        <div className="font-display font-bold text-xs sm:text-sm leading-tight">
                          {opt.label}
                        </div>
                        <div className="font-mono text-[10px] font-bold text-[#4B4842] mt-0.5">
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={`grid grid-cols-1 ${
                  hasAndroidTarget && hasIosTarget ? "sm:grid-cols-2" : ""
                } gap-4`}
              >
                {hasAndroidTarget && (
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Android Application ID *
                    </label>
                    <input
                      required={hasAndroidTarget}
                      value={form.androidPackageName}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          androidPackageName: e.target.value,
                          iosBundleId:
                            hasIosTarget && !form.iosBundleId
                              ? e.target.value
                              : form.iosBundleId,
                        })
                      }
                      placeholder="com.perusahaan.aplikasi"
                      className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                    />
                  </div>
                )}
                {hasIosTarget && (
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      iOS Bundle Identifier *
                    </label>
                    <input
                      required={hasIosTarget}
                      value={form.iosBundleId}
                      onChange={(e) =>
                        setForm({ ...form, iosBundleId: e.target.value })
                      }
                      placeholder="com.perusahaan.aplikasi"
                      className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                    />
                  </div>
                )}
              </div>

              <div
                className={`grid grid-cols-1 ${
                  hasIosTarget ? "sm:grid-cols-3" : "sm:grid-cols-2"
                } gap-4`}
              >
                {hasIosTarget && (
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Apple Team ID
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
                    Versi Saat Ini
                  </label>
                  <input
                    required
                    value={form.currentVersionName}
                    onChange={(e) =>
                      setForm({ ...form, currentVersionName: e.target.value })
                    }
                    placeholder="1.0.0"
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Build Number Terakhir
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.lastBuildNumber}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        lastBuildNumber: Number(e.target.value) || 1,
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div className="border-t-[2px] border-[#111111] pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs font-bold uppercase text-[#4B4842]">
                    {t(
                      "Integrasi Git Provider — GitHub / GitLab (Opsional)",
                      "Git Provider Integration — GitHub / GitLab (Optional)"
                    )}
                  </div>
                  <Link
                    href="/integrations"
                    className="font-mono text-[11px] font-bold underline inline-flex items-center gap-1 text-[#111111]"
                  >
                    <Plug className="w-3 h-3" />
                    {t("Kelola Git Plugins (OAuth)", "Manage Git Plugins (OAuth)")}
                  </Link>
                </div>

                {/* Provider Toggle: GitHub vs GitLab */}
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        key: "github" as const,
                        label: "GitHub (Actions)",
                        sub: ".github/workflows/",
                        bg: "bg-[#111111] text-[#FFFFFF]",
                      },
                      {
                        key: "gitlab" as const,
                        label: "GitLab (CI/CD)",
                        sub: ".gitlab-ci.yml",
                        bg: "bg-[#FF9F1C] text-[#111111]",
                      },
                    ] as const
                  ).map((prov) => {
                    const selected = form.gitProvider === prov.key;
                    const hasConn = gitConnections.some(
                      (c) => c.provider === prov.key
                    );
                    return (
                      <button
                        key={prov.key}
                        type="button"
                        onClick={() => handleSelectGitProvider(prov.key)}
                        className={`p-2.5 border-[2px] border-[#111111] text-left transition-all ${
                          selected
                            ? `${prov.bg} shadow-[3px_3px_0px_#111111]`
                            : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F1EADC]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display font-bold text-xs sm:text-sm">
                            {prov.label}
                          </span>
                          {hasConn && (
                            <span className="border border-[#111111] bg-[#42E695] text-[#111111] px-1.5 py-0.2 font-mono text-[9px] font-bold">
                              AUTH ✓
                            </span>
                          )}
                        </div>
                        <div
                          className={`font-mono text-[10px] font-bold mt-0.5 ${
                            selected && prov.key === "github"
                              ? "text-[#D4D4D8]"
                              : "text-[#4B4842]"
                          }`}
                        >
                          {prov.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Connected OAuth Plugin Banner & Repo Picker OR 1-Click OAuth Connect */}
                {(() => {
                  const providerConns = gitConnections.filter(
                    (c) => c.provider === form.gitProvider
                  );
                  const activeConn =
                    providerConns.find((c) => c.id === form.gitConnectionId) ||
                    providerConns[0] ||
                    null;
                  const oauthReady =
                    oauthApps?.[form.gitProvider]?.configured ?? false;

                  if (activeConn) {
                    return (
                      <div className="border-[2px] border-[#111111] bg-[#42E695]/25 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                            {t("Terhubung via Plugin:", "Connected via Plugin:")}{" "}
                            @{activeConn.accountUsername} (
                            {activeConn.authMethod.toUpperCase()})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void loadReposForConnection(activeConn.id)
                            }
                            className="brutal-btn bg-[#FFFFFF] px-2.5 py-1 text-[10px] font-bold"
                          >
                            {loadingPluginRepos
                              ? t("Memuat...", "Loading...")
                              : t("Muat Daftar Repo", "Load Repositories")}
                          </button>
                        </div>

                        {pluginRepos.length > 0 && (
                          <div>
                            <label className="block font-mono text-[10px] font-bold uppercase mb-1">
                              {t(
                                "Pilih Repository Otomatis (Tanpa Token Manual)",
                                "Pick Repository Automatically (No Manual Token)"
                              )}
                            </label>
                            <select
                              value={form.gitlabProjectId}
                              onChange={(e) => {
                                const chosen = pluginRepos.find(
                                  (r) => r.fullName === e.target.value
                                );
                                if (chosen) {
                                  setForm((prev) => ({
                                    ...prev,
                                    gitConnectionId: activeConn.id,
                                    gitlabHost: activeConn.host,
                                    gitlabProjectId: chosen.fullName,
                                    gitlabDefaultBranch: chosen.defaultBranch,
                                  }));
                                }
                              }}
                              className="brutal-input w-full px-3 py-1.5 text-xs font-mono font-bold"
                            >
                              <option value="">
                                {t(
                                  "— Pilih salah satu repository —",
                                  "— Select a repository —"
                                )}
                              </option>
                              {pluginRepos.map((repo) => (
                                <option key={repo.id} value={repo.fullName}>
                                  {repo.fullName} ({repo.defaultBranch})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="border-[2px] border-dashed border-[#111111] bg-[#FFFFFF] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-xs font-medium text-[#4B4842]">
                        {t(
                          `Ingin konek ${form.gitProvider === "github" ? "GitHub" : "GitLab"} pakai tombol Auth (OAuth) tanpa salin token manual?`,
                          `Want to connect ${form.gitProvider === "github" ? "GitHub" : "GitLab"} via OAuth button without pasting tokens?`
                        )}
                      </div>
                      {oauthReady ? (
                        <a
                          href={`/api/integrations/${form.gitProvider}/oauth/start?returnTo=/`}
                          className="brutal-btn bg-[#FFE500] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Plug className="w-3.5 h-3.5" />
                          {t(
                            `Auth ${form.gitProvider === "github" ? "GitHub" : "GitLab"}`,
                            `Connect ${form.gitProvider === "github" ? "GitHub" : "GitLab"}`
                          )}
                        </a>
                      ) : (
                        <Link
                          href={`/integrations?setup=${form.gitProvider}`}
                          className="brutal-btn bg-[#D8B4FE] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Plug className="w-3.5 h-3.5" />
                          {t("Hubungkan via Git Plugins →", "Connect via Git Plugins →")}
                        </Link>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      {form.gitProvider === "github"
                        ? "GitHub Host"
                        : "GitLab Host"}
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
                          ? "username/my-mobile-app"
                          : "group-anda/mobile-app"
                      }
                      className="brutal-input w-full px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Default Branch
                    </label>
                    <input
                      value={form.gitlabDefaultBranch}
                      onChange={(e) =>
                        setForm({ ...form, gitlabDefaultBranch: e.target.value })
                      }
                      placeholder="main"
                      className="brutal-input w-full px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      {form.gitProvider === "github"
                        ? t(
                            "GitHub Token (Opsional jika sudah OAuth)",
                            "GitHub Token (Optional if OAuth connected)"
                          )
                        : t(
                            "GitLab Token (Opsional jika sudah OAuth)",
                            "GitLab Token (Optional if OAuth connected)"
                          )}
                    </label>
                    <input
                      type="password"
                      value={form.gitlabAccessToken}
                      onChange={(e) =>
                        setForm({ ...form, gitlabAccessToken: e.target.value })
                      }
                      placeholder={
                        form.gitProvider === "github"
                          ? "ghp_••••••••"
                          : "glpat-••••••••"
                      }
                      className="brutal-input w-full px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              </div>

              {/* Sticky Modal Footer */}
              <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-[#F1EADC] border-t-[3px] border-[#111111] flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="brutal-btn bg-[#FFFFFF] px-4 py-2.5 text-sm font-bold"
                >
                  {t("Batal", "Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`brutal-btn ${activeStackMeta.headerBg} px-5 py-2.5 text-sm font-bold flex items-center gap-2`}
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  {submitting
                    ? t("Menyimpan...", "Saving...")
                    : t(
                        `Simpan Project ${activeStackMeta.label}`,
                        `Save ${activeStackMeta.label} Project`
                      )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
