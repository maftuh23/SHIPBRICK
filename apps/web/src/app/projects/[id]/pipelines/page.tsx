"use client";

import React, { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Clock, Loader2, Rocket, Terminal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { PipelineTerminal } from "@/components/PipelineTerminal";
import { api } from "@/lib/api";
import type { ProjectDetailResponse } from "@/lib/types";

function PipelinesContent({ projectId }: { projectId: string }) {
  const searchParams = useSearchParams();
  const initialRunParam = searchParams.get("run");

  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    initialRunParam
  );
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.getProject(projectId);
      setDetail(data);
      if (!selectedRunId && data.pipelineRuns.length > 0) {
        setSelectedRunId(data.pipelineRuns[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  if (loading || !detail) {
    return (
      <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
        <Loader2 className="w-5 h-5 animate-spin" />
        Memuat riwayat pipeline...
      </div>
    );
  }

  const activeRun =
    detail.pipelineRuns.find((r) => r.id === selectedRunId) ||
    detail.pipelineRuns[0] ||
    null;

  return (
    <>
      <ProjectHeader project={detail.project} />

      {detail.pipelineRuns.length === 0 ? (
        <div className="brutal-box bg-[#FFFFFF] p-10 text-center space-y-4">
          <Terminal className="w-10 h-10 mx-auto stroke-[2.5]" />
          <h2 className="font-display text-2xl font-bold">
            Belum Ada Pipeline Dijalankan
          </h2>
          <p className="text-sm text-[#4B4842] max-w-md mx-auto">
            Jalankan Publish Step-by-Step untuk membangun &amp; mempublish aplikasi Flutter ke Google Play Store atau Apple App Store.
          </p>
          <Link
            href={`/projects/${projectId}/publish`}
            className="brutal-btn bg-[#FFE500] px-5 py-2.5 text-sm font-bold inline-flex items-center gap-2"
          >
            <Rocket className="w-4 h-4 stroke-[2.5]" />
            Mulai Publish Step-by-Step
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Build Runs History */}
          <div className="xl:col-span-4 space-y-2.5">
            <h2 className="font-display text-lg font-bold mb-2">
              Riwayat Build ({detail.pipelineRuns.length})
            </h2>
            {detail.pipelineRuns.map((run) => {
              const isSelected = run.id === activeRun?.id;
              const statusBg =
                run.status === "success"
                  ? "bg-[#42E695]"
                  : run.status === "failed"
                    ? "bg-[#FF5C5C] text-white"
                    : run.status === "running"
                      ? "bg-[#4CC9F0]"
                      : "bg-[#F1EADC]";
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => setSelectedRunId(run.id)}
                  className={`w-full text-left brutal-btn p-4 ${
                    isSelected ? "bg-[#FFE500]" : "bg-[#FFFFFF]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-display font-bold text-base">
                      Build #{run.runNumber} · v{run.versionName}
                    </span>
                    <span
                      className={`border-[1.5px] border-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBg}`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#4B4842]">
                    <span>branch: {run.branch}</span>
                    {run.flavor && <span>· {run.flavor}</span>}
                    <span className="flex items-center gap-1 ml-auto font-bold text-[#111111]">
                      <Clock className="w-3 h-3" />
                      {run.durationSec}s
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Live SSE Pipeline Terminal */}
          <div className="xl:col-span-8">
            {activeRun && (
              <PipelineTerminal
                runId={activeRun.id}
                initialRun={activeRun}
                onStatusChange={() => {
                  // refresh sidebar status silently
                  void api.getProject(projectId).then(setDetail);
                }}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function ProjectPipelinesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
            <Loader2 className="w-5 h-5 animate-spin" />
            Memuat Pipeline Monitor...
          </div>
        }
      >
        <PipelinesContent projectId={id} />
      </Suspense>
    </AppShell>
  );
}
