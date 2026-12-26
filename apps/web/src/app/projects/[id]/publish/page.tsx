"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  GitBranch,
  KeyRound,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sliders,
  Smartphone,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { CodeInspector } from "@/components/CodeInspector";
import { PipelineTerminal } from "@/components/PipelineTerminal";
import { api } from "@/lib/api";
import type {
  GeneratedFile,
  PreflightReport,
  ProjectDetailResponse,
  ReleaseSession,
  ReleaseWizardData,
} from "@/lib/types";

const WIZARD_STEPS = [
  { num: 1, short: "Target & Versi", title: "Pilih Platform, Versi & Store Track", icon: Smartphone },
  { num: 2, short: "Validasi Signing", title: "Preflight Vault & Kredensial Store", icon: ShieldCheck },
  { num: 3, short: "Build Flutter", title: "Konfigurasi SDK, Obfuscate & Env", icon: Sliders },
  { num: 4, short: "Review YAML", title: "Inspeksi .gitlab-ci.yml & Fastlane", icon: FileCode2 },
  { num: 5, short: "Sync & Launch", title: "Konfirmasi Eksekusi & Publish", icon: Rocket },
  { num: 6, short: "Live Monitor", title: "Monitoring Pipeline & Store Delivery", icon: Terminal },
];

