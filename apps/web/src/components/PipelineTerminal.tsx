"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Package,
  RefreshCw,
  Square,
  Terminal,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  PipelineArtifactItem,
  PipelineLogRow,
  PipelineRun,
  PipelineStageState,
} from "@/lib/types";

interface PipelineTerminalProps {
  runId: string;
  initialRun?: PipelineRun | null;
  onStatusChange?: (status: PipelineRun["status"]) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function PipelineTerminal({
  runId,
  initialRun,
  onStatusChange,
}: PipelineTerminalProps) {
  const [run, setRun] = useState<PipelineRun | null>(initialRun ?? null);
  const [logs, setLogs] = useState<PipelineLogRow[]>([]);
  const [selectedStage, setSelectedStage] = useState<string>("all");
  const [streamConnected, setStreamConnected] = useState(false);
  const [syncingGitlab, setSyncingGitlab] = useState(false);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLogs([]);
    setSelectedStage("all");

    const es = new EventSource(`/api/pipelines/${runId}/stream`);
    setStreamConnected(true);

    es.addEventListener("snapshot", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          pipeline: PipelineRun;
          logs: PipelineLogRow[];
        };
        setRun(data.pipeline);
        setLogs(data.logs || []);
        onStatusChange?.(data.pipeline.status);
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener("log", (ev) => {
      try {
        const row = JSON.parse((ev as MessageEvent).data) as PipelineLogRow;
        setLogs((prev) =>
          prev.some((l) => l.seq === row.seq) ? prev : [...prev, row]
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener("stage", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          stages: PipelineStageState[];
          artifacts: PipelineArtifactItem[];
          status: PipelineRun["status"];
          durationSec: number;
        };
        setRun((prev) =>
          prev
            ? {
                ...prev,
                stages: data.stages,
                artifacts: data.artifacts ?? prev.artifacts,
                status: data.status ?? prev.status,
                durationSec: data.durationSec ?? prev.durationSec,
              }
            : prev
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener("status", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          status: PipelineRun["status"];
          stages?: PipelineStageState[];
          artifacts?: PipelineArtifactItem[];
          durationSec?: number;
        };
        setRun((prev) =>
          prev
            ? {
                ...prev,
                status: data.status,
                stages: data.stages ?? prev.stages,
                artifacts: data.artifacts ?? prev.artifacts,
                durationSec: data.durationSec ?? prev.durationSec,
              }
            : prev
        );
        onStatusChange?.(data.status);
      } catch {
        // ignore
      }
    });

    es.addEventListener("done", () => {
      setStreamConnected(false);
      es.close();
    });

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
      setStreamConnected(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [logs.length]);

  const handleCancel = async () => {
    try {
      await api.cancelPipeline(runId);
    } catch {
      // ignore
    }
  };

  const handleSyncGitLab = async () => {
    setSyncingGitlab(true);
    try {
      const res = await api.syncGitLabPipeline(runId);
      setRun(res.pipeline);
      onStatusChange?.(res.pipeline.status);
    } finally {
      setSyncingGitlab(false);
    }
  };

  const filteredLogs =
    selectedStage === "all"
      ? logs
      : logs.filter((l) => l.stageId === selectedStage);

  const statusColor =
    run?.status === "success"
      ? "bg-[#42E695] text-[#111111]"
      : run?.status === "failed"
        ? "bg-[#FF5C5C] text-[#FFFFFF]"
        : run?.status === "canceled"
          ? "bg-[#F1EADC] text-[#111111]"
          : "bg-[#4CC9F0] text-[#111111]";

  return (
    <div className="space-y-5">
      {/* Run Status Banner */}
      <div className="brutal-box p-4 sm:p-5 bg-[#FFFFFF] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`brutal-badge px-3 py-1 font-mono text-xs font-bold uppercase flex items-center gap-1.5 ${statusColor}`}
          >
            {run?.status === "running" || run?.status === "queued" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : run?.status === "success" ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )}
            {run?.status || "LOADING"}
          </span>

          <div className="font-display font-bold text-lg">
            Build #{run?.runNumber ?? "-"} · v{run?.versionName ?? "-"} (+
            {run?.buildNumber ?? "-"})
          </div>

          <span className="brutal-badge bg-[#F1EADC] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
            {run?.executionMode === "gitlab_live"
              ? "GITLAB CI LIVE"
              : "DRY-RUN SIMULATION"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {run?.durationSec ? (
            <span className="font-mono text-xs font-bold flex items-center gap-1 px-2.5 py-1 bg-[#FAF6EE] border-[2px] border-[#111111]">
              <Clock className="w-3.5 h-3.5" />
              {run.durationSec}s
            </span>
          ) : null}

          {run?.executionMode === "gitlab_live" && run.gitlabPipelineUrl && (
            <>
              <button
                type="button"
                onClick={handleSyncGitLab}
                disabled={syncingGitlab}
                className="brutal-btn bg-[#4CC9F0] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingGitlab ? "animate-spin" : ""}`}
                />
                Sync Status GitLab
              </button>
              <a
                href={run.gitlabPipelineUrl}
                target="_blank"
                rel="noreferrer"
                className="brutal-btn bg-[#FFE500] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
              >
                Buka di GitLab
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </>
          )}

          {(run?.status === "running" || run?.status === "queued") &&
            run.executionMode === "simulation" && (
              <button
                type="button"
                onClick={handleCancel}
                className="brutal-btn bg-[#FF5C5C] text-[#FFFFFF] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Batalkan
              </button>
            )}
        </div>
      </div>

      {/* Stage-by-Stage Interactive Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {(run?.stages || []).map((stage, idx) => {
          const isSelected = selectedStage === stage.id;
          const badgeBg =
            stage.status === "success"
              ? "bg-[#42E695]"
              : stage.status === "running"
                ? "bg-[#FFE500]"
                : stage.status === "failed"
                  ? "bg-[#FF5C5C] text-white"
                  : "bg-[#F1EADC]";

          return (
            <button
              key={stage.id}
              type="button"
              onClick={() =>
                setSelectedStage(isSelected ? "all" : stage.id)
              }
              className={`text-left brutal-btn p-3.5 ${
                isSelected ? "bg-[#FFE500]" : "bg-[#FFFFFF]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="font-mono text-[11px] font-bold uppercase text-[#4B4842]">
                  STAGE 0{idx + 1} · {stage.platform}
                </span>
                <span
                  className={`border-[2px] border-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeBg}`}
                >
                  {stage.status}
                </span>
              </div>
              <div className="font-display font-bold text-sm text-[#111111] flex items-center justify-between">
                <span>{stage.name}</span>
                {stage.durationSec ? (
                  <span className="font-mono text-xs text-[#4B4842]">
                    {stage.durationSec}s
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Monospace Console */}
      <div className="border-[3px] border-[#111111] shadow-[6px_6px_0px_#111111] bg-[#141414] text-[#F4F4EE] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#1F1F1F] border-b-[2.5px] border-[#333333] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs font-bold">
            <Terminal className="w-4 h-4 text-[#FFE500]" />
            <span>LIVE BUILD CONSOLE</span>
            {selectedStage !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedStage("all")}
                className="ml-2 px-2 py-0.5 bg-[#FFE500] text-[#111111] text-[10px] uppercase font-bold"
              >
                Filter: {selectedStage} ×
              </button>
            )}
          </div>
          <div className="font-mono text-[11px] text-[#A8A29E]">
            {streamConnected ? "STREAMING SSE" : `${filteredLogs.length} BARIS LOG`}
          </div>
        </div>

        <div className="p-4 font-mono text-xs leading-6 max-h-[380px] overflow-y-auto space-y-1">
          {filteredLogs.length === 0 ? (
            <div className="text-[#A8A29E]">Menunggu output runner...</div>
          ) : (
            filteredLogs.map((log) => {
              const color =
                log.level === "success"
                  ? "text-[#42E695]"
                  : log.level === "cmd"
                    ? "text-[#4CC9F0]"
                    : log.level === "warn"
                      ? "text-[#FFE500]"
                      : log.level === "error"
                        ? "text-[#FF5C5C]"
                        : "text-[#E7E5E4]";
              return (
                <div key={log.id} className="flex gap-3">
                  <span className="text-[#78716C] select-none w-7 text-right shrink-0">
                    {String(log.seq).padStart(2, "0")}
                  </span>
                  <span className="text-[#A8A29E] uppercase text-[10px] w-28 shrink-0 pt-0.5">
                    [{log.stageId}]
                  </span>
                  <span className={`${color} break-all`}>{log.message}</span>
                </div>
              );
            })
          )}
          <div ref={logEndRef} />
        </div>
      </div>

      {/* Store Artifacts Output */}
      {run?.artifacts && run.artifacts.length > 0 && (
        <div className="brutal-box p-5 bg-[#FFFFFF]">
          <h3 className="font-display font-bold text-base mb-3 flex items-center gap-2">
            <Package className="w-5 h-5 stroke-[2.5]" />
            Build Artifacts &amp; Store Delivery
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {run.artifacts.map((art) => (
              <div
                key={art.id}
                className="border-[2.5px] border-[#111111] shadow-[3px_3px_0px_#111111] p-4 bg-[#FAF6EE]"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`border-[2px] border-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                      art.platform === "android"
                        ? "bg-[#42E695]"
                        : "bg-[#4CC9F0]"
                    }`}
                  >
                    {art.platform} · .{art.fileType}
                  </span>
                  <span className="font-mono text-xs font-bold">
                    {formatBytes(art.sizeBytes)}
                  </span>
                </div>
                <div className="font-mono text-xs font-bold text-[#111111] break-all">
                  {art.name}
                </div>
                {art.storeDestination && (
                  <div className="text-xs text-[#111111] font-semibold mt-1.5">
                    → {art.storeDestination}
                  </div>
                )}
                <div className="font-mono text-[11px] text-[#4B4842] mt-1">
                  SHA-256: {art.sha256}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
