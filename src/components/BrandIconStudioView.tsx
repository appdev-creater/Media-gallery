import React, { useMemo, useState } from "react";
import { Check, Moon, Palette, Shapes, Sparkles, Sun } from "lucide-react";

import iconChitraKosha from "../assets/images/icon_chitrakosha_lotus_lens_1797076179560.jpg";
import iconMukhaRupa from "../assets/images/icon_mukharupa_face_vault_1797076179588.jpg";
import iconBimbaKala from "../assets/images/icon_bimbakala_prism_frame_1797076180296.jpg";
import iconSmritiNilaya from "../assets/images/icon_smritinilaya_iris_vault_1797076180507.jpg";
import iconChhaviKosha from "../assets/images/icon_chhavikosha_dynamic_halo_1797076180258.jpg";

export interface SanskritNameOption {
  id: string;
  roman: string;
  devanagari: string;
  pronunciation: string;
  literalMeaning: string;
  etymology: string;
  copyrightNote: string;
  recommendedIconId: string;
}

export interface DynamicIconOption {
  id: string;
  title: string;
  concept: string;
  imageSrc: string;
  accentHex: string;
  symbolKind: "lotus" | "visage" | "prism" | "iris" | "halo";
}

type AdaptiveShape = "squircle" | "circle" | "rounded" | "teardrop";
type DynamicThemeMode = "full" | "monochrome";

interface WallpaperPalette {
  id: string;
  label: string;
  bgLight: string;
  bgDark: string;
  accent: string;
  tintOverlay: string;
  monoBgLight: string;
  monoBgDark: string;
  monoFgLight: string;
  monoFgDark: string;
}

const SANSKRIT_NAMES: SanskritNameOption[] = [
  {
    id: "smritinilay",
    roman: "SmritiNilay",
    devanagari: "स्मृतिनिलय",
    pronunciation: "Smri-ti-ni-lay",
    literalMeaning: "Sanctuary of Memories",
    etymology: "Smriti (remembered moments) + Nilay (home, protective sanctuary)",
    copyrightNote: "Chosen brand identity; original Sanskrit compound emphasizing offline device ownership and zero trademark overlap.",
    recommendedIconId: "lotus_lens",
  },
  {
    id: "chitrakosha",
    roman: "ChitraKosha",
    devanagari: "चित्रकोश",
    pronunciation: "Chi-tra-ko-sha",
    literalMeaning: "Treasury of Pictures & Portraits",
    etymology: "Chitra (picture, artwork) + Kosha (treasury, vault, archive)",
    copyrightNote: "Original Sanskrit compound; distinct from Google Photos, Apple Photos, or Adobe tools.",
    recommendedIconId: "lotus_lens",
  },
  {
    id: "chhavikosha",
    roman: "ChhaviKosha",
    devanagari: "छविकोश",
    pronunciation: "Chha-vi-ko-sha",
    literalMeaning: "Vault of Likeness & Radiance",
    etymology: "Chhavi (portrait likeness, glow) + Kosha (private vault)",
    copyrightNote: "Rare classical pairing focused on portraits and face privacy; clean package namespace.",
    recommendedIconId: "dynamic_halo",
  },
  {
    id: "mukharupa",
    roman: "MukhaRupa",
    devanagari: "मुखरूप",
    pronunciation: "Mu-kha-ru-pa",
    literalMeaning: "Visage & Form",
    etymology: "Mukha (face, countenance) + Rupa (form, silhouette, cutout)",
    copyrightNote: "Tailored directly to Face Bubbles and multi-angle cutout masks with zero brand overlap.",
    recommendedIconId: "face_vault",
  },
  {
    id: "bimbakala",
    roman: "BimbaKala",
    devanagari: "बिम्बकला",
    pronunciation: "Bim-ba-ka-la",
    literalMeaning: "Art of Reflections & Angles",
    etymology: "Bimba (mirror disc, reflected image) + Kala (craft, crescent angle)",
    copyrightNote: "Poetic classical root avoiding generic English words like Vault, Gallery, or Studio.",
    recommendedIconId: "prism_frame",
  },
];

