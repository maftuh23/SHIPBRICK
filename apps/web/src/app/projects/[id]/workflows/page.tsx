"use client";

import React, { use, useEffect, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  Sliders,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProjectHeader } from "@/components/ProjectHeader";
import { api } from "@/lib/api";
import type { ProjectDetailResponse, Workflow } from "@/lib/types";

export default function ProjectWorkflowsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Workflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async (selectId?: string) => {
    setLoading(true);
    try {
      const data = await api.getProject(id);
      setDetail(data);
      const target =
        data.workflows.find((w) => w.id === (selectId || selectedId)) ||
        data.workflows[0] ||
        null;
      setSelectedId(target?.id ?? null);
      setDraft(target ? structuredClone(target) : null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSelectWorkflow = (wf: Workflow) => {
    setSelectedId(wf.id);
    setDraft(structuredClone(wf));
    setFeedback(null);
  };

  const handleCreateWorkflow = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const res = await api.createWorkflow(id, {
        name: `Workflow Flavor ${detail.workflows.length + 1}`,
        description: "Konfigurasi build Flutter kustom untuk Android & iOS.",
        isDefault: false,
        triggerBranch: "develop",
        autoTriggerOnPush: false,
        autoTriggerOnTag: false,
        tagPattern: "v*",
        flutterConfig: {
          flutterVersion: detail.project.flutterVersion,
          flutterChannel: "stable",
          entrypoint: "lib/main.dart",
          flavor: "staging",
          buildMode: "release",
          obfuscate: true,
          splitDebugInfoPath: "build/app/outputs/symbols",
          treeShakeIcons: true,
          runPubGet: true,
          runBuildRunner: false,
          runGenL10n: false,
          runFlutterAnalyze: true,
          runFlutterTest: true,
          additionalBuildArgs: "",
          preBuildScript: "",
          postBuildScript: "",
          dartDefines: { APP_ENV: "staging" },
          versionStrategy: "auto_increment",
        },
        androidConfig: {
          enabled: true,
          outputFormat: "aab",
          buildType: "release",
          playTrack: "internal",
          releaseStatus: "completed",
          rolloutPercentage: 100,
          uploadMappingFile: true,
          uploadMetadata: false,
          signingKeystoreName: "upload-keystore.jks",
        },
        iosConfig: {
          enabled: true,
          xcodeVersion: "16.2",
          exportMethod: "app-store-connect",
          signingMethod: "manual_certs",
          matchGitUrl: "",
          distributionTarget: "testflight_internal",
          testflightGroups: ["Internal QA"],
          autoSubmitForReview: false,
          phasedRelease: false,
          podRepoUpdate: true,
          provisioningProfileName: "",
        },
      });
      await load(res.workflow.id);
      setFeedback("Workflow baru berhasil dibuat!");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateWorkflow(draft.id, {
        name: draft.name,
        description: draft.description,
        isDefault: draft.isDefault,
        triggerBranch: draft.triggerBranch,
        autoTriggerOnPush: draft.autoTriggerOnPush,
        autoTriggerOnTag: draft.autoTriggerOnTag,
        tagPattern: draft.tagPattern,
        flutterConfig: draft.flutterConfig,
        androidConfig: draft.androidConfig,
        iosConfig: draft.iosConfig,
      });
      await load(draft.id);
      setFeedback("Konfigurasi Flutter Workflow berhasil disimpan ke PostgreSQL!");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (wfId: string) => {
    await api.deleteWorkflow(wfId);
    await load();
  };

  if (loading || !detail) {
    return (
      <AppShell>
        <div className="brutal-box p-10 bg-[#FFFFFF] flex items-center justify-center gap-3 font-mono text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin" />
          Memuat Flutter Workflows...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <ProjectHeader project={detail.project} />

      {feedback && (
        <div className="brutal-box bg-[#42E695] p-4 mb-6 font-bold text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5" />
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Sidebar: Workflow Selector */}
        <div className="xl:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Daftar Workflow</h2>
            <button
              type="button"
              onClick={() => void handleCreateWorkflow()}
              disabled={saving}
              className="brutal-btn bg-[#FFE500] px-3 py-1.5 text-xs font-bold flex items-center gap-1"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Baru
            </button>
          </div>

          <div className="space-y-3">
            {detail.workflows.map((wf) => (
              <button
                key={wf.id}
                type="button"
                onClick={() => handleSelectWorkflow(wf)}
                className={`w-full text-left brutal-btn p-4 ${
                  wf.id === selectedId ? "bg-[#D8B4FE]" : "bg-[#FFFFFF]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-display font-bold text-base">
                    {wf.name}
                  </span>
                  {wf.isDefault && (
                    <span className="border-[1.5px] border-[#111111] bg-[#FFE500] px-2 py-0.5 font-mono text-[10px] font-bold">
                      DEFAULT
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px] font-bold mt-2">
                  <span className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-2 py-0.5">
                    branch: {wf.triggerBranch}
                  </span>
                  {wf.flutterConfig.flavor && (
                    <span className="bg-[#FFFFFF] border-[1.5px] border-[#111111] px-2 py-0.5">
                      flavor: {wf.flutterConfig.flavor}
                    </span>
                  )}
                  {wf.androidConfig.enabled && (
                    <span className="bg-[#42E695] border-[1.5px] border-[#111111] px-2 py-0.5">
                      ANDROID:{wf.androidConfig.playTrack}
                    </span>
                  )}
                  {wf.iosConfig.enabled && (
                    <span className="bg-[#4CC9F0] border-[1.5px] border-[#111111] px-2 py-0.5">
                      IOS:{wf.iosConfig.distributionTarget}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Complex Flutter + Android + iOS Workflow Editor */}
        {draft && (
          <div className="xl:col-span-8 space-y-6">
            {/* General & Triggers */}
            <div className="brutal-box bg-[#FFFFFF] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-[2.5px] border-[#111111] pb-3">
                <h3 className="font-display text-xl font-bold flex items-center gap-2">
                  <Sliders className="w-5 h-5 stroke-[2.5]" />
                  Konfigurasi Detail Workflow
                </h3>
                <div className="flex items-center gap-2">
                  {detail.workflows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(draft.id)}
                      className="brutal-btn bg-[#FF5C5C] text-white px-3 py-2 text-xs font-bold flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="brutal-btn bg-[#FFE500] px-4 py-2 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? "Menyimpan..." : "Simpan Workflow"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Nama Workflow
                  </label>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="brutal-input w-full px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Trigger Branch
                  </label>
                  <input
                    value={draft.triggerBranch}
                    onChange={(e) =>
                      setDraft({ ...draft, triggerBranch: e.target.value })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono text-xs font-bold uppercase mb-1">
                  Deskripsi
                </label>
                <input
                  value={draft.description}
                  onChange={(e) =>
                    setDraft({ ...draft, description: e.target.value })
                  }
                  className="brutal-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-xs font-bold">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.isDefault}
                    onChange={(e) =>
                      setDraft({ ...draft, isDefault: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#111111]"
                  />
                  Jadikan Default Workflow
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.autoTriggerOnPush}
                    onChange={(e) =>
                      setDraft({ ...draft, autoTriggerOnPush: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#111111]"
                  />
                  Auto-trigger saat Git Push
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.autoTriggerOnTag}
                    onChange={(e) =>
                      setDraft({ ...draft, autoTriggerOnTag: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#111111]"
                  />
                  Auto-trigger saat Git Tag ({draft.tagPattern || "v*"})
                </label>
              </div>
            </div>

            {/* Flutter SDK & Build Flags */}
            <div className="brutal-box bg-[#FFFFFF] p-6 space-y-4">
              <div className="inline-block bg-[#D8B4FE] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
                FLUTTER BUILD ENGINE &amp; FLAVORS
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Flutter Version
                  </label>
                  <input
                    value={draft.flutterConfig.flutterVersion}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        flutterConfig: {
                          ...draft.flutterConfig,
                          flutterVersion: e.target.value,
                        },
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Flavor
                  </label>
                  <input
                    value={draft.flutterConfig.flavor}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        flutterConfig: {
                          ...draft.flutterConfig,
                          flavor: e.target.value,
                        },
                      })
                    }
                    placeholder="production / staging"
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Entrypoint (--target)
                  </label>
                  <input
                    value={draft.flutterConfig.entrypoint}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        flutterConfig: {
                          ...draft.flutterConfig,
                          entrypoint: e.target.value,
                        },
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-bold">
                {(
                  [
                    ["obfuscate", "--obfuscate + symbols"],
                    ["treeShakeIcons", "Tree-shake Icons"],
                    ["runBuildRunner", "dart build_runner"],
                    ["runGenL10n", "flutter gen-l10n"],
                    ["runFlutterAnalyze", "flutter analyze"],
                    ["runFlutterTest", "flutter test"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="border-[2px] border-[#111111] bg-[#FAF6EE] p-2.5 flex items-center gap-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={draft.flutterConfig[key]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          flutterConfig: {
                            ...draft.flutterConfig,
                            [key]: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Pre-Build Shell Hook
                  </label>
                  <input
                    value={draft.flutterConfig.preBuildScript}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        flutterConfig: {
                          ...draft.flutterConfig,
                          preBuildScript: e.target.value,
                        },
                      })
                    }
                    placeholder="echo 'Custom pre-build hook'"
                    className="brutal-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Additional Flutter Build Args
                  </label>
                  <input
                    value={draft.flutterConfig.additionalBuildArgs}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        flutterConfig: {
                          ...draft.flutterConfig,
                          additionalBuildArgs: e.target.value,
                        },
                      })
                    }
                    placeholder="--no-deferred-components"
                    className="brutal-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Android & iOS Store Specifics */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Android */}
              <div className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="bg-[#42E695] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
                    ANDROID PLAY STORE
                  </span>
                  <label className="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.androidConfig.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          androidConfig: {
                            ...draft.androidConfig,
                            enabled: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Aktif
                  </label>
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Output Format
                  </label>
                  <select
                    value={draft.androidConfig.outputFormat}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        androidConfig: {
                          ...draft.androidConfig,
                          outputFormat: e.target.value as "aab" | "apk" | "both",
                        },
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-xs font-bold"
                  >
                    <option value="aab">Android App Bundle (.aab — Wajib Play Store)</option>
                    <option value="apk">APK (.apk — Direct Install)</option>
                    <option value="both">Keduanya (.aab + .apk)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Default Play Track
                    </label>
                    <select
                      value={draft.androidConfig.playTrack}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          androidConfig: {
                            ...draft.androidConfig,
                            playTrack: e.target.value as Workflow["androidConfig"]["playTrack"],
                          },
                        })
                      }
                      className="brutal-input w-full px-2.5 py-2 text-xs font-bold"
                    >
                      <option value="internal">Internal</option>
                      <option value="alpha">Alpha</option>
                      <option value="beta">Beta</option>
                      <option value="production">Production</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Rollout (%)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={draft.androidConfig.rolloutPercentage}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          androidConfig: {
                            ...draft.androidConfig,
                            rolloutPercentage: Number(e.target.value) || 100,
                          },
                        })
                      }
                      className="brutal-input w-full px-2.5 py-2 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* iOS */}
              <div className="brutal-box bg-[#FFFFFF] p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="bg-[#4CC9F0] border-[2px] border-[#111111] px-2.5 py-0.5 font-mono text-xs font-bold uppercase">
                    APPLE APP STORE / IOS
                  </span>
                  <label className="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.iosConfig.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          iosConfig: {
                            ...draft.iosConfig,
                            enabled: e.target.checked,
                          },
                        })
                      }
                      className="w-4 h-4 accent-[#111111]"
                    />
                    Aktif
                  </label>
                </div>

                <div>
                  <label className="block font-mono text-xs font-bold uppercase mb-1">
                    Distribusi Target
                  </label>
                  <select
                    value={draft.iosConfig.distributionTarget}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        iosConfig: {
                          ...draft.iosConfig,
                          distributionTarget: e.target.value as Workflow["iosConfig"]["distributionTarget"],
                        },
                      })
                    }
                    className="brutal-input w-full px-3 py-2 text-xs font-bold"
                  >
                    <option value="testflight_internal">TestFlight Internal</option>
                    <option value="testflight_external">TestFlight External Beta</option>
                    <option value="app_store_review">App Store Production Review</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Xcode Version
                    </label>
                    <input
                      value={draft.iosConfig.xcodeVersion}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          iosConfig: {
                            ...draft.iosConfig,
                            xcodeVersion: e.target.value,
                          },
                        })
                      }
                      className="brutal-input w-full px-2.5 py-2 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-xs font-bold uppercase mb-1">
                      Export Method
                    </label>
                    <select
                      value={draft.iosConfig.exportMethod}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          iosConfig: {
                            ...draft.iosConfig,
                            exportMethod: e.target.value as Workflow["iosConfig"]["exportMethod"],
                          },
                        })
                      }
                      className="brutal-input w-full px-2.5 py-2 text-xs font-bold"
                    >
                      <option value="app-store-connect">app-store-connect</option>
                      <option value="ad-hoc">ad-hoc</option>
                      <option value="enterprise">enterprise</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.iosConfig.phasedRelease}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        iosConfig: {
                          ...draft.iosConfig,
                          phasedRelease: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-[#111111]"
                  />
                  Aktifkan Apple 7-Day Phased Release
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
