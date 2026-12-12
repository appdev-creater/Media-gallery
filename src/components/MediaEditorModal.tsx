import React, { useMemo, useState } from "react";
import {
  Check,
  Crop,
  Download,
  Eye,
  FlipHorizontal,
  Palette,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { DEFAULT_EDITS, MediaEdits, MediaItem } from "../types/gallery";
import {
  FILTER_PRESETS,
  buildCssFilterString,
  renderEditedImage,
} from "../lib/imageProcessor";

interface MediaEditorModalProps {
  item: MediaItem;
  onClose: () => void;
  onSaveCopy: (editedDataUrl: string, width: number, height: number, edits: MediaEdits) => Promise<void>;
  onOverwrite: (id: string, editedDataUrl: string, width: number, height: number, edits: MediaEdits) => Promise<void>;
}

type EditorTab = "filters" | "adjust" | "effects" | "crop";

const ADJUST_CONTROLS = [
  { key: "exposure", label: "Exposure", min: -50, max: 50 },
  { key: "brightness", label: "Brightness", min: -60, max: 60 },
  { key: "contrast", label: "Contrast", min: -60, max: 60 },
  { key: "saturation", label: "Saturation", min: -100, max: 100 },
  { key: "warmth", label: "Warmth", min: -60, max: 60 },
  { key: "sharpness", label: "Sharpness", min: 0, max: 100 },
] as const;

const EFFECT_CONTROLS = [
  { key: "vignette", label: "Vignette", min: 0, max: 100 },
  { key: "grain", label: "Film Grain", min: 0, max: 100 },
  { key: "blur", label: "Soft Blur", min: 0, max: 15 },
] as const;

const CROP_RATIOS: Array<{ id: string; label: string; ratio: number | null }> = [
  { id: "full", label: "Full", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

export const MediaEditorModal: React.FC<MediaEditorModalProps> = ({
  item,
  onClose,
  onSaveCopy,
  onOverwrite,
}) => {
  const [edits, setEdits] = useState<MediaEdits>(() => ({
    ...DEFAULT_EDITS,
    ...(item.edits || {}),
  }));
  const [activeTab, setActiveTab] = useState<EditorTab>("filters");
  const [activeAdjustKey, setActiveAdjustKey] = useState<(typeof ADJUST_CONTROLS)[number]["key"]>("exposure");
  const [activeEffectTool, setActiveEffectTool] = useState<"vignette" | "grain" | "blur" | "tint">("vignette");
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showMobileSaveSheet, setShowMobileSaveSheet] = useState(false);
  const [cropPreset, setCropPreset] = useState("full");

  const updateEdit = <K extends keyof MediaEdits>(key: K, value: MediaEdits[K]) => {
    setEdits((prev) => ({ ...prev, [key]: value }));
  };

  const applyCropPreset = (presetId: string, ratio: number | null) => {
    setCropPreset(presetId);
    if (!ratio) {
      updateEdit("crop", undefined);
      return;
    }
    const imgAspect = item.width / Math.max(1, item.height);
    if (imgAspect > ratio) {
      const w = ratio / imgAspect;
      updateEdit("crop", { x: (1 - w) / 2, y: 0, width: w, height: 1 });
    } else {
      const h = imgAspect / ratio;
      updateEdit("crop", { x: 0, y: (1 - h) / 2, width: 1, height: h });
    }
  };

  const cssFilter = useMemo(
    () => (compareOriginal ? "none" : buildCssFilterString(edits)),
    [compareOriginal, edits]
  );

  const previewTransform = useMemo(() => {
    if (compareOriginal) return "none";
    const scaleX = edits.flipH ? -1 : 1;
    const totalRot = edits.rotation + edits.straighten;
    const straightenScale =
      edits.straighten !== 0
        ? 1 + Math.abs(Math.sin((edits.straighten * Math.PI) / 180)) * 0.35
        : 1;
    return `rotate(${totalRot}deg) scale(${scaleX * straightenScale}, ${straightenScale})`;
  }, [compareOriginal, edits.flipH, edits.rotation, edits.straighten]);

  const duotoneOverlayColor = useMemo(() => {
    if (compareOriginal || edits.duotoneTint === "none") return "transparent";
    const map: Record<string, string> = {
      amber: "rgba(245, 158, 11, 0.22)",
      cobalt: "rgba(59, 130, 246, 0.22)",
      crimson: "rgba(225, 29, 72, 0.20)",
      emerald: "rgba(16, 185, 129, 0.20)",
    };
    return map[edits.duotoneTint] ?? "transparent";
  }, [compareOriginal, edits.duotoneTint]);

  const handleSave = async (mode: "copy" | "overwrite" | "download") => {
    setSaving(true);
    try {
      const rendered = await renderEditedImage(item.src, edits);
      if (mode === "download") {
        const a = document.createElement("a");
        a.href = rendered.dataUrl;
        a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_edited.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setShowMobileSaveSheet(false);
      } else if (mode === "copy") {
        await onSaveCopy(rendered.dataUrl, rendered.width, rendered.height, edits);
        onClose();
      } else {
        await onOverwrite(item.id, rendered.dataUrl, rendered.width, rendered.height, edits);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const activeAdjustCtrl =
    ADJUST_CONTROLS.find((c) => c.key === activeAdjustKey) ?? ADJUST_CONTROLS[0];
  const activeEffectCtrl =
    EFFECT_CONTROLS.find((c) => c.key === activeEffectTool) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#000000] text-[#F3F4F6]"
      role="dialog"
      aria-modal="true"
      aria-label="Photo Editor"
    >
      {/* Top Bar: Mobile-First Clean Header + Desktop Full Actions */}
      <header className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#08090C] px-3 pb-2.5 pt-[calc(env(safe-area-inset-top)+0.6rem)] md:px-6 md:py-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-200 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close editor"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white">Edit</h2>
            <p className="hidden md:block truncate text-xs text-zinc-400">{item.title}</p>
          </div>
        </div>

        {/* Mobile Actions: Compare, Reset, Save */}
        <div className="flex items-center gap-1.5 lg:hidden">
          <button
            type="button"
            onMouseDown={() => setCompareOriginal(true)}
            onMouseUp={() => setCompareOriginal(false)}
            onMouseLeave={() => setCompareOriginal(false)}
            onTouchStart={() => setCompareOriginal(true)}
            onTouchEnd={() => setCompareOriginal(false)}
            onTouchCancel={() => setCompareOriginal(false)}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              compareOriginal ? "bg-[#2563EB] text-white" : "text-zinc-300 hover:bg-white/10"
            }`}
            aria-label="Hold to compare original"
          >
            <Eye className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEdits({ ...DEFAULT_EDITS });
              setCropPreset("full");
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/10"
            aria-label="Reset edits"
          >
            <Undo2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => setShowMobileSaveSheet(true)}
            className="flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Save"}</span>
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onMouseDown={() => setCompareOriginal(true)}
            onMouseUp={() => setCompareOriginal(false)}
            onMouseLeave={() => setCompareOriginal(false)}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap"
          >
            Hold to Compare
          </button>

          <button
            type="button"
            onClick={() => {
              setEdits({ ...DEFAULT_EDITS });
              setCropPreset("full");
            }}
            className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10 whitespace-nowrap"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Reset
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave("download")}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export JPG
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave("overwrite")}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/10 whitespace-nowrap disabled:opacity-50"
          >
            Apply
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave("copy")}
            className="flex h-10 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Copy"}
          </button>
        </div>
      </header>

      {/* Main Split: Large Live Canvas Viewport + Responsive Controls */}
      <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Live Preview Stage */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black p-3 md:p-8">
          <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-lg">
            <img
              src={item.src}
              alt={item.title}
              referrerPolicy="no-referrer"
              style={{
                filter: cssFilter,
                transform: previewTransform,
              }}
              className="max-h-full lg:max-h-[76vh] max-w-full object-contain transition-transform duration-150 ease-out"
            />

            {/* Crop Frame Visual Indicator */}
            {!compareOriginal && edits.crop && (
              <div
                style={{
                  left: `${edits.crop.x * 100}%`,
                  top: `${edits.crop.y * 100}%`,
                  width: `${edits.crop.width * 100}%`,
                  height: `${edits.crop.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.58)]"
              >
                <div className="grid h-full w-full grid-cols-3 grid-rows-3">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div key={idx} className="border border-white/20" />
                  ))}
                </div>
              </div>
            )}

            {/* Duotone Overlay */}
            {duotoneOverlayColor !== "transparent" && (
              <div
                style={{ backgroundColor: duotoneOverlayColor, mixBlendMode: "soft-light" }}
                className="pointer-events-none absolute inset-0"
              />
            )}

            {/* Vignette Preview */}
            {!compareOriginal && edits.vignette > 0 && (
              <div
                style={{
                  background: `radial-gradient(circle, transparent 42%, rgba(0,0,0,${Math.min(
                    0.85,
                    (edits.vignette / 100) * 0.78
                  ).toFixed(2)}) 100%)`,
                }}
                className="pointer-events-none absolute inset-0"
              />
            )}
          </div>

          {compareOriginal && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-3.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
              Original Frame
            </div>
          )}
        </div>

        {/* MOBILE THUMB-ZONE EDITOR DECK (Compact horizontal strips + single active slider) */}
        <div className="shrink-0 border-t border-white/10 bg-[#0C0D12] pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="px-3 py-3">
            {activeTab === "filters" && (
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {FILTER_PRESETS.map((preset) => {
                  const selected = edits.filterPreset === preset.id;
                  const thumbFilter = buildCssFilterString({
                    ...DEFAULT_EDITS,
                    ...preset.patch,
                  });
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setEdits((prev) => ({
                          ...prev,
                          ...preset.patch,
                          filterPreset: preset.id,
                        }))
                      }
                      className="flex w-[72px] shrink-0 flex-col items-center gap-1.5"
                    >
                      <div
                        className={`h-[68px] w-[68px] overflow-hidden rounded-xl border-2 transition-all ${
                          selected ? "border-[#2563EB] scale-[1.02]" : "border-white/15"
                        }`}
                      >
                        <img
                          src={item.src}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          style={{ filter: thumbFilter }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span
                        className={`w-full truncate text-center text-[11px] font-medium ${
                          selected ? "text-[#60A5FA]" : "text-zinc-300"
                        }`}
                      >
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === "adjust" && (
              <div className="space-y-3">
                {/* Horizontal Adjustment Selector Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {ADJUST_CONTROLS.map((ctrl) => {
                    const active = activeAdjustKey === ctrl.key;
                    const value = edits[ctrl.key];
                    const modified = value !== 0;
                    return (
                      <button
                        key={ctrl.key}
                        type="button"
                        onClick={() => setActiveAdjustKey(ctrl.key)}
                        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "bg-[#2563EB] text-white"
                            : "bg-white/[0.08] text-zinc-300"
                        }`}
                      >
                        <span>{ctrl.label}</span>
                        {modified && (
                          <span
                            className={`font-mono-tabular text-[10px] ${
                              active ? "text-white/90" : "text-[#60A5FA]"
                            }`}
                          >
                            {value > 0 ? `+${value}` : value}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Single Spacious Active Slider */}
                <div className="rounded-2xl bg-white/[0.05] px-3.5 py-2.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-white">{activeAdjustCtrl.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-[#60A5FA]">
                        {edits[activeAdjustCtrl.key]}
                      </span>
                      {edits[activeAdjustCtrl.key] !== 0 && (
                        <button
                          type="button"
                          onClick={() => updateEdit(activeAdjustCtrl.key, 0)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-zinc-300"
                          aria-label={`Reset ${activeAdjustCtrl.label}`}
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={activeAdjustCtrl.min}
                    max={activeAdjustCtrl.max}
                    value={edits[activeAdjustCtrl.key]}
                    onChange={(e) =>
                      updateEdit(activeAdjustCtrl.key, Number(e.target.value))
                    }
                    className="h-2.5 w-full cursor-pointer accent-[#2563EB]"
                  />
                </div>
              </div>
            )}

            {activeTab === "effects" && (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {EFFECT_CONTROLS.map((ctrl) => {
                    const active = activeEffectTool === ctrl.key;
                    const value = edits[ctrl.key];
                    return (
                      <button
                        key={ctrl.key}
                        type="button"
                        onClick={() => setActiveEffectTool(ctrl.key)}
                        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "bg-[#2563EB] text-white"
                            : "bg-white/[0.08] text-zinc-300"
                        }`}
                      >
                        <span>{ctrl.label}</span>
                        {value > 0 && (
                          <span className="font-mono-tabular text-[10px] opacity-85">
                            {value}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveEffectTool("tint")}
                    className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      activeEffectTool === "tint"
                        ? "bg-[#2563EB] text-white"
                        : "bg-white/[0.08] text-zinc-300"
                    }`}
                  >
                    <span>Color Tint</span>
                  </button>
                </div>

                {activeEffectTool === "tint" ? (
                  <div className="grid grid-cols-5 gap-1.5">
                    {(["none", "amber", "cobalt", "crimson", "emerald"] as const).map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        onClick={() => updateEdit("duotoneTint", tint)}
                        className={`min-h-[42px] rounded-xl border text-xs font-medium capitalize transition-colors ${
                          edits.duotoneTint === tint
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-white/10 bg-white/[0.06] text-zinc-300"
                        }`}
                      >
                        {tint}
                      </button>
                    ))}
                  </div>
                ) : activeEffectCtrl ? (
                  <div className="rounded-2xl bg-white/[0.05] px-3.5 py-2.5">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-white">{activeEffectCtrl.label}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[#60A5FA]">
                          {edits[activeEffectCtrl.key]}
                        </span>
                        {edits[activeEffectCtrl.key] !== 0 && (
                          <button
                            type="button"
                            onClick={() => updateEdit(activeEffectCtrl.key, 0)}
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-zinc-300"
                            aria-label={`Reset ${activeEffectCtrl.label}`}
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={activeEffectCtrl.min}
                      max={activeEffectCtrl.max}
                      value={edits[activeEffectCtrl.key]}
                      onChange={(e) =>
                        updateEdit(activeEffectCtrl.key, Number(e.target.value))
                      }
                      className="h-2.5 w-full cursor-pointer accent-[#2563EB]"
                    />
                  </div>
                ) : null}
              </div>
            )}

            {activeTab === "crop" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-1 items-center gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {CROP_RATIOS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => applyCropPreset(c.id, c.ratio)}
                        className={`h-9 shrink-0 rounded-full px-3 text-xs font-medium transition-colors ${
                          cropPreset === c.id
                            ? "bg-[#2563EB] text-white"
                            : "bg-white/[0.08] text-zinc-300"
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateEdit("rotation", (edits.rotation + 90) % 360)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-zinc-200"
                      aria-label="Rotate 90 degrees"
                    >
                      <RotateCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateEdit("flipH", !edits.flipH)}
                      className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                        edits.flipH ? "bg-[#2563EB] text-white" : "bg-white/[0.08] text-zinc-200"
                      }`}
                      aria-label="Flip horizontal"
                    >
                      <FlipHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.05] px-3.5 py-2">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-white">Straighten</span>
                    <span className="font-mono-tabular text-[#60A5FA]">
                      {edits.straighten}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    value={edits.straighten}
                    onChange={(e) => updateEdit("straighten", Number(e.target.value))}
                    className="h-2.5 w-full cursor-pointer accent-[#2563EB]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Mobile Bottom 4-Tab Thumb Bar */}
          <div className="grid grid-cols-4 border-t border-white/10 px-2 py-1">
            {(
              [
                { id: "filters", label: "Filters", icon: Sparkles },
                { id: "adjust", label: "Color", icon: Sliders },
                { id: "effects", label: "Effects", icon: Palette },
                { id: "crop", label: "Crop", icon: Crop },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                    active ? "text-[#60A5FA]" : "text-zinc-400"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-[11px] font-medium">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* DESKTOP CONTROLS PANEL */}
        <aside className="hidden lg:flex w-96 shrink-0 flex-col border-l border-white/10 bg-[#111318]">
          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-4 border-b border-white/10 p-1.5 gap-1">
            {(
              [
                { id: "filters", label: "Filters", icon: Sparkles },
                { id: "adjust", label: "Color", icon: Sliders },
                { id: "effects", label: "Effects", icon: Palette },
                { id: "crop", label: "Crop", icon: Crop },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#2563EB] text-white"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === "filters" && (
              <div className="grid grid-cols-2 gap-2.5">
                {FILTER_PRESETS.map((preset) => {
                  const selected = edits.filterPreset === preset.id;
                  const thumbFilter = buildCssFilterString({
                    ...DEFAULT_EDITS,
                    ...preset.patch,
                  });
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setEdits((prev) => ({
                          ...prev,
                          ...preset.patch,
                          filterPreset: preset.id,
                        }))
                      }
                      className={`group overflow-hidden rounded-xl border text-left transition-all ${
                        selected
                          ? "border-[#2563EB] bg-[#2563EB]/15"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <div className="h-20 w-full overflow-hidden bg-black">
                        <img
                          src={item.src}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          style={{ filter: thumbFilter }}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <span className="text-xs font-medium text-zinc-100">{preset.label}</span>
                        {selected && <Check className="h-3.5 w-3.5 text-[#60A5FA]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === "adjust" && (
              <div className="space-y-4">
                {ADJUST_CONTROLS.map((ctrl) => (
                  <div key={ctrl.key}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">{ctrl.label}</span>
                      <span className="font-mono-tabular text-zinc-400">{edits[ctrl.key]}</span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      value={edits[ctrl.key]}
                      onChange={(e) => updateEdit(ctrl.key, Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-[#2563EB]"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeTab === "effects" && (
              <div className="space-y-5">
                {EFFECT_CONTROLS.map((ctrl) => (
                  <div key={ctrl.key}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">{ctrl.label}</span>
                      <span className="font-mono-tabular text-zinc-400">{edits[ctrl.key]}</span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      value={edits[ctrl.key]}
                      onChange={(e) => updateEdit(ctrl.key, Number(e.target.value))}
                      className="h-2 w-full cursor-pointer accent-[#2563EB]"
                    />
                  </div>
                ))}

                <div>
                  <div className="mb-2 text-xs font-medium text-zinc-200">Color Tint Effect</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(["none", "amber", "cobalt", "crimson", "emerald"] as const).map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        onClick={() => updateEdit("duotoneTint", tint)}
                        className={`min-h-[40px] rounded-lg border text-xs font-medium capitalize transition-colors ${
                          edits.duotoneTint === tint
                            ? "border-[#2563EB] bg-[#2563EB]/20 text-white"
                            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {tint}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "crop" && (
              <div className="space-y-5">
                <div>
                  <div className="mb-2 text-xs font-medium text-zinc-200">Aspect Ratio</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {CROP_RATIOS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => applyCropPreset(c.id, c.ratio)}
                        className={`min-h-[40px] rounded-lg border text-xs font-medium transition-colors ${
                          cropPreset === c.id
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/10"
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-zinc-200">Orientation</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateEdit("rotation", (edits.rotation + 90) % 360)}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] text-xs font-medium text-zinc-200 hover:bg-white/10"
                    >
                      <RotateCw className="h-4 w-4" />
                      Rotate 90° ({edits.rotation}°)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateEdit("flipH", !edits.flipH)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors ${
                        edits.flipH
                          ? "border-[#2563EB] bg-[#2563EB]/20 text-white"
                          : "border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/10"
                      }`}
                    >
                      <FlipHorizontal className="h-4 w-4" />
                      Flip Horizontal
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">Straighten Horizon</span>
                    <span className="font-mono-tabular text-zinc-400">{edits.straighten}°</span>
                  </div>
                  <input
                    type="range"
                    min={-30}
                    max={30}
                    value={edits.straighten}
                    onChange={(e) => updateEdit("straighten", Number(e.target.value))}
                    className="h-2 w-full cursor-pointer accent-[#2563EB]"
                  />
                </div>

                {edits.crop && (
                  <div className="space-y-3 border-t border-white/10 pt-3">
                    <div className="text-xs font-medium text-zinc-300">Fine-Tune Crop Position</div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                        <span>Horizontal Offset</span>
                        <span className="font-mono-tabular">{Math.round(edits.crop.x * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, Math.round((1 - edits.crop.width) * 100))}
                        value={Math.round(edits.crop.x * 100)}
                        onChange={(e) =>
                          updateEdit("crop", {
                            ...edits.crop!,
                            x: Number(e.target.value) / 100,
                          })
                        }
                        className="h-2 w-full cursor-pointer accent-[#2563EB]"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                        <span>Vertical Offset</span>
                        <span className="font-mono-tabular">{Math.round(edits.crop.y * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, Math.round((1 - edits.crop.height) * 100))}
                        value={Math.round(edits.crop.y * 100)}
                        onChange={(e) =>
                          updateEdit("crop", {
                            ...edits.crop!,
                            y: Number(e.target.value) / 100,
                          })
                        }
                        className="h-2 w-full cursor-pointer accent-[#2563EB]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Save Options Bottom Sheet */}
      {showMobileSaveSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={() => !saving && setShowMobileSaveSheet(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t border-white/15 bg-[#121318] px-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-3 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
            <h3 className="mb-3 px-1 text-sm font-semibold text-white">Save Edited Photo</h3>
            <div className="space-y-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("copy")}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] text-sm font-semibold text-white disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? "Saving..." : "Save as Copy"}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("overwrite")}
                className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-white/[0.08] text-sm font-medium text-white disabled:opacity-50"
              >
                Apply to Current Photo
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("download")}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-white/[0.05] text-sm font-medium text-zinc-200 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>Export JPG File</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