export default function PublishWizardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [session, setSession] = useState<ReleaseSession | null>(null);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncReport, setSyncReport] = useState<string[]>([]);

  // Inline dart-define adder
  const [newDefineKey, setNewDefineKey] = useState("");
  const [newDefineVal, setNewDefineVal] = useState("");

  const loadSessionFull = async (sessionId: string) => {
    const res = await api.getReleaseSession(sessionId);
    setSession(res.releaseSession);
    setPreflight(res.preflight);
    setGeneratedFiles(res.generatedFiles);
  };

  const initWizard = async (forceNewWorkflowId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const projDetail = await api.getProject(id);
      setDetail(projDetail);

      // Resume existing active draft session unless forcing a new session
      const existingDraft = !forceNewWorkflowId
        ? projDetail.releaseSessions.find(
            (s) => s.status === "draft" || s.status === "running"
          )
        : undefined;

      if (existingDraft) {
        await loadSessionFull(existingDraft.id);
      } else {
        const created = await api.createReleaseSession(id, forceNewWorkflowId);
        await loadSessionFull(created.releaseSession.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal memuat sesi Publish Step-by-Step."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void initWizard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const updateLocalData = (patch: Partial<ReleaseWizardData>) => {
    if (!session) return;
    setSession({
      ...session,
      wizardData: {
        ...session.wizardData,
        ...patch,
      },
    });
  };

  const persistAndGoToStep = async (nextStep: number) => {
    if (!session) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateReleaseSession(session.id, {
        currentStep: nextStep,
        wizardData: session.wizardData,
      });
      await loadSessionFull(session.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan progres wizard."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleWorkflowSwitch = async (workflowId: string) => {
    if (!detail || !session) return;
    const wf = detail.workflows.find((w) => w.id === workflowId);
    if (!wf) return;

    const platforms: ("android" | "ios")[] = [];
    if (wf.androidConfig.enabled) platforms.push("android");
    if (wf.iosConfig.enabled) platforms.push("ios");

    updateLocalData({
      workflowId: wf.id,
      platforms: platforms.length ? platforms : ["android"],
      branch: wf.triggerBranch || detail.project.gitlabDefaultBranch,
      flavor: wf.flutterConfig.flavor || "",
      androidTrack: wf.androidConfig.playTrack,
      androidRolloutPercentage: wf.androidConfig.rolloutPercentage,
      androidReleaseStatus: wf.androidConfig.releaseStatus,
      iosDistributionTarget: wf.iosConfig.distributionTarget,
      iosAutoSubmitReview: wf.iosConfig.autoSubmitForReview,
      flutterVersion: wf.flutterConfig.flutterVersion,
      entrypoint: wf.flutterConfig.entrypoint,
      obfuscate: wf.flutterConfig.obfuscate,
      runAnalyze: wf.flutterConfig.runFlutterAnalyze,
      runTests: wf.flutterConfig.runFlutterTest,
      runBuildRunner: wf.flutterConfig.runBuildRunner,
      extraDartDefines: { ...wf.flutterConfig.dartDefines },
    });
  };

  const togglePlatform = (plat: "android" | "ios") => {
    if (!session) return;
    const cur = session.wizardData.platforms;
    if (cur.includes(plat)) {
      if (cur.length === 1) return; // keep at least 1 platform
      updateLocalData({ platforms: cur.filter((p) => p !== plat) });
    } else {
      updateLocalData({ platforms: [...cur, plat] });
    }
  };

  const handleAddDartDefine = () => {
    if (!session || !newDefineKey.trim()) return;
    updateLocalData({
      extraDartDefines: {
        ...session.wizardData.extraDartDefines,
        [newDefineKey.trim().toUpperCase()]: newDefineVal.trim(),
      },
    });
    setNewDefineKey("");
    setNewDefineVal("");
  };

  const handleRemoveDartDefine = (key: string) => {
    if (!session) return;
    const next = { ...session.wizardData.extraDartDefines };
    delete next[key];
    updateLocalData({ extraDartDefines: next });
  };

  const handleLaunchRelease = async () => {
    if (!session) return;
    setLaunching(true);
    setError(null);
    try {
      // Save latest Step 5 data first
      await api.updateReleaseSession(session.id, {
        currentStep: 5,
        wizardData: session.wizardData,
      });
      const res = await api.launchRelease(session.id);
      setSyncReport(res.syncReport || []);
      await loadSessionFull(session.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal meluncurkan pipeline rilis."
      );
    } finally {
      setLaunching(false);
    }
  };

  if (loading || !detail || !session) {
    return (
      <AppShell>
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          Menyiapkan Publish Wizard Step-by-Step...
        </div>
      </AppShell>
    );
  }

  const wd = session.wizardData;
  const step = session.currentStep;
  const hasAndroid = wd.platforms.includes("android");
  const hasIos = wd.platforms.includes("ios");

  return (
    <AppShell>
      <ProjectHeader project={detail.project} />

      {/* Top Wizard Header + New Session Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#4B4842]">
            GUIDED ZERO-MANUAL PUBLISH WIZARD · STEP 0{step} / 06
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold">
            {WIZARD_STEPS[step - 1]?.title}
          </h2>
        </div>

        <button
          type="button"
          id="new-release-session-btn"
          onClick={() => void initWizard(detail.workflows[0]?.id)}
          className="brutal-btn bg-[#FFFFFF] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Mulai Sesi Rilis Baru
        </button>
      </div>

      {/* 6-Brick Neobrutalism Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-7">
        {WIZARD_STEPS.map((st) => {
          const Icon = st.icon;
          const isCurrent = step === st.num;
          const isDone = step > st.num || (st.num === 6 && session.status === "succeeded");
          const canJump =
            st.num < step ||
            (st.num === 6 && Boolean(session.pipelineRunId));

          return (
            <button
              key={st.num}
              type="button"
              disabled={!canJump && !isCurrent}
              onClick={() => {
                if (canJump) void persistAndGoToStep(st.num);
              }}
              className={`text-left p-3 border-[2.5px] border-[#111111] transition-all ${
                isCurrent
                  ? "bg-[#FFE500] shadow-[4px_4px_0px_#111111] -translate-y-0.5"
                  : isDone
                    ? "bg-[#42E695] shadow-[3px_3px_0px_#111111] cursor-pointer hover:-translate-y-0.5"
                    : "bg-[#FFFFFF] opacity-65 shadow-[2px_2px_0px_#111111]"
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-[11px] font-bold">
                  STEP 0{st.num}
                </span>
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                ) : (
                  <Icon className="w-4 h-4 stroke-[2.5]" />
                )}
              </div>
              <div className="font-display font-bold text-xs sm:text-sm leading-tight">
                {st.short}
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="brutal-box bg-[#FF5C5C] text-[#FFFFFF] p-4 mb-6 font-bold text-sm flex items-center gap-2">
          <XCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ===================================================================
          STEP 1: TARGET PLATFORM, VERSI, TRACK & RELEASE NOTES
      =================================================================== */}
      {step === 1 && (
        <div className="space-y-6">
          {/* Workflow Preset & Platform Selection */}
          <div className="brutal-box bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Preset Flutter Workflow
                </label>
                <select
                  id="wizard-workflow-select"
                  value={wd.workflowId}
                  onChange={(e) => void handleWorkflowSwitch(e.target.value)}
                  className="brutal-input w-full px-3 py-2.5 text-sm font-bold"
                >
                  {detail.workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name} {wf.isDefault ? "(Default)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Target Git Branch
                </label>
                <div className="relative">
                  <GitBranch className="w-4 h-4 absolute left-3 top-3 text-[#4B4842]" />
                  <input
                    value={wd.branch}
                    onChange={(e) => updateLocalData({ branch: e.target.value })}
                    className="brutal-input w-full pl-9 pr-3 py-2.5 text-sm font-mono font-bold"
                    placeholder="main"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Flutter Flavor (Kosongkan jika tanpa flavor)
                </label>
                <input
                  value={wd.flavor}
                  onChange={(e) => updateLocalData({ flavor: e.target.value })}
                  className="brutal-input w-full px-3 py-2.5 text-sm font-mono font-bold"
                  placeholder="production / staging / dev"
                />
              </div>
            </div>

            {/* Platform Cards */}
            <div>
              <label className="block font-mono text-xs font-bold uppercase mb-2">
                Target Store yang Akan Dipublish *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  id="toggle-android-platform"
                  onClick={() => togglePlatform("android")}
                  className={`text-left brutal-btn p-4 ${
                    hasAndroid ? "bg-[#42E695]" : "bg-[#FAF6EE]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-xs font-bold uppercase">
                      ANDROID · GOOGLE PLAY STORE
                    </span>
                    <span className="border-[2px] border-[#111111] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold">
                      {hasAndroid ? "DIPILIH ✓" : "NONAKTIF"}
                    </span>
                  </div>
                  <div className="font-display font-bold text-lg">
                    Build Signed .AAB → Fastlane Supply
                  </div>
                  <div className="font-mono text-xs mt-1 text-[#111111]/80">
                    {detail.project.androidPackageName}
                  </div>
                </button>

                <button
                  type="button"
                  id="toggle-ios-platform"
                  onClick={() => togglePlatform("ios")}
                  className={`text-left brutal-btn p-4 ${
                    hasIos ? "bg-[#4CC9F0]" : "bg-[#FAF6EE]"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-xs font-bold uppercase">
                      IOS · APPLE APP STORE / TESTFLIGHT
                    </span>
                    <span className="border-[2px] border-[#111111] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[10px] font-bold">
                      {hasIos ? "DIPILIH ✓" : "NONAKTIF"}
                    </span>
                  </div>
                  <div className="font-display font-bold text-lg">
                    Build Signed .IPA → Fastlane Deliver
                  </div>
                  <div className="font-mono text-xs mt-1 text-[#111111]/80">
                    {detail.project.iosBundleId}
                  </div>
                </button>
              </div>
            </div>

            {/* Version & Build Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Version Name (--build-name)
                </label>
                <input
                  value={wd.versionName}
                  onChange={(e) =>
                    updateLocalData({ versionName: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2.5 text-base font-mono font-bold"
                  placeholder="2.4.1"
                />
                <p className="text-xs text-[#4B4842] mt-1">
                  Versi sebelumnya: <strong>v{detail.project.currentVersionName}</strong>
                </p>
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Build Number / versionCode (--build-number)
                </label>
                <input
                  type="number"
                  min={1}
                  value={wd.buildNumber}
                  onChange={(e) =>
                    updateLocalData({
                      buildNumber: Number(e.target.value) || 1,
                    })
                  }
                  className="brutal-input w-full px-3 py-2.5 text-base font-mono font-bold"
                />
                <p className="text-xs text-[#4B4842] mt-1">
                  Auto-increment dari build terakhir (+{detail.project.lastBuildNumber}) agar tidak ditolak Play Console / App Store Connect.
                </p>
              </div>
            </div>
          </div>

          {/* Store Track & Distribution Settings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {hasAndroid && (
              <div className="brutal-box bg-[#FFFFFF] p-5 space-y-4">
                <div className="inline-block bg-[#42E695] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
                  GOOGLE PLAY STORE CONFIG
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Play Console Track
                    </label>
                    <select
                      value={wd.androidTrack}
                      onChange={(e) =>
                        updateLocalData({
                          androidTrack: e.target
                            .value as ReleaseWizardData["androidTrack"],
                        })
                      }
                      className="brutal-input w-full px-3 py-2 text-sm font-bold"
                    >
                      <option value="internal">Internal Testing</option>
                      <option value="alpha">Closed Alpha</option>
                      <option value="beta">Open Beta</option>
                      <option value="production">Production (Public)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Release Status
                    </label>
                    <select
                      value={wd.androidReleaseStatus}
                      onChange={(e) =>
                        updateLocalData({
                          androidReleaseStatus: e.target
                            .value as ReleaseWizardData["androidReleaseStatus"],
                        })
                      }
                      className="brutal-input w-full px-3 py-2 text-sm font-bold"
                    >
                      <option value="completed">Completed (Langsung Rilis)</option>
                      <option value="inProgress">In Progress (Staged Rollout)</option>
                      <option value="draft">Draft (Review Manual di Console)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                    Persentase Rollout Pengguna: {wd.androidRolloutPercentage}%
                  </label>
                  <div className="flex gap-2">
                    {[10, 25, 50, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          updateLocalData({ androidRolloutPercentage: pct })
                        }
                        className={`brutal-btn flex-1 py-2 font-mono text-xs font-bold ${
                          wd.androidRolloutPercentage === pct
                            ? "bg-[#42E695]"
                            : "bg-[#FAF6EE]"
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {hasIos && (
              <div className="brutal-box bg-[#FFFFFF] p-5 space-y-4">
                <div className="inline-block bg-[#4CC9F0] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
                  APPLE APP STORE CONNECT CONFIG
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Target Distribusi iOS
                  </label>
                  <select
                    value={wd.iosDistributionTarget}
                    onChange={(e) =>
                      updateLocalData({
                        iosDistributionTarget: e.target
                          .value as ReleaseWizardData["iosDistributionTarget"],
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-bold"
                  >
                    <option value="testflight_internal">
                      TestFlight — Internal Testers
                    </option>
                    <option value="testflight_external">
                      TestFlight — External Beta Groups
                    </option>
                    <option value="app_store_review">
                      App Store Production Release
                    </option>
                  </select>
                </div>

                <label className="flex items-start gap-3 p-3 bg-[#FAF6EE] border-[2px] border-[#111111] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wd.iosAutoSubmitReview}
                    onChange={(e) =>
                      updateLocalData({ iosAutoSubmitReview: e.target.checked })
                    }
                    className="w-5 h-5 mt-0.5 accent-[#111111]"
                  />
                  <div>
                    <div className="font-bold text-sm">
                      Auto-Submit ke Apple App Review
                    </div>
                    <div className="text-xs text-[#4B4842]">
                      Jika dicentang, Fastlane Deliver otomatis mengajukan build ke antrean App Review begitu upload selesai.
                    </div>
                  </div>
                </label>
              </div>
            )}
          </div>

          {/* Bilingual Release Notes */}
          <div className="brutal-box bg-[#FFFFFF] p-5 sm:p-6">
            <h3 className="font-display font-bold text-lg mb-3">
              Catatan Rilis (Otomatis diupload ke Play Store &amp; TestFlight)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Bahasa Indonesia (id-ID)
                </label>
                <textarea
                  rows={3}
                  value={wd.releaseNotesId}
                  onChange={(e) =>
                    updateLocalData({ releaseNotesId: e.target.value })
                  }
                  className="brutal-input w-full p-3 text-sm font-medium"
                />
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  English (en-US)
                </label>
                <textarea
                  rows={3}
                  value={wd.releaseNotesEn}
                  onChange={(e) =>
                    updateLocalData({ releaseNotesEn: e.target.value })
                  }
                  className="brutal-input w-full p-3 text-sm font-medium"
                />
              </div>
            </div>
          </div>

          {/* Step 1 Footer */}
          <div className="flex justify-end">
            <button
              type="button"
              id="step-1-next-btn"
              disabled={saving}
              onClick={() => void persistAndGoToStep(2)}
              className="brutal-btn bg-[#FFE500] px-6 py-3 text-sm font-bold flex items-center gap-2"
            >
              {saving ? "Menyimpan..." : "Lanjut ke Step 02: Validasi Signing"}
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================
          STEP 2: PREFLIGHT SIGNING & STORE CREDENTIALS GATE
      =================================================================== */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="brutal-box bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold">
                  Pemeriksaan Otomatis Signing Vault &amp; Koneksi Store
                </h3>
                <p className="text-sm text-[#4B4842]">
                  Memastikan Keystore Android, Play Service Account, dan Sertifikat Apple iOS sudah terenkripsi sebelum build dijalankan.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void loadSessionFull(session.id)}
                  className="brutal-btn bg-[#FFFFFF] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Cek Ulang Preflight
                </button>
                <Link
                  href={`/projects/${id}/signing`}
                  className="brutal-btn bg-[#42E695] px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Kelola Signing Vault
                </Link>
              </div>
            </div>

            {/* Overall Readiness Banner */}
            <div
              className={`border-[2.5px] border-[#111111] shadow-[4px_4px_0px_#111111] p-4 flex items-center justify-between gap-4 ${
                preflight?.allRequiredPassed ? "bg-[#42E695]" : "bg-[#FF9F1C]"
              }`}
            >
              <div className="flex items-center gap-3">
                {preflight?.allRequiredPassed ? (
                  <CheckCircle2 className="w-7 h-7 stroke-[2.5] shrink-0" />
                ) : (
                  <AlertTriangle className="w-7 h-7 stroke-[2.5] shrink-0" />
                )}
                <div>
                  <div className="font-display font-bold text-base">
                    {preflight?.allRequiredPassed
                      ? "SEMUA KREDENSIAL SIGNING SIAP!"
                      : "Ada kredensial signing yang belum lengkap"}
                  </div>
                  <div className="text-xs font-semibold">
                    {preflight?.allRequiredPassed
                      ? "Keystore Android & Sertifikat iOS terenkripsi AES-256-GCM siap disuntikkan ke pipeline."
                      : "Lengkapi kredensial di Signing Vault untuk GitLab Live, atau Anda tetap bisa melanjutkan menggunakan Simulation Mode."}
                  </div>
                </div>
              </div>
            </div>

            {/* Individual Checks */}
            <div className="space-y-3">
              {(preflight?.checks || []).map((chk) => {
                const badgeBg =
                  chk.status === "pass"
                    ? "bg-[#42E695]"
                    : chk.status === "warn"
                      ? "bg-[#FFE500]"
                      : "bg-[#FF5C5C] text-white";
                return (
                  <div
                    key={chk.id}
                    className="border-[2px] border-[#111111] p-4 bg-[#FAF6EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 border-[1.5px] border-[#111111] bg-[#FFFFFF]">
                          {chk.platform}
                        </span>
                        <span className="font-display font-bold text-sm">
                          {chk.title}
                        </span>
                      </div>
                      <p className="text-xs text-[#4B4842] font-medium">
                        {chk.detail}
                      </p>
                    </div>
                    <span
                      className={`border-[2px] border-[#111111] px-3 py-1 font-mono text-xs font-bold uppercase shrink-0 self-start sm:self-center ${badgeBg}`}
                    >
                      {chk.status === "pass"
                        ? "PASS ✓"
                        : chk.status === "warn"
                          ? "OPSIONAL"
                          : "MISSING"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => void persistAndGoToStep(1)}
              className="brutal-btn bg-[#FFFFFF] px-5 py-3 text-sm font-bold flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              Kembali ke Step 01
            </button>
            <button
              type="button"
              id="step-2-next-btn"
              disabled={saving}
              onClick={() => void persistAndGoToStep(3)}
              className="brutal-btn bg-[#FFE500] px-6 py-3 text-sm font-bold flex items-center gap-2"
            >
              {saving ? "Menyimpan..." : "Lanjut ke Step 03: Konfigurasi Flutter"}
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================
          STEP 3: FLUTTER BUILD CONFIGURATION, QUALITY GATES & DART-DEFINES
      =================================================================== */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="brutal-box bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Versi Flutter SDK
                </label>
                <input
                  value={wd.flutterVersion}
                  onChange={(e) =>
                    updateLocalData({ flutterVersion: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2.5 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1.5">
                  Dart Entrypoint (--target)
                </label>
                <input
                  value={wd.entrypoint}
                  onChange={(e) =>
                    updateLocalData({ entrypoint: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2.5 text-sm font-mono font-bold"
                  placeholder="lib/main_prod.dart"
                />
              </div>
            </div>

            {/* Quality & Build Switches */}
            <div>
              <div className="font-mono text-xs font-bold uppercase mb-2">
                Flutter Build Flags &amp; Quality Gates
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    key: "obfuscate" as const,
                    title: "Code Obfuscation & Split Debug Info",
                    desc: "Tambahkan --obfuscate --split-debug-info untuk melindungi kode Dart release.",
                  },
                  {
                    key: "runBuildRunner" as const,
                    title: "Jalankan dart run build_runner",
                    desc: "Generate otomatis freezed, json_serializable, drift, atau injectable sebelum build.",
                  },
                  {
                    key: "runAnalyze" as const,
                    title: "Quality Gate: flutter analyze",
                    desc: "Hentikan pipeline jika terdapat static analysis error pada kode Flutter.",
                  },
                  {
                    key: "runTests" as const,
                    title: "Quality Gate: flutter test",
                    desc: "Jalankan seluruh unit & widget test sebelum proses packaging store.",
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className={`border-[2px] border-[#111111] p-3.5 flex items-start gap-3 cursor-pointer ${
                      wd[opt.key] ? "bg-[#FFE500]/35" : "bg-[#FAF6EE]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={wd[opt.key]}
                      onChange={(e) =>
                        updateLocalData({ [opt.key]: e.target.checked })
                      }
                      className="w-5 h-5 mt-0.5 accent-[#111111]"
                    />
                    <div>
                      <div className="font-bold text-sm">{opt.title}</div>
                      <div className="text-xs text-[#4B4842]">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Dart-Define Key-Value Editor */}
            <div className="border-t-[2px] border-[#111111] pt-5 space-y-3">
              <div className="font-display font-bold text-base">
                Compile-time <code className="font-mono text-sm">--dart-define</code> Variables
              </div>
              <div className="space-y-2">
                {Object.entries(wd.extraDartDefines || {}).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-3 border-[2px] border-[#111111] bg-[#FAF6EE] px-3 py-2 font-mono text-xs"
                  >
                    <div className="truncate">
                      <strong>{k}</strong> = {v}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDartDefine(k)}
                      className="text-[#FF5C5C] hover:text-[#111111] p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  value={newDefineKey}
                  onChange={(e) => setNewDefineKey(e.target.value)}
                  placeholder="KEY (contoh: SENTRY_ENV)"
                  className="brutal-input sm:col-span-5 px-3 py-2 text-xs font-mono font-bold"
                />
                <input
                  value={newDefineVal}
                  onChange={(e) => setNewDefineVal(e.target.value)}
                  placeholder="VALUE (contoh: production)"
                  className="brutal-input sm:col-span-5 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleAddDartDefine}
                  className="brutal-btn bg-[#42E695] sm:col-span-2 px-3 py-2 text-xs font-bold"
                >
                  + Tambah
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => void persistAndGoToStep(2)}
              className="brutal-btn bg-[#FFFFFF] px-5 py-3 text-sm font-bold flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              Kembali ke Step 02
            </button>
            <button
              type="button"
              id="step-3-next-btn"
              disabled={saving}
              onClick={() => void persistAndGoToStep(4)}
              className="brutal-btn bg-[#FFE500] px-6 py-3 text-sm font-bold flex items-center gap-2"
            >
              {saving ? "Menyimpan..." : "Lanjut ke Step 04: Review Pipeline YAML"}
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================
          STEP 4: INSPECT GENERATED .gitlab-ci.yml & FASTLANE FILES
      =================================================================== */}
      {step === 4 && (
        <div className="space-y-6">
          <div className="brutal-box bg-[#D8B4FE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="font-bold text-sm">
              ShipBrick telah menggenerate <strong>{generatedFiles.length} file CI/CD &amp; Fastlane</strong> sesuai konfigurasi Step 1–3 Anda. Tidak perlu edit manual!
            </div>
            <span className="font-mono text-xs font-bold bg-[#FFFFFF] border-[2px] border-[#111111] px-2.5 py-1 self-start sm:self-auto">
              v{wd.versionName}+{wd.buildNumber}
            </span>
          </div>

          <CodeInspector files={generatedFiles} />

          <label className="brutal-box bg-[#FFFFFF] p-4 flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              id="confirm-reviewed-files"
              checked={wd.reviewedFiles}
              onChange={(e) =>
                updateLocalData({ reviewedFiles: e.target.checked })
              }
              className="w-5 h-5 accent-[#111111]"
            />
            <span className="font-bold text-sm">
              Saya sudah memeriksa konfigurasi <code className="font-mono">.gitlab-ci.yml</code>, Fastfile, dan changelog rilis ini.
            </span>
          </label>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => void persistAndGoToStep(3)}
              className="brutal-btn bg-[#FFFFFF] px-5 py-3 text-sm font-bold flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              Kembali ke Step 03
            </button>
            <button
              type="button"
              id="step-4-next-btn"
              disabled={saving}
              onClick={() => void persistAndGoToStep(5)}
              className="brutal-btn bg-[#FFE500] px-6 py-3 text-sm font-bold flex items-center gap-2"
            >
              {saving ? "Menyimpan..." : "Lanjut ke Step 05: Sync & Konfirmasi Publish"}
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================
          STEP 5: EXECUTION MODE, GITLAB SYNC & FINAL LAUNCH CONFIRMATION
      =================================================================== */}
      {step === 5 && (
        <div className="space-y-6">
          {/* Execution Mode Selector */}
          <div className="brutal-box bg-[#FFFFFF] p-5 sm:p-6 space-y-5">
            <h3 className="font-display text-xl font-bold">
              Pilih Mode Eksekusi Pipeline
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                id="select-mode-simulation"
                onClick={() => updateLocalData({ executionMode: "simulation" })}
                className={`text-left brutal-btn p-5 ${
                  wd.executionMode === "simulation"
                    ? "bg-[#FFE500]"
                    : "bg-[#FAF6EE]"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-bold uppercase bg-[#FFFFFF] border-[2px] border-[#111111] px-2 py-0.5">
                    DRY-RUN / SIMULASI LIVE
                  </span>
                  <Play className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="font-display font-bold text-lg">
                  ShipBrick Built-in Runner Simulator
                </div>
                <p className="text-xs font-medium mt-1.5 text-[#111111]/85">
                  Langsung simulasikan seluruh 6 stage build Flutter, dekripsi vault, Fastlane Supply &amp; Deliver dengan live SSE log — cocok untuk validasi sebelum koneksi akun produksi.
                </p>
              </button>

              <button
                type="button"
                id="select-mode-gitlab"
                onClick={() => updateLocalData({ executionMode: "gitlab_live" })}
                className={`text-left brutal-btn p-5 ${
                  wd.executionMode === "gitlab_live"
                    ? "bg-[#42E695]"
                    : "bg-[#FAF6EE]"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-bold uppercase bg-[#FFFFFF] border-[2px] border-[#111111] px-2 py-0.5">
                    GITLAB CI/CD PRODUCTION
                  </span>
                  <Rocket className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="font-display font-bold text-lg">
                  GitLab Live Sync &amp; Auto-Publish
                </div>
                <p className="text-xs font-medium mt-1.5 text-[#111111]/85">
                  Otomatis sync seluruh Keystore &amp; Apple secrets ke GitLab CI Variables, commit{" "}
                  <code className="font-mono">.gitlab-ci.yml</code> + Fastfile ke branch, lalu trigger GitLab Runner sungguhan.
                </p>
              </button>
            </div>

            {wd.executionMode === "gitlab_live" && (
              <div className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-3">
                {!detail.project.gitlabConnected && (
                  <div className="bg-[#FF9F1C] border-[2px] border-[#111111] p-3 text-xs font-bold flex items-center justify-between gap-2">
                    <span>
                      GitLab token/project belum terverifikasi. Hubungkan di tab Ringkasan &amp; GitLab dulu.
                    </span>
                    <Link
                      href={`/projects/${id}`}
                      className="brutal-btn bg-[#FFFFFF] px-2.5 py-1 text-xs shrink-0"
                    >
                      Setup GitLab
                    </Link>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wd.syncVariablesToGitlab}
                      onChange={(e) =>
                        updateLocalData({
                          syncVariablesToGitlab: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Sync Signing Vault &amp; Env ke GitLab CI/CD Variables
                  </label>
                  <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wd.commitPipelineFilesToGitlab}
                      onChange={(e) =>
                        updateLocalData({
                          commitPipelineFilesToGitlab: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Auto-Commit .gitlab-ci.yml &amp; Fastfiles ke Branch
                  </label>
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Git Commit Message
                  </label>
                  <input
                    value={wd.commitMessage}
                    onChange={(e) =>
                      updateLocalData({ commitMessage: e.target.value })
                    }
                    className="brutal-input w-full px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Final Release Ticket */}
          <div className="brutal-box-lg bg-[#FFE500] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[2.5px] border-[#111111] pb-3">
              <div className="font-mono text-xs font-bold uppercase">
                TIKET KONFIRMASI RILIS FINAL
              </div>
              <div className="font-mono text-sm font-bold bg-[#111111] text-[#FFE500] px-3 py-0.5">
                v{wd.versionName} (Build #{wd.buildNumber})
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-3">
                <div className="font-mono text-[10px] uppercase text-[#4B4842]">
                  Branch / Flavor
                </div>
                <div className="font-mono font-bold mt-0.5">
                  {wd.branch} / {wd.flavor || "default"}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-3">
                <div className="font-mono text-[10px] uppercase text-[#4B4842]">
                  Android Play Store
                </div>
                <div className="font-mono font-bold mt-0.5">
                  {hasAndroid
                    ? `${wd.androidTrack} (${wd.androidRolloutPercentage}%)`
                    : "Skipped"}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-3">
                <div className="font-mono text-[10px] uppercase text-[#4B4842]">
                  Apple App Store
                </div>
                <div className="font-mono font-bold mt-0.5">
                  {hasIos ? wd.iosDistributionTarget : "Skipped"}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border-[2px] border-[#111111] p-3">
                <div className="font-mono text-[10px] uppercase text-[#4B4842]">
                  Mode Runner
                </div>
                <div className="font-mono font-bold mt-0.5 uppercase">
                  {wd.executionMode === "gitlab_live"
                    ? "GitLab CI Live"
                    : "Dry-Run Sim"}
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void persistAndGoToStep(4)}
                className="brutal-btn bg-[#FFFFFF] px-5 py-3 text-sm font-bold flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                Kembali ke Step 04
              </button>

              <button
                type="button"
                id="launch-release-pipeline-btn"
                disabled={launching}
                onClick={() => void handleLaunchRelease()}
                className="brutal-btn bg-[#111111] text-[#FFE500] hover:bg-[#222222] px-7 py-3.5 text-base font-display font-bold flex items-center justify-center gap-2.5"
              >
                {launching ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Rocket className="w-5 h-5 stroke-[2.5]" />
                )}
                {launching
                  ? "MELUNCURKAN PIPELINE..."
                  : "LUNCURKAN PUBLISH SEKARANG →"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          STEP 6: LIVE PIPELINE MONITOR & STORE DELIVERY
      =================================================================== */}
      {step === 6 && session.pipelineRunId && (
        <div className="space-y-5">
          {syncReport.length > 0 && (
            <div className="brutal-box bg-[#42E695] p-4 font-mono text-xs font-bold">
              {syncReport.join(" · ")}
            </div>
          )}

          <PipelineTerminal runId={session.pipelineRunId} />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              href={`/projects/${id}/pipelines?run=${session.pipelineRunId}`}
              className="brutal-btn bg-[#FFFFFF] px-4 py-2.5 text-sm font-bold"
            >
              Lihat di Riwayat Pipeline Project
            </Link>
            <button
              type="button"
              onClick={() => void initWizard(detail.workflows[0]?.id)}
              className="brutal-btn bg-[#FFE500] px-5 py-2.5 text-sm font-bold flex items-center gap-2"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Siapkan Rilis Versi Berikutnya
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