const DYNAMIC_ICONS: DynamicIconOption[] = [
  {
    id: "lotus_lens",
    title: "Padma Shutter",
    concept: "8-petal lotus aperture in layered cobalt glass",
    imageSrc: iconChitraKosha,
    accentHex: "#2563EB",
    symbolKind: "lotus",
  },
  {
    id: "face_vault",
    title: "Visage Orbit",
    concept: "Geometric profile mask inside crystalline vault arch",
    imageSrc: iconMukhaRupa,
    accentHex: "#0284C7",
    symbolKind: "visage",
  },
  {
    id: "prism_frame",
    title: "Bimba Frame",
    concept: "Architectural viewfinder brackets around mirror prism",
    imageSrc: iconBimbaKala,
    accentHex: "#0D9488",
    symbolKind: "prism",
  },
  {
    id: "iris_vault",
    title: "Nilaya Seal",
    concept: "Folded-ribbon camera iris forming a private vault lock",
    imageSrc: iconSmritiNilaya,
    accentHex: "#059669",
    symbolKind: "iris",
  },
  {
    id: "dynamic_halo",
    title: "Chhavi Halo",
    concept: "Swirling dual-arc portrait halo around faceted diamond",
    imageSrc: iconChhaviKosha,
    accentHex: "#4F46E5",
    symbolKind: "halo",
  },
];

const WALLPAPER_PALETTES: WallpaperPalette[] = [
  {
    id: "sapphire",
    label: "Sapphire",
    bgLight: "#EEF4FF",
    bgDark: "#0B1324",
    accent: "#2563EB",
    tintOverlay: "rgba(37, 99, 235, 0.22)",
    monoBgLight: "#D7E3FF",
    monoBgDark: "#1B2E4E",
    monoFgLight: "#12326B",
    monoFgDark: "#BFD6FF",
  },
  {
    id: "emerald",
    label: "Forest",
    bgLight: "#ECFDF5",
    bgDark: "#081C15",
    accent: "#059669",
    tintOverlay: "rgba(5, 150, 105, 0.24)",
    monoBgLight: "#C8F3DF",
    monoBgDark: "#153D2D",
    monoFgLight: "#093B28",
    monoFgDark: "#A7F3D0",
  },
  {
    id: "terracotta",
    label: "Saffron",
    bgLight: "#FFF4ED",
    bgDark: "#24120B",
    accent: "#D97706",
    tintOverlay: "rgba(217, 119, 6, 0.25)",
    monoBgLight: "#FDE2C8",
    monoBgDark: "#4A2714",
    monoFgLight: "#5B2608",
    monoFgDark: "#FED7AA",
  },
  {
    id: "amethyst",
    label: "Amethyst",
    bgLight: "#F5F3FF",
    bgDark: "#160F29",
    accent: "#7C3AED",
    tintOverlay: "rgba(124, 58, 237, 0.22)",
    monoBgLight: "#E5DCFF",
    monoBgDark: "#312358",
    monoFgLight: "#33176B",
    monoFgDark: "#DDD6FE",
  },
];

const SHAPE_OPTIONS: Array<{ id: AdaptiveShape; label: string }> = [
  { id: "squircle", label: "Squircle" },
  { id: "circle", label: "Circle" },
  { id: "rounded", label: "Rounded" },
  { id: "teardrop", label: "Teardrop" },
];

function shapeRadiusClass(shape: AdaptiveShape): string {
  switch (shape) {
    case "circle":
      return "rounded-full";
    case "rounded":
      return "rounded-2xl";
    case "teardrop":
      return "rounded-tl-full rounded-tr-full rounded-bl-full rounded-br-[18%]";
    case "squircle":
    default:
      return "rounded-[28%]";
  }
}

