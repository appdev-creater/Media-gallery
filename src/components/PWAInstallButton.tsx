import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { isAndroidNativeApp } from "../lib/androidBridge";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isAndroidNativeApp() || isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-xl bg-[#2563EB] font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap ${
          compact ? "h-9 px-3 text-xs" : "min-h-[44px] px-4 text-xs"
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex items-center gap-1.5 rounded-xl border border-black/10 bg-white font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap ${
          compact ? "h-9 px-3 text-xs" : "min-h-[44px] px-4 text-xs"
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
        <span>{isIOS ? "Install on iOS" : "Install on Phone"}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Install Kroma Vault on Phone"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#111318] dark:text-white"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Install Kroma Vault on Phone</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <li>1. Open this app in Safari on your iPhone or iPad.</li>
                <li>2. Tap the Share button in the browser toolbar.</li>
                <li>3. Scroll down and tap Add to Home Screen.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <li>1. Open the Shared App URL in Chrome or Edge on your Android phone (outside the preview iframe).</li>
                <li>2. Tap the browser menu (three dots) and choose Install app or Add to Home screen.</li>
                <li>3. Launch Kroma Vault from your home screen in standalone full-screen mode with offline support.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 h-10 w-full rounded-xl bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
