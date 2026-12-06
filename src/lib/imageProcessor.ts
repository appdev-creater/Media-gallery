import { FilterPresetId, MediaEdits } from "../types/gallery";
import { loadImageElement } from "./faceCutout";

export interface FilterPresetDefinition {
  id: FilterPresetId;
  label: string;
  patch: Partial<MediaEdits>;
}

export const FILTER_PRESETS: FilterPresetDefinition[] = [
  {
    id: "original",
    label: "Original",
    patch: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      exposure: 0,
      vignette: 0,
      grain: 0,
      duotoneTint: "none",
    },
  },
  {
    id: "vivid",
    label: "Vivid",
    patch: {
      brightness: 6,
      contrast: 18,
      saturation: 28,
      warmth: 8,
      exposure: 5,
      vignette: 8,
      grain: 0,
      duotoneTint: "none",
    },
  },
  {
    id: "matte",
    label: "Matte Film",
    patch: {
      brightness: 8,
      contrast: -12,
      saturation: -16,
      warmth: 12,
      exposure: 4,
      vignette: 22,
      grain: 18,
      duotoneTint: "none",
    },
  },
  {
    id: "monochrome",
    label: "Monochrome",
    patch: {
      brightness: 2,
      contrast: 22,
      saturation: -100,
      warmth: 0,
      exposure: 0,
      vignette: 18,
      grain: 15,
      duotoneTint: "none",
    },
  },
  {
    id: "amber35",
    label: "Amber 35mm",
    patch: {
      brightness: 4,
      contrast: 12,
      saturation: 8,
      warmth: 36,
      exposure: 4,
      vignette: 26,
      grain: 22,
      duotoneTint: "amber",
    },
  },
  {
    id: "coolSlate",
    label: "Cool Slate",
    patch: {
      brightness: 0,
      contrast: 14,
      saturation: -18,
      warmth: -32,
      exposure: 2,
      vignette: 15,
      grain: 8,
      duotoneTint: "cobalt",
    },
  },
  {
    id: "cineTeal",
    label: "Cine Teal",
    patch: {
      brightness: -2,
      contrast: 24,
      saturation: 12,
      warmth: -18,
      exposure: 0,
      vignette: 30,
      grain: 12,
      duotoneTint: "emerald",
    },
  },
  {
    id: "noir",
    label: "Silver Noir",
    patch: {
      brightness: -6,
      contrast: 42,
      saturation: -100,
      warmth: 0,
      exposure: -4,
      vignette: 42,
      grain: 28,
      duotoneTint: "none",
    },
  },
];

export function buildCssFilterString(edits?: MediaEdits): string {
  if (!edits) return "none";
  const brightness = Math.max(0.2, 1 + (edits.brightness + edits.exposure * 0.6) / 100);
  const contrast = Math.max(0.2, 1 + edits.contrast / 100);
  const saturate = Math.max(0, 1 + edits.saturation / 100);
  const sepia = edits.warmth > 0 ? Math.min(0.55, edits.warmth / 160) : 0;
  const hueRotate = edits.warmth < 0 ? `${Math.round(edits.warmth * 0.25)}deg` : "0deg";
  const blur = edits.blur > 0 ? `${(edits.blur * 0.35).toFixed(1)}px` : "0px";

  return `brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(2)}) saturate(${saturate.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hueRotate}) blur(${blur})`;
}

/**
 * Renders full non-destructive crop, rotation, straighten, color adjustments,
 * duotone tint, vignette, sharpness, and film grain to a crisp JPEG data URL.
 */
export async function renderEditedImage(
  imageSrc: string,
  edits: MediaEdits,
  maxDimension = 1800
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(imageSrc);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const crop = edits.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.round(crop.x * natW);
  const sy = Math.round(crop.y * natH);
  const sw = Math.max(16, Math.round(crop.width * natW));
  const sh = Math.max(16, Math.round(crop.height * natH));

  const isQuarterTurn = edits.rotation === 90 || edits.rotation === 270;
  const rotatedW = isQuarterTurn ? sh : sw;
  const rotatedH = isQuarterTurn ? sw : sh;

  const scale = Math.min(1, maxDimension / Math.max(rotatedW, rotatedH));
  const outW = Math.max(16, Math.round(rotatedW * scale));
  const outH = Math.max(16, Math.round(rotatedH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  ctx.save();
  ctx.filter = buildCssFilterString(edits);
  ctx.translate(outW / 2, outH / 2);
  const totalRad = ((edits.rotation + edits.straighten) * Math.PI) / 180;
  ctx.rotate(totalRad);
  if (edits.flipH) ctx.scale(-1, 1);

  const drawW = Math.round(sw * scale);
  const drawH = Math.round(sh * scale);

  // Scale slightly up if straightened to prevent corner gaps
  const straightenZoom =
    edits.straighten !== 0
      ? 1 + Math.abs(Math.sin((edits.straighten * Math.PI) / 180)) * 0.45
      : 1;

  ctx.drawImage(
    img,
    sx,
    sy,
    sw,
    sh,
    (-drawW * straightenZoom) / 2,
    (-drawH * straightenZoom) / 2,
    drawW * straightenZoom,
    drawH * straightenZoom
  );
  ctx.restore();

  // Optional duotone subtle tint overlay
  if (edits.duotoneTint !== "none") {
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    const tintColors: Record<string, string> = {
      amber: "rgba(245, 158, 11, 0.24)",
      cobalt: "rgba(59, 130, 246, 0.24)",
      crimson: "rgba(225, 29, 72, 0.22)",
      emerald: "rgba(16, 185, 129, 0.22)",
    };
    ctx.fillStyle = tintColors[edits.duotoneTint] ?? "transparent";
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Optional sharpness / clarity micro-contrast
  if (edits.sharpness > 0) {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const d = imgData.data;
    const factor = 1 + (edits.sharpness / 100) * 0.22;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.min(255, Math.max(0, 128 + (d[i] - 128) * factor));
      d[i + 1] = Math.min(255, Math.max(0, 128 + (d[i + 1] - 128) * factor));
      d[i + 2] = Math.min(255, Math.max(0, 128 + (d[i + 2] - 128) * factor));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Optional film grain
  if (edits.grain > 0) {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const d = imgData.data;
    const amp = (edits.grain / 100) * 34;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amp;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Optional vignette
  if (edits.vignette > 0) {
    const grad = ctx.createRadialGradient(
      outW / 2,
      outH / 2,
      Math.min(outW, outH) * 0.28,
      outW / 2,
      outH / 2,
      Math.max(outW, outH) * 0.72
    );
    const alpha = Math.min(0.85, (edits.vignette / 100) * 0.78);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(0,0,0,${alpha.toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
  }

  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.92),
    width: outW,
    height: outH,
  };
}