function DynamicVectorGlyph({
  kind,
  color,
}: {
  kind: DynamicIconOption["symbolKind"];
  color: string;
}) {
  if (kind === "lotus") {
    return (
      <svg viewBox="0 0 100 100" className="h-[62%] w-[62%]" fill="none" stroke={color} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M50 14 C62 30 62 46 50 50 C38 46 38 30 50 14 Z" />
        <path d="M50 86 C62 70 62 54 50 50 C38 54 38 70 50 86 Z" />
        <path d="M14 50 C30 38 46 38 50 50 C46 62 30 62 14 50 Z" />
        <path d="M86 50 C70 38 54 38 50 50 C54 62 70 62 86 50 Z" />
        <circle cx="50" cy="50" r="10" fill={color} fillOpacity="0.18" />
      </svg>
    );
  }
  if (kind === "visage") {
    return (
      <svg viewBox="0 0 100 100" className="h-[62%] w-[62%]" fill="none" stroke={color} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="50" cy="50" r="34" strokeDasharray="150 28" />
        <path d="M48 27 C37 27 31 36 32 47 L28 54 L34 57 C35 67 42 73 52 73 C61 73 67 65 67 54 C67 38 59 27 48 27 Z" fill={color} fillOpacity="0.14" />
        <ellipse cx="50" cy="50" rx="40" ry="15" transform="rotate(-28 50 50)" />
      </svg>
    );
  }
  if (kind === "prism") {
    return (
      <svg viewBox="0 0 100 100" className="h-[62%] w-[62%]" fill="none" stroke={color} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 34 V20 H34 M66 20 H80 V34 M80 66 V80 H66 M34 80 H20 V66" />
        <circle cx="50" cy="50" r="22" />
        <circle cx="50" cy="50" r="9" fill={color} />
      </svg>
    );
  }
  if (kind === "iris") {
    return (
      <svg viewBox="0 0 100 100" className="h-[62%] w-[62%]" fill="none" stroke={color} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="50,15 80,32 80,68 50,85 20,68 20,32" />
        <circle cx="50" cy="50" r="18" />
        <path d="M50 32 L63 50 L50 68 L37 50 Z" fill={color} fillOpacity="0.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className="h-[62%] w-[62%]" fill="none" stroke={color} strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 60 A30 30 0 0 1 68 24" />
      <path d="M78 40 A30 30 0 0 1 32 76" />
      <polygon points="50,31 67,46 50,70 33,46" fill={color} fillOpacity="0.18" />
    </svg>
  );
}

interface BrandIconStudioViewProps {
  onConfirmSelection: (name: SanskritNameOption, icon: DynamicIconOption) => void;
  onOpenGallery: () => void;
}

export function BrandIconStudioView({
  onConfirmSelection,
  onOpenGallery,
}: BrandIconStudioViewProps) {
  const [selectedNameId, setSelectedNameId] = useState<string>(() => {
    const saved = localStorage.getItem("kroma_brand_name_pick");
    if (!saved || saved === "smritinilaya") return SANSKRIT_NAMES[0].id;
    return saved;
  });
  const [selectedIconId, setSelectedIconId] = useState<string>(() => {
    return localStorage.getItem("kroma_brand_icon_pick") || "lotus_lens";
  });
  const [shape, setShape] = useState<AdaptiveShape>("squircle");
  const [paletteId, setPaletteId] = useState<string>("sapphire");
  const [themeMode, setThemeMode] = useState<DynamicThemeMode>("full");
  const [launcherDark, setLauncherDark] = useState<boolean>(true);
  const [confirmedAt, setConfirmedAt] = useState<number | null>(null);

  const selectedName = useMemo(
    () => SANSKRIT_NAMES.find((n) => n.id === selectedNameId) ?? SANSKRIT_NAMES[0],
    [selectedNameId]
  );
  const selectedIcon = useMemo(
    () => DYNAMIC_ICONS.find((i) => i.id === selectedIconId) ?? DYNAMIC_ICONS[0],
    [selectedIconId]
  );
  const palette = useMemo(
    () => WALLPAPER_PALETTES.find((p) => p.id === paletteId) ?? WALLPAPER_PALETTES[0],
    [paletteId]
  );

  const radiusCls = shapeRadiusClass(shape);

  const handleConfirm = () => {
    localStorage.setItem("kroma_brand_name_pick", selectedName.id);
    localStorage.setItem("kroma_brand_icon_pick", selectedIcon.id);
    setConfirmedAt(Date.now());
    onConfirmSelection(selectedName, selectedIcon);
  };

  return (
    <div className="space-y-8 pb-6">
      {/* Header + Live Controls */}
      <div className="flex flex-col gap-5 border-b border-black/10 pb-6 dark:border-white/10 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-xs font-medium tracking-wide text-[#2563EB] dark:text-[#60A5FA]">
            Brand Identity & Android 13+ Dynamic Icon Studio
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white md:text-3xl text-balance">
            Sanskrit Name & Adaptive Icon Selector
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            All names are original Sanskrit compounds with clean namespace and zero trademark overlap. Test each icon live across Android adaptive shapes and Material You wallpaper palettes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenGallery}
            className="min-h-[42px] rounded-xl border border-black/15 px-4 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-black/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
          >
            Back to Gallery
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            <Check className="h-4 w-4" />
            <span>Select {selectedName.roman} + {selectedIcon.title}</span>
          </button>
        </div>
      </div>

      {/* Live Launcher Preview + Dynamic Controls Split */}
      <section className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Live Android Home Screen Preview */}
        <div
          className="flex flex-col justify-between rounded-3xl border border-black/10 p-6 transition-colors dark:border-white/10 lg:col-span-5"
          style={{
            backgroundColor: launcherDark ? palette.bgDark : palette.bgLight,
            color: launcherDark ? "#F8FAFC" : "#0F172A",
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium opacity-70">Live Android Launcher Preview</p>
              <p className="mt-0.5 text-base font-semibold">
                {selectedName.roman} · {selectedName.devanagari}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLauncherDark((v) => !v)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-current/15 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-current/10 whitespace-nowrap shrink-0"
            >
              {launcherDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{launcherDark ? "Light Wallpaper" : "Dark Wallpaper"}</span>
            </button>
          </div>

          <div className="my-8 flex flex-col items-center justify-center">
            <div
              className={`relative flex h-28 w-28 items-center justify-center overflow-hidden shadow-2xl transition-all duration-200 ${radiusCls}`}
              style={
                themeMode === "monochrome"
                  ? {
                      backgroundColor: launcherDark ? palette.monoBgDark : palette.monoBgLight,
                    }
                  : undefined
              }
            >
              {themeMode === "full" ? (
                <>
                  <img
                    src={selectedIcon.imageSrc}
                    alt={selectedIcon.title}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 mix-blend-color transition-colors"
                    style={{ backgroundColor: palette.tintOverlay }}
                  />
                </>
              ) : (
                <DynamicVectorGlyph
                  kind={selectedIcon.symbolKind}
                  color={launcherDark ? palette.monoFgDark : palette.monoFgLight}
                />
              )}
            </div>
            <span className="mt-3 text-sm font-semibold tracking-tight">
              {selectedName.roman}
            </span>
            <span className="mt-0.5 text-xs opacity-70">
              {selectedIcon.title} · {themeMode === "monochrome" ? "Material You Themed" : "Adaptive Color"}
            </span>
          </div>

          <div className="flex items-center justify-between border-t border-current/10 pt-4 text-xs opacity-75">
            <span>Shape: {SHAPE_OPTIONS.find((s) => s.id === shape)?.label}</span>
            <span>Wallpaper: {palette.label}</span>
          </div>
        </div>

        {/* Dynamic Icon Customizer Controls */}
        <div className="flex flex-col justify-between gap-5 rounded-3xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#0D1017] lg:col-span-7">
          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Shapes className="h-4 w-4 text-[#2563EB]" />
                <span>Adaptive Icon Mask Shape</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SHAPE_OPTIONS.map((opt) => {
                  const active = shape === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setShape(opt.id)}
                      className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? "bg-[#2563EB] text-white"
                          : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Palette className="h-4 w-4 text-[#2563EB]" />
                <span>Material You Wallpaper Accent</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {WALLPAPER_PALETTES.map((pal) => {
                  const active = paletteId === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setPaletteId(pal.id)}
                      className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                          : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: pal.accent }}
                      />
                      <span>{pal.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Sparkles className="h-4 w-4 text-[#2563EB]" />
                <span>Android 13+ Icon Mode</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setThemeMode("full")}
                  className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    themeMode === "full"
                      ? "bg-[#2563EB] text-white"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                >
                  Full Dynamic Artwork
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode("monochrome")}
                  className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    themeMode === "monochrome"
                      ? "bg-[#2563EB] text-white"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                >
                  Themed Monochrome Vector
                </button>
              </div>
            </div>
          </div>

          {confirmedAt && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Saved preference: <strong>{selectedName.roman}</strong> ({selectedName.devanagari}) with{" "}
              <strong>{selectedIcon.title}</strong>. Tell me when you are ready and I will apply this name and adaptive vector icon directly into the native Android app.
            </div>
          )}
        </div>
      </section>

      {/* Section 1: Select Dynamic App Icon */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            01. Choose a Dynamic App Icon
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            100% original geometric artwork crafted for Android adaptive layers and Material You dynamic monochrome theming.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {DYNAMIC_ICONS.map((icon) => {
            const active = selectedIconId === icon.id;
            return (
              <button
                key={icon.id}
                type="button"
                onClick={() => setSelectedIconId(icon.id)}
                className={`group flex flex-col items-center rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? "border-[#2563EB] bg-[#2563EB]/10 dark:bg-[#2563EB]/15"
                    : "border-black/10 bg-white hover:border-black/25 dark:border-white/10 dark:bg-[#0D1017] dark:hover:border-white/25"
                }`}
              >
                <div
                  className={`relative flex h-24 w-24 items-center justify-center overflow-hidden shadow-lg transition-transform group-hover:scale-[1.03] ${radiusCls}`}
                  style={
                    themeMode === "monochrome"
                      ? {
                          backgroundColor: launcherDark
                            ? palette.monoBgDark
                            : palette.monoBgLight,
                        }
                      : undefined
                  }
                >
                  {themeMode === "full" ? (
                    <>
                      <img
                        src={icon.imageSrc}
                        alt={icon.title}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div
                        className="pointer-events-none absolute inset-0 mix-blend-color"
                        style={{ backgroundColor: palette.tintOverlay }}
                      />
                    </>
                  ) : (
                    <DynamicVectorGlyph
                      kind={icon.symbolKind}
                      color={launcherDark ? palette.monoFgDark : palette.monoFgLight}
                    />
                  )}
                </div>

                <div className="mt-3 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-zinc-900 dark:text-white">
                      {icon.title}
                    </span>
                    {active && (
                      <Check className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {icon.concept}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Select Sanskrit Name */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            02. Choose a Copyright-Safe Sanskrit App Name
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Selecting a name also highlights its companion icon concept, or mix and match any pair above.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {SANSKRIT_NAMES.map((item) => {
            const active = selectedNameId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedNameId(item.id);
                  setSelectedIconId(item.recommendedIconId);
                }}
                className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                  active
                    ? "border-[#2563EB] bg-[#2563EB]/10 dark:bg-[#2563EB]/15"
                    : "border-black/10 bg-white hover:border-black/25 dark:border-white/10 dark:bg-[#0D1017] dark:hover:border-white/25"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                        {item.roman}
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {item.devanagari} · {item.pronunciation}
                      </p>
                    </div>
                    {active && (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white">
                        <Check className="h-4 w-4" />
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                    {item.literalMeaning}
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {item.etymology}
                  </p>
                </div>

                <p className="mt-4 border-t border-black/8 pt-3 text-xs leading-relaxed text-zinc-500 dark:border-white/10 dark:text-zinc-400">
                  {item.copyrightNote}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
