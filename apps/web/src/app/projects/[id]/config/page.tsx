"use client";

import React, { use, useEffect, useState } from "react";
import {
  CheckCircle2,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { CodeInspector } from "@/components/CodeInspector";
import { api } from "@/lib/api";
import type { GeneratedFile, ProjectDetailResponse } from "@/lib/types";

export default function ProjectConfigGeneratorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>("");
  const [files, setFiles] = useState<GeneratedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [pushing, setPushing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadFiles = async (wfId?: string) => {
    const res = await api.generateConfigFiles(id, wfId);
    setFiles(res.files);
    setSelectedWorkflowId(res.workflow.id);
  };

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      try {
        const projData = await api.getProject(id);
        setDetail(projData);
        await loadFiles(projData.workflows[0]?.id);
      } finally {
        setLoading(false);
      }
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handlePushToGitLab = async () => {
    setPushing(true);
    setFeedback(null);
    try {
      const res = await api.pushConfigToGitLab(id, {
        workflowId: selectedWorkflowId || undefined,
        syncVariables: true,
      });
      setFeedback({
        type: "success",
        text: `SUKSES! ${res.filesCommitted.length} file CI/CD di-commit (SHA ${res.commitSha?.slice(0, 8)}) & ${res.syncedVariables.length} CI variables tersinkron ke GitLab!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal push konfigurasi ke GitLab.",
      });
    } finally {
      setPushing(false);
    }
  };

  if (loading || !detail) {
    return (
      <AppShell>
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          Menggenerate .gitlab-ci.yml &amp; Fastlane...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <ProjectHeader project={detail.project} />

      <div className="brutal-box bg-[#FFFFFF] p-5 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold">
            Generator Otomatis GitLab CI/CD &amp; Fastlane
          </h2>
          <p className="text-xs sm:text-sm text-[#4B4842]">
            Semua file pipeline, Fastfile Android/iOS, ExportOptions.plist, dan changelog digenerate otomatis dari Workflow &amp; Vault Anda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedWorkflowId}
            onChange={(e) => void loadFiles(e.target.value)}
            className="brutal-input px-3 py-2 text-xs font-bold"
          >
            {detail.workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                Workflow: {wf.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadFiles(selectedWorkflowId)}
            className="brutal-btn bg-[#FFFFFF] px-3 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate
          </button>

          <button
            type="button"
            disabled={pushing}
            onClick={() => void handlePushToGitLab()}
            className="brutal-btn bg-[#FFE500] px-4 py-2 text-xs font-bold flex items-center gap-1.5"
          >
            <GitCommitHorizontal className="w-4 h-4 stroke-[2.5]" />
            {pushing ? "Mengirim ke GitLab..." : "Push File & Secrets ke GitLab"}
          </button>
        </div>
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
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <CodeInspector files={files} />
    </AppShell>
  );
}
