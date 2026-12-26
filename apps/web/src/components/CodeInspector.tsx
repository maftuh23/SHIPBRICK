"use client";

import React, { useState } from "react";
import { Check, Copy, Download, FileCode2 } from "lucide-react";
import type { GeneratedFile } from "@/lib/types";

interface CodeInspectorProps {
  files: GeneratedFile[];
}

export function CodeInspector({ files }: CodeInspectorProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  if (files.length === 0) {
    return (
      <div className="brutal-box p-6 bg-[#FFFFFF] text-sm font-semibold">
        Belum ada file CI/CD yang digenerate.
      </div>
    );
  }

  const current = files[Math.min(activeIdx, files.length - 1)];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(current.content);
    setCopiedPath(current.path);
    setTimeout(() => setCopiedPath(null), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([current.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = current.path.split("/").pop() || "config.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="border-[3px] border-[#111111] shadow-[6px_6px_0px_#111111] bg-[#FFFFFF] overflow-hidden">
      {/* File Tabs */}
      <div className="flex flex-wrap gap-1.5 p-3 bg-[#F1EADC] border-b-[2.5px] border-[#111111]">
        {files.map((file, idx) => (
          <button
            key={file.path}
            type="button"
            onClick={() => setActiveIdx(idx)}
            className={`px-3 py-1.5 border-[2px] border-[#111111] font-mono text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              idx === activeIdx
                ? "bg-[#FFE500] shadow-[2px_2px_0px_#111111] -translate-y-0.5"
                : "bg-[#FFFFFF] hover:bg-[#FAF6EE]"
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            {file.path}
          </button>
        ))}
      </div>

      {/* File Description + Actions */}
      <div className="px-4 py-3 bg-[#FAF6EE] border-b-[2.5px] border-[#111111] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[#111111]">
          {current.description}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="brutal-btn bg-[#FFFFFF] px-3 py-1 text-xs font-bold flex items-center gap-1.5"
          >
            {copiedPath === current.path ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                Tersalin!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="brutal-btn bg-[#42E695] px-3 py-1 text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>

      {/* Syntax-clean Monospace Code Panel */}
      <div className="bg-[#141414] text-[#F4F4EE] p-4 overflow-x-auto max-h-[520px] overflow-y-auto">
        <pre className="font-mono text-xs leading-6 whitespace-pre">
          {current.content}
        </pre>
      </div>
    </div>
  );
}
