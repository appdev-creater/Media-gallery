import React, { useEffect, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  CheckSquare,
  ChevronRight,
  Delete,
  Download,
  Info,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  Moon,
  MoreVertical,
  Share2,
  ShieldCheck,
  Smartphone,
  Square,
  Sun,
  Trash2,
  Unlock,
} from "lucide-react";
import { MediaItem, ViewLayoutMode } from "../types/gallery";
import {
  getVaultPinHash,
  setVaultPinHash,
  verifyVaultPin,
} from "../lib/offlineDb";
import { MediaThumb } from "./MediaThumb";
import { PWAInstallButton } from "./PWAInstallButton";
import { isAndroidNativeApp } from "../lib/androidBridge";
import { MobileBottomSheet, MobileMenuPageView } from "./MobileBottomSheet";
import { pushBackHandler } from "../lib/backRegistry";

interface VaultViewProps {
  vaultedItems: MediaItem[];
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onOpenViewer: (item: MediaItem) => void;
  onUnvault: (id: string) => Promise<void>;
  onOpenAndroidExport: () => void;
  onOpenDetails: (items: MediaItem[], focusRename?: boolean) => void;
  onShareItems: (items: MediaItem[]) => Promise<void>;
  onDownloadItems: (items: MediaItem[]) => Promise<void>;
  onBatchDelete: (ids: string[]) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const VaultView: React.FC<VaultViewProps> = ({
  vaultedItems,
  darkMode,
  onToggleDarkMode,
  onOpenViewer,
  onUnvault,
  onOpenAndroidExport,
  onOpenDetails,
  onShareItems,
  onDownloadItems,
  onBatchDelete,
}) => {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [viewMode, setViewMode] = useState<ViewLayoutMode>("grid");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [mobileMenuPage, setMobileMenuPage] = useState<"root" | "view">("root");
  const [pinInput, setPinInput] = useState("");
  const [confirmPinInput, setConfirmPinInput] = useState("");
  const [setupStep, setSetupStep] = useState<"enter" | "confirm">("enter");
  const [error, setError] = useState<string | null>(null);
  const isNativeAndroid = isAndroidNativeApp();

  const selectedItems = vaultedItems.filter((item) => selectedIds.includes(item.id));
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  useEffect(() => {
    getVaultPinHash().then((h) => setHasPin(Boolean(h)));
  }, []);

  useEffect(() => {
    if (!selectionMode) return;
    return pushBackHandler(() => {
      setSelectionMode(false);
      setSelectedIds([]);
      return true;
    });
  }, [selectionMode]);

  useEffect(() => {
    if (!showMobileMenu || mobileMenuPage === "root") return;
    return pushBackHandler(() => {
      setMobileMenuPage("root");
      return true;
    });
  }, [showMobileMenu, mobileMenuPage]);

  const appendDigit = (d: string) => {
    setError(null);
    if (setupStep === "enter" && pinInput.length < 6) {
      setPinInput((p) => p + d);
    } else if (setupStep === "confirm" && confirmPinInput.length < 6) {
      setConfirmPinInput((p) => p + d);
    }
  };

  const handleBackspace = () => {
    setError(null);
    if (setupStep === "enter") {
      setPinInput((p) => p.slice(0, -1));
    } else {
      setConfirmPinInput((p) => p.slice(0, -1));
    }
  };

  const handleSubmitPin = async () => {
    if (hasPin === false) {
      if (setupStep === "enter") {
        if (pinInput.length < 4) {
          setError("Enter a 4 to 6 digit PIN.");
          return;
        }
        setSetupStep("confirm");
        return;
      }
      if (confirmPinInput !== pinInput) {
        setError("PINs do not match. Try again.");
        setConfirmPinInput("");
        return;
      }
      await setVaultPinHash(pinInput);
      setHasPin(true);
      setUnlocked(true);
      setPinInput("");
      setConfirmPinInput("");
      setSetupStep("enter");
      return;
    }

    const valid = await verifyVaultPin(pinInput);
    if (!valid) {
      setError("Incorrect PIN. Try again.");
      setPinInput("");
      return;
    }
    setUnlocked(true);
    setPinInput("");
  };

  const activeDots = setupStep === "enter" ? pinInput : confirmPinInput;

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md py-8">
        <div className="rounded-3xl border border-black/10 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-[#111216] md:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]">
            <Lock className="h-6 w-6" />
          </div>

          <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-white">
            {hasPin === false ? "Set Private Vault PIN" : "Private Vault Locked"}
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {hasPin === false
              ? setupStep === "enter"
                ? "Create a 4–6 digit PIN stored via local SHA-256 digest."
                : "Confirm your new Vault PIN."
              : `${vaultedItems.length} hidden items in Private Vault.`}
          </p>

          {/* PIN Dots */}
          <div className="mt-6 flex items-center justify-center gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition-all ${
                  idx < activeDots.length
                    ? "border-[#2563EB] bg-[#2563EB]"
                    : "border-zinc-300 dark:border-zinc-700"
                }`}
              />
            ))}
          </div>

          {error && <p className="mt-3 text-xs font-medium text-rose-500">{error}</p>}

          {/* Tactile Keypad */}
          <div className="mt-6 grid grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => appendDigit(num)}
                className="flex h-12 items-center justify-center rounded-xl border border-black/10 bg-zinc-50 text-base font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 active:scale-95 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white dark:hover:bg-[#232733]"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={handleBackspace}
              className="flex h-12 items-center justify-center rounded-xl border border-black/10 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#1A1D24] dark:text-zinc-300"
              aria-label="Backspace"
            >
              <Delete className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => appendDigit("0")}
              className="flex h-12 items-center justify-center rounded-xl border border-black/10 bg-zinc-50 text-base font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 active:scale-95 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white dark:hover:bg-[#232733]"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleSubmitPin}
              className="flex h-12 items-center justify-center rounded-xl bg-[#2563EB] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              {hasPin === false && setupStep === "enter" ? "Next" : "Unlock"}
            </button>
          </div>
        </div>

        {!isNativeAndroid && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenAndroidExport}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-300 dark:hover:bg-white/10"
            >
              <Smartphone className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Export Android 7.0+ (API 24) Kotlin Source</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-black/10 pb-3 dark:border-white/10 md:pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-500 md:text-xs">
            <ShieldCheck className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>Vault Unlocked</span>
          </div>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-zinc-900 dark:text-white md:mt-1 md:text-2xl">
            Private Vault
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400 md:text-xs">
            {vaultedItems.length} hidden items
          </p>
        </div>

        {/* Mobile Actions */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          <button
            type="button"
            onClick={() => {
              setSelectionMode((m) => !m);
              setSelectedIds([]);
            }}
            className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              selectionMode
                ? "border-[#2563EB] bg-[#2563EB] text-white"
                : "border-black/10 bg-white text-zinc-900 dark:border-white/10 dark:bg-[#14161D] dark:text-white"
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>{selectionMode ? "Done" : "Select"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuPage("root");
              setShowMobileMenu(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-zinc-800 transition-colors active:scale-95 dark:border-white/10 dark:bg-[#14161D] dark:text-zinc-100"
            aria-label="Vault options menu"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden flex-wrap items-center gap-2 shrink-0 md:flex">
          <div
            className="flex h-11 items-center rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#111216]"
            role="group"
            aria-label="Vault layout mode"
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-[#2563EB] text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              }`}
              title="Grid view"
              aria-label="Vault grid view"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                viewMode === "list"
                  ? "bg-[#2563EB] text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              }`}
              title="List view"
              aria-label="Vault list view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectionMode((m) => !m);
              setSelectedIds([]);
            }}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectionMode
                ? "border-[#2563EB] bg-[#2563EB] text-white"
                : "border-black/10 bg-white text-zinc-900 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-white dark:hover:bg-white/10"
            }`}
          >
            <CheckSquare className="h-4 w-4" />
            <span>{selectionMode ? "Done" : "Select"}</span>
          </button>

          <PWAInstallButton />

          {!isNativeAndroid && (
            <button
              type="button"
              onClick={onOpenAndroidExport}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-white dark:hover:bg-white/10 whitespace-nowrap"
            >
              <Smartphone className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Android 7+ Kotlin Export</span>
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              setHasPin(false);
              setUnlocked(false);
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-white dark:hover:bg-white/10 whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4" />
            <span>Change PIN</span>
          </button>

          <button
            type="button"
            onClick={() => setUnlocked(false)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950 whitespace-nowrap"
          >
            <Lock className="h-4 w-4" />
            <span>Lock Vault</span>
          </button>
        </div>
      </div>

      {selectionMode && vaultedItems.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-[#2563EB]/40 bg-[#2563EB]/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular">{selectedItems.length} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(vaultedItems.map((i) => i.id))}
                className="text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                Select All
              </button>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-zinc-500 hover:underline dark:text-zinc-400"
                >
                  Clear
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectionMode(false);
                setSelectedIds([]);
              }}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
            >
              Done
            </button>
          </div>

          {selectedItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenDetails(selectedItems, false)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white"
              >
                <Info className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Detail</span>
              </button>
              <button
                type="button"
                onClick={() => onShareItems(selectedItems)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadItems(selectedItems)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white"
              >
                {selectedItems.length > 1 ? (
                  <Archive className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{selectedItems.length > 1 ? "Save ZIP" : "Save"}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  for (const item of selectedItems) {
                    await onUnvault(item.id);
                  }
                  setSelectedIds([]);
                  setSelectionMode(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white"
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>Restore</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onBatchDelete(selectedItems.map((i) => i.id));
                  setSelectedIds([]);
                  setSelectionMode(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      )}

      {vaultedItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 py-16 text-center dark:border-white/15">
          <Lock className="h-8 w-8 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Your Private Vault is empty
          </p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            Open any photo or video and tap Vault, or use batch Select in Photos to hide private media here.
          </p>
        </div>
      ) : viewMode === "list" ? (
        <div className="divide-y divide-black/10 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111216]">
          {vaultedItems.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`flex items-center gap-3 px-3 py-2.5 transition-colors sm:px-4 ${
                  isSelected
                    ? "bg-[#2563EB]/10"
                    : "hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                }`}
              >
                {selectionMode && (
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200"
                    aria-label={isSelected ? "Deselect item" : "Select item"}
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    selectionMode ? toggleSelect(item.id) : onOpenViewer(item)
                  }
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus:outline-none"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-black">
                    <MediaThumb item={item} compact />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {item.title}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                      {item.type === "audio" || item.type === "file" || item.isPreviewable === false
                        ? (item.fileExtension || item.type).toUpperCase()
                        : `${item.width}×${item.height}`}{" "}
                      · {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onUnvault(item.id)}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-black/10 px-3 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Restore</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:gap-2 lg:grid-cols-5">
          {vaultedItems.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`group relative overflow-hidden rounded-md bg-zinc-950 ${
                  isSelected ? "ring-2 ring-[#2563EB] ring-offset-1 ring-offset-black" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    selectionMode ? toggleSelect(item.id) : onOpenViewer(item)
                  }
                  className="block w-full text-left"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-black">
                    <MediaThumb item={item} hoverZoom showDurationBadge />
                  </div>
                </button>

                {selectionMode ? (
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="absolute left-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-md bg-black/65 text-white backdrop-blur-sm"
                    aria-label={isSelected ? "Deselect item" : "Select item"}
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-[#60A5FA]" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUnvault(item.id)}
                    className="absolute right-1.5 top-1.5 flex h-8 items-center gap-1 rounded-md bg-black/65 px-2 text-[11px] font-medium text-white backdrop-blur-sm hover:bg-black/85"
                  >
                    <Unlock className="h-3 w-3" />
                    <span className="hidden sm:inline">Restore</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Native Mobile Overflow List Menu Sheet */}
      <MobileBottomSheet
        open={showMobileMenu}
        onClose={() => {
          setShowMobileMenu(false);
          setMobileMenuPage("root");
        }}
        ariaLabel="Vault menu"
      >
        <MobileMenuPageView
          pageKey={mobileMenuPage}
          direction={mobileMenuPage === "view" ? 1 : -1}
        >
          {mobileMenuPage === "root" ? (
            <div className="space-y-3">
              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                <button
                  type="button"
                  onClick={() => setMobileMenuPage("view")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <LayoutGrid className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>View</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{viewMode === "grid" ? "Grid" : "List"}</span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMenu(false);
                    setHasPin(false);
                    setUnlocked(false);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <KeyRound className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>Change PIN</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMenu(false);
                    setUnlocked(false);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-[#2563EB] dark:text-[#60A5FA]">
                    <Lock className="h-[18px] w-[18px]" />
                    <span>Lock Vault</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>
              </div>

              {onToggleDarkMode && (
                <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1B1D24]">
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                  >
                    <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                      {darkMode ? (
                        <Moon className="h-[18px] w-[18px] text-zinc-400" />
                      ) : (
                        <Sun className="h-[18px] w-[18px] text-amber-500" />
                      )}
                      <span>Dark Theme</span>
                    </span>
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        darkMode ? "bg-[#2563EB]" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          darkMode ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => setMobileMenuPage("root")}
                  className="flex h-9 items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Menu</span>
                </button>
                <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Vault Layout
                </span>
                <span className="w-12" />
              </div>

              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                {(
                  [
                    { id: "grid", label: "Grid View" },
                    { id: "list", label: "List View" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setViewMode(opt.id);
                      setShowMobileMenu(false);
                      setMobileMenuPage("root");
                    }}
                    className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                  >
                    <span>{opt.label}</span>
                    {viewMode === opt.id && (
                      <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </MobileMenuPageView>
      </MobileBottomSheet>
    </div>
  );
};
