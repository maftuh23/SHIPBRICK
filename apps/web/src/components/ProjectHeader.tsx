"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  FileCode2,
  GitBranch,
  KeyRound,
  Layers,
  Rocket,
  Sliders,
  Terminal,
} from "lucide-react";
import type { ProjectSummary } from "@/lib/types";
import { useI18n } from "@/lib/i18n";

interface ProjectHeaderProps {
  project: ProjectSummary;
}

export function ProjectHeader({ project }: ProjectHeaderProps) {
  const pathname = usePathname();
  const { t } = useI18n();
  const base = `/projects/${project.id}`;

  const tabs = [
    {
      href: `${base}/publish`,
      label: t("Publish Step-by-Step", "Step-by-Step Publish"),
      icon: Rocket,
      accent: "bg-[#FFE500]",
      active: pathname.startsWith(`${base}/publish`),
    },
    {
      href: base,
      label: t("Ringkasan & GitLab", "Overview & GitLab"),
      icon: Layers,
      accent: "bg-[#4CC9F0]",
      active: pathname === base,
    },
    {
      href: `${base}/workflows`,
      label: t("Workflow & Flavor", "Workflows & Flavors"),
      icon: Sliders,
      accent: "bg-[#D8B4FE]",
      active: pathname.startsWith(`${base}/workflows`),
    },
    {
      href: `${base}/signing`,
      label: "Signing Vault",
      icon: KeyRound,
      accent: "bg-[#42E695]",
      active: pathname.startsWith(`${base}/signing`),
    },
    {
      href: `${base}/pipelines`,
      label: t("Pipeline & Logs", "Pipelines & Logs"),
      icon: Terminal,
      accent: "bg-[#FF9F1C]",
      active: pathname.startsWith(`${base}/pipelines`),
    },
    {
      href: `${base}/config`,
      label: "YAML & Fastlane",
      icon: FileCode2,
      accent: "bg-[#FDBA74]",
      active: pathname.startsWith(`${base}/config`),
    },
  ];

  return (
    <div className="mb-7 space-y-4">
      {/* Breadcrumb + Top Identity Strip */}
      <div className="brutal-box p-5 bg-[#FFFFFF]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#4B4842] hover:text-[#111111]"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[2.5]" />
              {t("Kembali ke Semua Project", "Back to All Projects")}
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111111]">
                {project.name}
              </h1>
              <span
                className={`brutal-badge px-2.5 py-0.5 font-mono text-xs font-bold ${
                  project.projectType === "kotlin"
                    ? "bg-[#D8B4FE]"
                    : project.projectType === "java"
                      ? "bg-[#FF9F1C]"
                      : "bg-[#4CC9F0]"
                }`}
              >
                {project.projectType === "kotlin"
                  ? project.flutterVersion.toUpperCase().startsWith("KOTLIN")
                    ? project.flutterVersion.toUpperCase()
                    : `KOTLIN · ${project.flutterVersion}`
                  : project.projectType === "java"
                    ? `JAVA · ${project.flutterVersion}`
                    : `FLUTTER ${project.flutterVersion}`}
              </span>
              <span className="brutal-badge bg-[#FFE500] px-2.5 py-0.5 font-mono text-xs font-bold">
                v{project.currentVersionName} (+{project.lastBuildNumber})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[#4B4842]">
              {(project.targetPlatforms?.includes("android") ?? true) && (
                <span>
                  ANDROID:{" "}
                  <strong className="text-[#111111]">
                    {project.androidPackageName || "—"}
                  </strong>
                </span>
              )}
              {(project.targetPlatforms?.includes("ios") ?? true) && (
                <span>
                  IOS:{" "}
                  <strong className="text-[#111111]">
                    {project.iosBundleId || "—"}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5" />
                <strong className="text-[#111111]">{project.gitlabDefaultBranch}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`brutal-badge px-3 py-1.5 font-mono text-xs font-bold ${
                project.gitlabConnected
                  ? "bg-[#42E695]"
                  : "bg-[#F1EADC]"
              }`}
            >
              {project.gitProvider === "github"
                ? project.gitlabConnected
                  ? t("GITHUB: TERHUBUNG", "GITHUB: CONNECTED")
                  : t("GITHUB: MODE LOKAL / SIMULASI", "GITHUB: LOCAL / SIMULATION")
                : project.gitlabConnected
                  ? t("GITLAB: TERHUBUNG", "GITLAB: CONNECTED")
                  : t("GITLAB: MODE LOKAL / SIMULASI", "GITLAB: LOCAL / SIMULATION")}
            </span>
            {!pathname.startsWith(`${base}/publish`) && (
              <Link
                href={`${base}/publish`}
                id="header-launch-wizard-btn"
                className="brutal-btn bg-[#FFE500] px-4 py-2 text-sm font-bold flex items-center gap-2"
              >
                <Rocket className="w-4 h-4 stroke-[2.5]" />
                {t("Mulai Publish Step-by-Step", "Start Step-by-Step Publish")}
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Horizontal Tactile Workspace Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`brutal-btn px-3.5 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 ${
                tab.active
                  ? `${tab.accent} text-[#111111] -translate-y-0.5`
                  : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F1EADC]"
              }`}
            >
              <Icon className="w-4 h-4 stroke-[2.5]" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
