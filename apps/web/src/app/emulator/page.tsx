"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  HardDrive,
  Loader2,
  MonitorSmartphone,
  Play,
  Plug,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { EmulatorStatus } from "@/lib/types";

function formatCountdown(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export default function DeviceLabEmulatorPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<EmulatorStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const copyCmd = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setFeedback({
        type: "error",
        text: t("Gagal menyalin perintah ke clipboard.", "Failed to copy command to clipboard."),
      });
    }
  };

  const fetchStatus = useCallback(async () => {
    try {
      const res = await api.getEmulatorStatus();
      setStatus(res.emulator);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mengambil status Device Lab.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Poll status every 2.5s while busy or running so logs & auto-sleep countdown stay live
  useEffect(() => {
    const shouldFastPoll =
      Boolean(status?.operationInProgress) ||
      status?.vmStatus === "starting" ||
      status?.vmStatus === "stopping" ||
      status?.vmStatus === "running";

    const timer = setInterval(
      () => {
        void fetchStatus();
      },
      shouldFastPoll ? 2500 : 10000
    );
    return () => clearInterval(timer);
  }, [fetchStatus, status?.operationInProgress, status?.vmStatus]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [status?.logs.length]);

  const handleStart = async () => {
    setBusyAction("start");
    setFeedback(null);
    try {
      const res = await api.startEmulator();
      setStatus(res.emulator);
      setFeedback({ type: "success", text: res.message });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menyalakan Emulator Android.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStop = async () => {
    setBusyAction("stop");
    setFeedback(null);
    try {
      const res = await api.stopEmulator();
      setStatus(res.emulator);
      setFeedback({
        type: "success",
        text: "Emulator & VM berhasil dihentikan. Pemakaian RAM sekarang 0 MB.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal menghentikan Emulator Android.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async () => {
    setBusyAction("reset");
    setFeedback(null);
    try {
      const res = await api.resetEmulator();
      setStatus(res.emulator);
      setIframeKey((k) => k + 1);
      setFeedback({
        type: "success",
        text: `Partisi /data Android di-reset bersih & cache Docker di-prune (Disk VM: ${res.vmDiskActualMb} MB).`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mereset data emulator.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDestroyVm = async () => {
    if (
      !window.confirm(
        "Hapus VM 'shipbrick-android' secara permanen untuk membebaskan seluruh storage (~4-5 GB)? Anda bisa membuatnya lagi kapan saja dengan klik Start."
      )
    ) {
      return;
    }
    setBusyAction("destroy");
    setFeedback(null);
    try {
      const res = await api.destroyEmulatorVm();
      setStatus(res.emulator);
      setFeedback({
        type: "success",
        text: "VM dihapus total. 100% RAM & storage telah dibebaskan.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menghapus VM.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateSettings = async (patch: {
    ephemeralMode?: boolean;
    autoSleepMinutes?: number;
  }) => {
    try {
      const res = await api.updateEmulatorSettings(patch);
      setStatus(res.emulator);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Gagal memperbarui pengaman.",
      });
    }
  };

  const handleHeartbeat = async () => {
    await api.heartbeatEmulator();
    await fetchStatus();
  };

  const handleApkSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingApk(true);
    setFeedback(null);
    try {
      const res = await api.installEmulatorApk(file);
      if (res.emulator) setStatus(res.emulator);
      setFeedback({
        type: "success",
        text: `APK '${file.name}' berhasil diinstal langsung ke Emulator Android! (${res.output || "Success"})`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menginstal APK.",
      });
    } finally {
      setUploadingApk(false);
      e.target.value = "";
    }
  };

  const isRunning =
    status?.vmStatus === "running" &&
    status.androidRunning &&
    status.scrcpyRunning;
  const isTransitioning =
    Boolean(status?.operationInProgress) ||
    Boolean(busyAction) ||
    status?.vmStatus === "starting" ||
    status?.vmStatus === "stopping";

  const diskUsedGb = status
    ? Math.round((status.safeguards.vmDiskActualMb / 1024) * 100) / 100
    : 0;
  const diskPct = status
    ? Math.min(
        100,
        Math.round((diskUsedGb / status.safeguards.diskCapGb) * 100)
      )
    : 0;

  return (
    <AppShell>
      {/* Hero Banner */}
      <section className="brutal-box-lg bg-[#4CC9F0] p-6 sm:p-8 mb-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-block bg-[#111111] text-[#4CC9F0] font-mono text-xs font-bold uppercase tracking-wider px-3 py-1">
              LIGHTWEIGHT BROWSER DEVICE LAB · ZERO HOST ADB
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111111] leading-tight">
              {t(
                "Emulator Android RAM Ringan di Browser",
                "Lightweight-RAM Browser Android Emulator"
              )}
            </h1>
            <p className="text-sm font-semibold text-[#111111]/85 leading-relaxed">
              {t(
                "Menjalankan ReDroid ARM64 + ws-scrcpy di dalam micro-VM Linux (Lima) pada Mac yang sama — tanpa Android Studio dan tanpa install ADB lokal. Otomatis kembali ke 0 MB RAM saat dihentikan atau idle.",
                "Runs ReDroid ARM64 + ws-scrcpy inside a lightweight Linux micro-VM (Lima) on the same machine — no Android Studio and no host ADB needed. Automatically drops back to 0 MB RAM when stopped or idle."
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isRunning ? (
              <button
                type="button"
                disabled={isTransitioning || !status?.limaInstalled}
                onClick={() => void handleStart()}
                className="brutal-btn bg-[#FFE500] px-5 py-3 text-sm font-bold flex items-center gap-2 disabled:opacity-60"
              >
                {isTransitioning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 stroke-[2.5]" />
                )}
                {isTransitioning
                  ? t("Menyiapkan Emulator...", "Starting Emulator...")
                  : t("Start Emulator Android", "Start Android Emulator")}
              </button>
            ) : (
              <button
                type="button"
                disabled={isTransitioning}
                onClick={() => void handleStop()}
                className="brutal-btn bg-[#FF5C5C] text-[#FFFFFF] px-5 py-3 text-sm font-bold flex items-center gap-2 disabled:opacity-60"
              >
                {isTransitioning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Power className="w-4 h-4 stroke-[2.5]" />
                )}
                {t("Stop VM (RAM → 0 MB)", "Stop VM (RAM → 0 MB)")}
              </button>
            )}

            <button
              type="button"
              disabled={!isRunning || isTransitioning}
              onClick={() => void handleReset()}
              className="brutal-btn bg-[#FFFFFF] px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4 stroke-[2.5]" />
              {t("Reset Data & Prune", "Reset Data & Prune")}
            </button>
          </div>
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
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="brutal-btn bg-[#FFFFFF] text-[#111111] px-2.5 py-1 text-xs"
          >
            Tutup
          </button>
        </div>
      )}

      {status && !status.limaInstalled && (
        <div className="brutal-box bg-[#FFE500] p-4 mb-6 text-sm font-bold flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            Lima belum terdeteksi di macOS. Jalankan{" "}
            <code className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-1.5 py-0.5 font-mono text-xs">
              brew install lima
            </code>{" "}
            lalu klik Refresh.
          </div>
        </div>
      )}

      {/* 3 Automatic Storage & RAM Safeguards Row */}
      <section className="mb-7">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 stroke-[2.5]" />
            {t(
              "3 Pengaman Otomatis (Anti Storage Bengkak & Hemat RAM)",
              "3 Automatic Safeguards (Anti Storage Bloat & Low RAM)"
            )}
          </h2>
          <button
            type="button"
            onClick={() => void fetchStatus()}
            className="brutal-btn bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t("Refresh Status", "Refresh Status")}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Safeguard #1: Ephemeral Mode & 1-Click Reset */}
          <div className="brutal-box bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="brutal-badge bg-[#42E695] px-2 py-0.5 font-mono text-[10px] font-bold">
                PENGAMAN #1
              </span>
              <span className="font-mono text-[11px] font-bold text-[#4B4842]">
                ANTI CACHE MENUMPUK
              </span>
            </div>
            <div className="font-display font-bold text-base">
              Mode Ephemeral (Auto-Clean /data)
            </div>
            <p className="text-xs text-[#4B4842] font-medium">
              Otomatis membersihkan cache &amp; APK lama di partisi{" "}
              <code className="font-mono font-bold">/data</code> setiap kali VM
              dimatikan atau dinyalakan ulang.
            </p>
            <label className="flex items-center justify-between gap-2 border-[2px] border-[#111111] bg-[#FAF6EE] p-2.5 cursor-pointer">
              <span className="font-mono text-xs font-bold">
                Auto-bersihkan /data saat Stop
              </span>
              <input
                type="checkbox"
                checked={status?.safeguards.ephemeralMode ?? true}
                onChange={(e) =>
                  void handleUpdateSettings({ ephemeralMode: e.target.checked })
                }
                className="w-4 h-4 accent-[#111111]"
              />
            </label>
          </div>

          {/* Safeguard #2: Hard Cap Sparse Disk & Single Android Image */}
          <div className="brutal-box bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="brutal-badge bg-[#FFE500] px-2 py-0.5 font-mono text-[10px] font-bold">
                PENGAMAN #2
              </span>
              <span className="font-mono text-[11px] font-bold text-[#4B4842] flex items-center gap-1">
                <HardDrive className="w-3.5 h-3.5" />
                FREE HOST: {status ? `${status.hostFreeDiskGb} GB` : "—"}
              </span>
            </div>
            <div className="font-display font-bold text-base">
              Hard Cap Sparse Disk {status?.safeguards.diskCapGb ?? 15} GB
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs font-bold">
                <span>Disk VM Aktual: {diskUsedGb} GB</span>
                <span>Batas: {status?.safeguards.diskCapGb ?? 15} GB</span>
              </div>
              <div className="w-full h-3.5 bg-[#FAF6EE] border-[2px] border-[#111111] overflow-hidden">
                <div
                  className="h-full bg-[#4CC9F0] transition-all"
                  style={{ width: `${diskPct}%` }}
                />
              </div>
              <div className="font-mono text-[10px] text-[#4B4842] truncate">
                Single Image: {status?.safeguards.singleAndroidImage || "redroid:12"}
              </div>
            </div>
          </div>

          {/* Safeguard #3: Docker Log Rotation & Auto-Sleep RAM -> 0 MB */}
          <div className="brutal-box bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="brutal-badge bg-[#D8B4FE] px-2 py-0.5 font-mono text-[10px] font-bold">
                PENGAMAN #3
              </span>
              <span className="font-mono text-[11px] font-bold text-[#4B4842] flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5" />
                RAM CAP: {status?.safeguards.ramCapGb ?? 2.5} GB
              </span>
            </div>
            <div className="font-display font-bold text-base">
              Log Rotation &amp; Auto-Sleep VM
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="font-mono text-xs font-bold">
                Auto-Stop Idle:
              </label>
              <select
                value={status?.safeguards.autoSleepMinutes ?? 10}
                onChange={(e) =>
                  void handleUpdateSettings({
                    autoSleepMinutes: Number(e.target.value),
                  })
                }
                className="brutal-input px-2.5 py-1 text-xs font-mono font-bold"
              >
                <option value={5}>5 menit</option>
                <option value={10}>10 menit (Recommended)</option>
                <option value={15}>15 menit</option>
                <option value={30}>30 menit</option>
                <option value={0}>Mati (Manual)</option>
              </select>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono bg-[#FAF6EE] border-[1.5px] border-[#111111] px-2.5 py-1.5">
              <span className="flex items-center gap-1 font-bold">
                <Clock className="w-3.5 h-3.5" />
                Sleep:{" "}
                {isRunning
                  ? formatCountdown(status?.safeguards.idleRemainingSec ?? null)
                  : "VM Mati (0 MB)"}
              </span>
              {isRunning && (
                <button
                  type="button"
                  onClick={() => void handleHeartbeat()}
                  className="underline font-bold hover:text-[#111111]"
                >
                  Perpanjang
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace: Left = Live Browser Emulator, Right = APK Installer + Logs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Live Browser Phone Viewport */}
        <div className="xl:col-span-7 brutal-box bg-[#FFFFFF] overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#111111] text-[#FFFFFF] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold">
              <MonitorSmartphone className="w-4 h-4 text-[#FFE500]" />
              <span>ANDROID 12 ARM64 · BROWSER STREAM (ws-scrcpy)</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 font-mono text-[10px] font-bold border border-[#FFFFFF] ${
                  isRunning
                    ? "bg-[#42E695] text-[#111111]"
                    : isTransitioning
                      ? "bg-[#FFE500] text-[#111111]"
                      : "bg-[#333333] text-[#FFFFFF]"
                }`}
              >
                {isRunning
                  ? "LIVE · 540x1140 @ 30FPS"
                  : isTransitioning
                    ? status?.operationInProgress?.toUpperCase() || "STARTING..."
                    : "OFFLINE · 0 MB RAM"}
              </span>
              {isRunning && (
                <>
                  <button
                    type="button"
                    onClick={() => setIframeKey((k) => k + 1)}
                    className="bg-[#FFFFFF] text-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold hover:bg-[#FFE500]"
                  >
                    Reload
                  </button>
                  <a
                    href={status?.streamUrl || "http://localhost:18001"}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-[#FFE500] text-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold inline-flex items-center gap-1"
                  >
                    Tab Baru
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[580px] bg-[#18181B] flex items-center justify-center p-4">
            {loading ? (
              <div className="text-[#FAF6EE] font-mono text-sm font-bold flex items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                Memeriksa status Lima VM &amp; ReDroid...
              </div>
            ) : isRunning ? (
              <iframe
                key={iframeKey}
                src={status.streamUrl}
                title="ShipBrick Android Browser Emulator"
                className="w-full h-[600px] border-[3px] border-[#FFE500] bg-[#000000]"
                allow="clipboard-read; clipboard-write"
              />
            ) : (
              <div className="max-w-md text-center space-y-4 p-6 bg-[#FAF6EE] border-[3px] border-[#111111] shadow-[5px_5px_0px_#FFE500]">
                <div className="w-14 h-14 mx-auto bg-[#FFE500] border-[2.5px] border-[#111111] flex items-center justify-center">
                  <MonitorSmartphone className="w-7 h-7 stroke-[2.5]" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#111111]">
                  {isTransitioning
                    ? "Sedang Menyiapkan Android Container..."
                    : "Emulator Sedang Mati (0 MB RAM)"}
                </h3>
                <p className="text-xs font-semibold text-[#4B4842] leading-relaxed">
                  {isTransitioning
                    ? "Pertama kali startup akan mengunduh Ubuntu ARM64 minimal + ReDroid Android 12 + ws-scrcpy (~2-4 menit). Startup berikutnya hanya ~15 detik."
                    : "Klik 'Start Emulator Android' untuk menyalakan Android 12 ARM64 di browser. Saat selesai testing, klik Stop atau biarkan Auto-Sleep mengembalikan RAM ke 0 MB."}
                </p>
                {!isTransitioning && (
                  <button
                    type="button"
                    disabled={!status?.limaInstalled}
                    onClick={() => void handleStart()}
                    className="brutal-btn bg-[#FFE500] px-5 py-2.5 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Play className="w-4 h-4 stroke-[2.5]" />
                    Start Emulator Android
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Direct Browser APK Installer + Live Console + Storage Cleanup */}
        <div className="xl:col-span-5 space-y-5">
          {/* Browser APK Installer (Zero Host ADB) */}
          <div className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5">
            <div className="border-b-[2.5px] border-[#111111] pb-2.5">
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <Upload className="w-5 h-5 stroke-[2.5]" />
                {t(
                  "Install APK Langsung dari Browser",
                  "Install APK Directly from Browser"
                )}
              </h2>
              <p className="text-xs text-[#4B4842] font-medium mt-0.5">
                {t(
                  "Tanpa download ADB di Mac Anda — file .apk diunggah ke dalam VM, langsung diinstal ke Android, lalu file sementara otomatis dihapus.",
                  "No host ADB required — your .apk is uploaded into the VM, installed directly into Android, and the temporary file is automatically deleted."
                )}
              </p>
            </div>

            <input
              ref={apkInputRef}
              type="file"
              accept=".apk"
              className="hidden"
              onChange={(e) => void handleApkSelected(e)}
            />

            <button
              type="button"
              disabled={!isRunning || uploadingApk || isTransitioning}
              onClick={() => apkInputRef.current?.click()}
              className="w-full brutal-btn bg-[#42E695] py-3 px-4 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {uploadingApk ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t(
                    "Mengunggah & Menginstal APK...",
                    "Uploading & Installing APK..."
                  )}
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 stroke-[2.5]" />
                  {t(
                    "Pilih File .apk & Install ke Emulator",
                    "Choose .apk File & Install to Emulator"
                  )}
                </>
              )}
            </button>

            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span
                className={`border-[1.5px] border-[#111111] px-2 py-0.5 font-bold flex items-center gap-1 ${
                  status?.vmStatus === "running" ? "bg-[#42E695]" : "bg-[#F1EADC]"
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                VM: {status?.vmStatus || "—"}
              </span>
              <span
                className={`border-[1.5px] border-[#111111] px-2 py-0.5 font-bold ${
                  status?.androidRunning ? "bg-[#42E695]" : "bg-[#F1EADC]"
                }`}
              >
                REDROID: {status?.androidRunning ? "ON" : "OFF"}
              </span>
              <span
                className={`border-[1.5px] border-[#111111] px-2 py-0.5 font-bold ${
                  status?.adbConnected ? "bg-[#4CC9F0]" : "bg-[#F1EADC]"
                }`}
              >
                VM ADB: {status?.adbConnected ? "CONNECTED" : "IDLE"}
              </span>
            </div>
          </div>

          {/* Live Activity Console */}
          <div className="brutal-box bg-[#111111] text-[#FAF6EE] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#222222] border-b-[2px] border-[#333333] flex items-center justify-between font-mono text-xs font-bold">
              <span className="flex items-center gap-2 text-[#FFE500]">
                <Terminal className="w-4 h-4" />
                DEVICE LAB CONSOLE LOG
              </span>
              <span className="text-[10px] text-[#A1A1AA]">
                DOCKER LOG CAP: {status?.safeguards.dockerLogRotation || "10m x 2"}
              </span>
            </div>
            <div className="p-3.5 h-64 overflow-y-auto font-mono text-[11px] space-y-1.5">
              {!status || status.logs.length === 0 ? (
                <div className="text-[#A1A1AA]">
                  Belum ada aktivitas. Klik &quot;Start Emulator Android&quot;
                  untuk melihat log provisioning &amp; boot.
                </div>
              ) : (
                status.logs.map((entry, idx) => {
                  const color =
                    entry.level === "success"
                      ? "text-[#42E695]"
                      : entry.level === "error"
                        ? "text-[#FF5C5C]"
                        : entry.level === "warn"
                          ? "text-[#FFE500]"
                          : entry.level === "cmd"
                            ? "text-[#4CC9F0]"
                            : "text-[#E4E4E7]";
                  return (
                    <div key={`${entry.ts}-${idx}`} className={`${color} break-all`}>
                      <span className="text-[#71717A] mr-2">
                        [{entry.ts.slice(11, 19)}]
                      </span>
                      {entry.message}
                    </div>
                  );
                })
              )}
              <div ref={logEndRef} />
            </div>
          </div>

          {/* Storage Cleanup & iOS Note */}
          <div className="brutal-box bg-[#FAF6EE] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[11px] font-bold uppercase text-[#4B4842]">
                  BEBAS STORAGE 100% KAPAN SAJA
                </div>
                <div className="font-display font-bold text-sm">
                  Hapus VM Lima ({diskUsedGb} GB terpakai)
                </div>
              </div>
              <button
                type="button"
                disabled={
                  isTransitioning || status?.vmStatus === "not_created"
                }
                onClick={() => void handleDestroyVm()}
                className="brutal-btn bg-[#FFFFFF] hover:bg-[#FF5C5C] hover:text-[#FFFFFF] px-3 py-2 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus VM
              </button>
            </div>
            <div className="border-t-[1.5px] border-dashed border-[#111111]/30 pt-2.5 text-[11px] font-medium text-[#4B4842]">
              <strong>Catatan iOS Simulator:</strong> iOS tidak dapat dijalankan
              di container Linux/Docker karena membutuhkan runtime Xcode macOS.
              Untuk preview iOS tanpa Xcode, gunakan layanan cloud seperti{" "}
              <strong>Appetize.io</strong> atau mode Flutter Web.
            </div>
          </div>
        </div>
      </div>

      {/* Step-by-Step: Hubungkan Project Flutter & VS Code Extension */}
      <section className="brutal-box-lg bg-[#FFFFFF] p-6 mt-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b-[2.5px] border-[#111111] pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 bg-[#111111] text-[#FFE500] font-mono text-[11px] font-bold uppercase px-2.5 py-0.5">
              <Code2 className="w-3.5 h-3.5" />
              FLUTTER HOT RELOAD + VS CODE EXTENSION
            </div>
            <h2 className="font-display text-2xl font-bold text-[#111111]">
              {t(
                "Step-by-Step: Jalankan Flutter ke Emulator & Lihat Langsung di VS Code",
                "Step-by-Step: Run Flutter on Emulator & View Directly in VS Code"
              )}
            </h2>
            <p className="text-xs sm:text-sm text-[#4B4842] font-medium max-w-3xl">
              {t(
                "Pastikan server SHIPBRICK selalu aktif saat coding. Anda bisa menjalankan flutter run dengan Hot Reload penuh ke emulator ini, dan memakai SHIPBRICK VS Code Extension agar layar Android tampil di samping editor kode tanpa harus membuka browser.",
                "Keep the SHIPBRICK server running while coding. Run flutter run with full Hot Reload targeting this emulator, and use the SHIPBRICK VS Code Extension to view the Android screen right beside your code without switching to a browser."
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 font-mono text-[11px]">
            <span className="border-[2px] border-[#111111] bg-[#42E695] px-2.5 py-1 font-bold flex items-center gap-1">
              <Plug className="w-3.5 h-3.5" />
              SERVER: ONLINE
            </span>
            <span
              className={`border-[2px] border-[#111111] px-2.5 py-1 font-bold ${
                status?.hostAdbReachable ? "bg-[#4CC9F0]" : "bg-[#F1EADC]"
              }`}
            >
              ADB HOST: {status?.adbEndpoint || "127.0.0.1:15555"}{" "}
              {status?.hostAdbReachable ? "(READY)" : "(IDLE)"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Step 1 */}
          <div className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-[#111111] text-[#FFE500] font-mono text-[11px] font-bold px-2 py-0.5">
                STEP 01 · SERVER &amp; EMULATOR
              </span>
              <span
                className={`font-mono text-[10px] font-bold px-2 py-0.5 border border-[#111111] ${
                  isRunning ? "bg-[#42E695]" : "bg-[#FFE500]"
                }`}
              >
                {isRunning ? t("✓ SIAP", "✓ READY") : t("WAJIB AKTIF", "REQUIRED")}
              </span>
            </div>
            <h3 className="font-display font-bold text-base">
              {t(
                "Pastikan Server SHIPBRICK Aktif & Nyalakan Emulator",
                "Ensure SHIPBRICK Server is Active & Start Emulator"
              )}
            </h3>
            <p className="text-xs text-[#4B4842] font-medium">
              {t(
                "Jalankan server SHIPBRICK lokal (Docker Compose atau pnpm dev), lalu klik tombol Start Emulator Android di atas (atau langsung dari VS Code Extension).",
                "Keep local SHIPBRICK running (Docker Compose or pnpm dev), then click Start Android Emulator above (or directly from the VS Code Extension)."
              )}
            </p>
            <div className="relative bg-[#141414] text-[#F4F4EE] border-[2px] border-[#111111] p-3 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => void copyCmd("step1", "docker compose up -d")}
                className="absolute top-2 right-2 bg-[#FFE500] text-[#111111] px-2 py-0.5 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedId === "step1" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "step1" ? "Copied" : "Copy"}
              </button>
              <pre className="pr-16 overflow-x-auto">docker compose up -d</pre>
            </div>
          </div>

          {/* Step 2 */}
          <div className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-[#111111] text-[#4CC9F0] font-mono text-[11px] font-bold px-2 py-0.5">
                STEP 02 · ADB CONNECT
              </span>
              <span
                className={`font-mono text-[10px] font-bold px-2 py-0.5 border border-[#111111] ${
                  status?.hostAdbReachable ? "bg-[#42E695]" : "bg-[#FFFFFF]"
                }`}
              >
                PORT {status?.adbHostPort || 15555}
              </span>
            </div>
            <h3 className="font-display font-bold text-base">
              {t(
                "Hubungkan ADB Lokal ke Emulator SHIPBRICK",
                "Connect Local ADB to SHIPBRICK Emulator"
              )}
            </h3>
            <p className="text-xs text-[#4B4842] font-medium">
              {t(
                "Port ADB container ReDroid otomatis di-forward ke host di 127.0.0.1:15555. Sambungkan ADB agar Flutter & VS Code mendeteksi device ini:",
                "ReDroid's ADB port is automatically forwarded to host 127.0.0.1:15555. Connect ADB so Flutter & VS Code detect this device:"
              )}
            </p>
            <div className="relative bg-[#141414] text-[#F4F4EE] border-[2px] border-[#111111] p-3 font-mono text-[11px]">
              <button
                type="button"
                onClick={() =>
                  void copyCmd(
                    "step2",
                    `adb connect ${status?.adbEndpoint || "127.0.0.1:15555"}\nflutter devices`
                  )
                }
                className="absolute top-2 right-2 bg-[#FFE500] text-[#111111] px-2 py-0.5 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedId === "step2" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "step2" ? "Copied" : "Copy"}
              </button>
              <pre className="pr-16 overflow-x-auto">
{`adb connect ${status?.adbEndpoint || "127.0.0.1:15555"}
flutter devices`}
              </pre>
            </div>
          </div>

          {/* Step 3 */}
          <div className="border-[2.5px] border-[#111111] bg-[#FAF6EE] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-[#111111] text-[#42E695] font-mono text-[11px] font-bold px-2 py-0.5">
                STEP 03 · FLUTTER RUN
              </span>
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 border border-[#111111] bg-[#FFFFFF]">
                HOT RELOAD ✓
              </span>
            </div>
            <h3 className="font-display font-bold text-base">
              {t(
                "Jalankan Project Flutter dengan Hot Reload Penuh",
                "Run Flutter Project with Full Hot Reload"
              )}
            </h3>
            <p className="text-xs text-[#4B4842] font-medium">
              {t(
                "Buka folder project Flutter Anda lalu jalankan perintah berikut (atau pilih device 127.0.0.1:15555 di status bar VS Code lalu tekan F5). Layar aplikasi langsung tampil real-time!",
                "Open your Flutter project and run the command below (or pick 127.0.0.1:15555 in VS Code's device selector and press F5). The app renders live immediately!"
              )}
            </p>
            <div className="relative bg-[#141414] text-[#F4F4EE] border-[2px] border-[#111111] p-3 font-mono text-[11px]">
              <button
                type="button"
                onClick={() =>
                  void copyCmd(
                    "step3",
                    `flutter run -d ${status?.adbEndpoint || "127.0.0.1:15555"}`
                  )
                }
                className="absolute top-2 right-2 bg-[#FFE500] text-[#111111] px-2 py-0.5 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedId === "step3" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "step3" ? "Copied" : "Copy"}
              </button>
              <pre className="pr-16 overflow-x-auto">
                {`flutter run -d ${status?.adbEndpoint || "127.0.0.1:15555"}`}
              </pre>
            </div>
          </div>

          {/* Step 4 */}
          <div className="border-[2.5px] border-[#111111] bg-[#FFE500] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="bg-[#111111] text-[#FFE500] font-mono text-[11px] font-bold px-2 py-0.5">
                STEP 04 · VS CODE EXTENSION
              </span>
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 border border-[#111111] bg-[#FFFFFF]">
                apps/vscode-extension
              </span>
            </div>
            <h3 className="font-display font-bold text-base">
              {t(
                "Tampilkan Emulator Langsung di VS Code (Tanpa Browser!)",
                "View Emulator Directly Inside VS Code (No Browser Needed!)"
              )}
            </h3>
            <p className="text-xs text-[#111111] font-medium">
              {t(
                "Pasang ekstensi SHIPBRICK di VS Code untuk cek server aktif, auto-connect ADB, kirim heartbeat anti auto-sleep, jalankan Flutter 1-klik, dan tampilkan layar Android di side panel VS Code:",
                "Install the SHIPBRICK VS Code Extension to monitor server health, auto-connect ADB, send keep-awake heartbeats, launch Flutter in 1 click, and preview Android right beside your editor:"
              )}
            </p>
            <div className="relative bg-[#141414] text-[#F4F4EE] border-[2px] border-[#111111] p-3 font-mono text-[11px]">
              <button
                type="button"
                onClick={() =>
                  void copyCmd(
                    "step4",
                    "cd apps/vscode-extension && pnpm install && pnpm run package && code --install-extension shipbrick-vscode-*.vsix"
                  )
                }
                className="absolute top-2 right-2 bg-[#42E695] text-[#111111] px-2 py-0.5 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedId === "step4" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedId === "step4" ? "Copied" : "Copy"}
              </button>
              <pre className="pr-16 overflow-x-auto">
{`cd apps/vscode-extension
pnpm install && pnpm run package
code --install-extension shipbrick-vscode-*.vsix`}
              </pre>
            </div>
            <div className="font-mono text-[11px] font-bold text-[#111111]">
              {t(
                "Tip cepat (dev): Buka folder apps/vscode-extension di VS Code lalu tekan F5 -> klik ikon SHIPBRICK di Activity Bar!",
                "Quick dev tip: Open apps/vscode-extension in VS Code and press F5 -> click the SHIPBRICK icon in the Activity Bar!"
              )}
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
