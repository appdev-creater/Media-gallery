import React, { useState } from "react";
import { Download, FileCode2, X } from "lucide-react";
import {
  ANDROID_NATIVE_FILES,
  exportAndroidKotlinProjectZip,
} from "../lib/androidSourceExporter";
import { PWAInstallButton } from "./PWAInstallButton";

interface AndroidExportModalProps {
  onClose: () => void;
}

export const AndroidExportModal: React.FC<AndroidExportModalProps> = ({
  onClose,
}) => {
  const [selectedPath, setSelectedPath] = useState(ANDROID_NATIVE_FILES[0].path);
  const [downloading, setDownloading] = useState(false);

  const activeFile =
    ANDROID_NATIVE_FILES.find((f) => f.path === selectedPath) ??
    ANDROID_NATIVE_FILES[0];

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await exportAndroidKotlinProjectZip();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Android 7+ Native Kotlin Source"
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111318] text-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">
              Android 7.0+ (API 24+) Native Kotlin Architecture
            </h2>
            <p className="truncate text-xs text-zinc-400">
              Pure Kotlin implementation for Android 7 Nougat through Android 15 · Room · Keystore AES-GCM · 65% Cutout
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{downloading ? "Packaging..." : "Download Kotlin Source (.zip)"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
          <aside className="w-full shrink-0 border-b border-white/10 bg-[#0C0E12] p-3 md:w-72 md:border-b-0 md:border-r overflow-y-auto">
            <div className="space-y-1">
              {ANDROID_NATIVE_FILES.map((file) => {
                const active = file.path === activeFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? "bg-[#2563EB]/20 text-white"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                    }`}
                  >
                    <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">{file.title}</div>
                      <div className="truncate font-mono-tabular text-[11px] text-zinc-500">
                        {file.path.split("/").pop()}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="flex flex-1 flex-col overflow-hidden bg-[#08090C]">
            <div className="border-b border-white/10 px-5 py-3 text-xs text-zinc-300">
              <span className="font-mono-tabular text-zinc-400">{activeFile.path}</span>
              {" — "}
              <span>{activeFile.summary}</span>
            </div>
            <pre className="flex-1 overflow-auto p-5 font-mono-tabular text-xs leading-relaxed text-zinc-200">
              <code>{activeFile.code}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
