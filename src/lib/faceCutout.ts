import { CutoutMaskMode, NormalizedBox, Point2D } from "../types/gallery";

export interface CutoutBrushStroke {
  mode: "keep" | "erase";
  x: number; // 0..1 normalized within crop
  y: number; // 0..1 normalized within crop
  radius: number; // 0..0.25 normalized within crop
}

export interface FaceCutoutOptions {
  hardnessPercent?: number; // Default 65 (0..100)
  featherRadiusPx?: number; // Default 24 (6..54)
  paddingRatio?: number; // Extra framing around face box, default 0.14
  maskMode?: CutoutMaskMode; // Default 'face_mask' (strictly face only)
  edgeSnap?: boolean; // Gentle outer background-boundary refinement
  headContour?: Point2D[];
  faceMaskContour?: Point2D[];
  yawDeg?: number;
  offsetX?: number;
  offsetY?: number;
  outputSize?: number;
  brushStrokes?: CutoutBrushStroke[];
}

export interface FaceCutoutResult {
  cutoutDataUrl: string;
  originalCropUrl: string;
  width: number;
  height: number;
  activeContour: Point2D[]; // Normalized 0..1000 image coordinates used for the mask
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image for processing."));
    img.src = src;
  });
}

/**
 * Builds a smooth 16-point anatomical face-only (or head) contour in 0..1000 image space.
 * Features a broad rounded forehead arch (never pointed/triangular) and full cheeks & chin.
 */
export function buildFallbackContour(
  box: NormalizedBox,
  mode: CutoutMaskMode,
  yawDeg = 0
): Point2D[] {
  const cx = box.x + box.width * 0.5;
  const w = box.width;
  const h = box.height;
  const yawNorm = Math.max(-1, Math.min(1, yawDeg / 85));
  const yawShift = yawNorm * 0.14;

  if (mode === "face_mask") {
    return [
      { x: cx + yawShift * w * 0.4, y: box.y + h * 0.10 },
      { x: cx + w * 0.18 + yawShift * w * 0.35, y: box.y + h * 0.12 },
      { x: cx + w * 0.32 + yawShift * w * 0.25, y: box.y + h * 0.19 },
      { x: cx + w * 0.39 + yawShift * w * 0.12, y: box.y + h * 0.33 },
      { x: cx + w * 0.40, y: box.y + h * 0.49 },
      { x: cx + w * 0.36, y: box.y + h * 0.65 },
      { x: cx + w * 0.26, y: box.y + h * 0.80 },
      { x: cx + w * 0.13 + yawShift * w * 0.25, y: box.y + h * 0.91 },
      { x: cx + yawShift * w * 0.35, y: box.y + h * 0.95 },
      { x: cx - w * 0.13 + yawShift * w * 0.25, y: box.y + h * 0.91 },
      { x: cx - w * 0.26, y: box.y + h * 0.80 },
      { x: cx - w * 0.36, y: box.y + h * 0.65 },
      { x: cx - w * 0.40, y: box.y + h * 0.49 },
      { x: cx - w * 0.39 + yawShift * w * 0.12, y: box.y + h * 0.33 },
      { x: cx - w * 0.32 + yawShift * w * 0.25, y: box.y + h * 0.19 },
      { x: cx - w * 0.18 + yawShift * w * 0.35, y: box.y + h * 0.12 },
    ];
  }

  return [
    { x: cx, y: box.y - h * 0.03 },
    { x: cx + w * 0.22, y: box.y + h * 0.01 },
    { x: cx + w * 0.38, y: box.y + h * 0.11 },
    { x: cx + w * 0.46, y: box.y + h * 0.28 },
    { x: cx + w * 0.47, y: box.y + h * 0.47 },
    { x: cx + w * 0.40, y: box.y + h * 0.67 },
    { x: cx + w * 0.26, y: box.y + h * 0.83 },
    { x: cx + w * 0.13 + yawShift * w * 0.25, y: box.y + h * 0.92 },
    { x: cx + yawShift * w * 0.35, y: box.y + h * 0.96 },
    { x: cx - w * 0.13 + yawShift * w * 0.25, y: box.y + h * 0.92 },
    { x: cx - w * 0.26, y: box.y + h * 0.83 },
    { x: cx - w * 0.40, y: box.y + h * 0.67 },
    { x: cx - w * 0.47, y: box.y + h * 0.47 },
    { x: cx - w * 0.46, y: box.y + h * 0.28 },
    { x: cx - w * 0.38, y: box.y + h * 0.11 },
    { x: cx - w * 0.22, y: box.y + h * 0.01 },
  ];
}

/**
 * Evaluates a closed Catmull-Rom spline into dense smooth points.
 */
export function sampleSmoothClosedSpline(
  pts: Array<{ x: number; y: number }>,
  samplesPerSegment = 4
): Array<{ x: number; y: number }> {
  const n = pts.length;
  if (n < 3) return pts;
  const out: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      out.push({
        x: mt2 * mt * p1.x + 3 * mt2 * t * cp1x + 3 * mt * t2 * cp2x + t2 * t * p2.x,
        y: mt2 * mt * p1.y + 3 * mt2 * t * cp1y + 3 * mt * t2 * cp2y + t2 * t * p2.y,
      });
    }
  }
  return out;
}

export function buildSmoothSplineSvgPath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n < 3) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

function traceSmoothClosedSpline(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>
): void {
  const n = pts.length;
  if (n < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  ctx.closePath();
}

/**
 * Gentle Outer-Boundary Refiner:
 * Preserves the smooth anatomical face oval while gently nudging points away from
 * clear background, collar, or dark hair contrast — NEVER collapsing onto eyebrows,
 * cheekbones, or facial hair inside the face.
 */
function refineContourBoundarySafely(
  rgba: Uint8ClampedArray,
  pts: Array<{ x: number; y: number }>,
  width: number,
  height: number
): Array<{ x: number; y: number }> {
  const dense = sampleSmoothClosedSpline(pts, 3);
  const n = dense.length;
  if (n < 12) return pts;

  let cx = 0;
  let cy = 0;
  for (const p of dense) {
    cx += p.x;
    cy += p.y;
  }
  cx /= n;
  cy /= n;

  // Sample core facial tone around center (cheeks/nose bridge area)
  let skinR = 0;
  let skinG = 0;
  let skinB = 0;
  let skinCount = 0;
  const sampleR = Math.round(Math.min(width, height) * 0.08);
  const scx = Math.round(cx);
  const scy = Math.round(cy);
  for (let dy = -sampleR; dy <= sampleR; dy += 2) {
    for (let dx = -sampleR; dx <= sampleR; dx += 2) {
      const sx = Math.max(0, Math.min(width - 1, scx + dx));
      const sy = Math.max(0, Math.min(height - 1, scy + dy));
      const p = (sy * width + sx) * 4;
      skinR += rgba[p];
      skinG += rgba[p + 1];
      skinB += rgba[p + 2];
      skinCount++;
    }
  }
  skinR /= Math.max(1, skinCount);
  skinG /= Math.max(1, skinCount);
  skinB /= Math.max(1, skinCount);

  const sampleRgb = (x: number, y: number) => {
    const ix = Math.max(1, Math.min(width - 2, Math.round(x)));
    const iy = Math.max(1, Math.min(height - 2, Math.round(y)));
    const p = (iy * width + ix) * 4;
    return { r: rgba[p], g: rgba[p + 1], b: rgba[p + 2] };
  };

  const offsets = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const vx = dense[i].x - cx;
    const vy = dense[i].y - cy;
    const radius = Math.max(24, Math.hypot(vx, vy));
    const ux = vx / radius;
    const uy = vy / radius;

    // Very conservative search so anatomical roundness is always kept
    const isForeheadTop = uy < -0.45;
    const minShift = isForeheadTop ? -radius * 0.015 : -radius * 0.032;
    const maxShift = radius * 0.028;

    let bestShift = 0;
    let bestScore = -1e9;

    for (let s = minShift; s <= maxShift; s += 1.5) {
      const px = dense[i].x + ux * s;
      const py = dense[i].y + uy * s;
      const inside = sampleRgb(px - ux * 6, py - uy * 6);
      const outside = sampleRgb(px + ux * 6, py + uy * 6);

      const distInSkin = Math.hypot(inside.r - skinR, inside.g - skinG, inside.b - skinB);
      const distOutSkin = Math.hypot(outside.r - skinR, outside.g - skinG, outside.b - skinB);

      // Only reward edges where outside diverges clearly from face tone while inside remains face tone
      const boundarySep = Math.max(0, distOutSkin - distInSkin);
      const crossContrast = Math.hypot(
        inside.r - outside.r,
        inside.g - outside.g,
        inside.b - outside.b
      );
      const tetherPenalty = (s / radius) * (s / radius) * 1800;

      const score = boundarySep * 0.75 + crossContrast * 0.35 - tetherPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestShift = s;
      }
    }
    offsets[i] = bestShift;
  }

  // Smooth offsets 3 passes for silky continuity
  let smoothed = new Float32Array(offsets);
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const prev = smoothed[(i - 1 + n) % n];
      const curr = smoothed[i];
      const nxt = smoothed[(i + 1) % n];
      next[i] = prev * 0.25 + curr * 0.5 + nxt * 0.25;
    }
    smoothed = next;
  }

  return dense.map((pt, i) => {
    const vx = pt.x - cx;
    const vy = pt.y - cy;
    const radius = Math.max(24, Math.hypot(vx, vy));
    const ux = vx / radius;
    const uy = vy / radius;
    return {
      x: Math.max(2, Math.min(width - 3, pt.x + ux * smoothed[i])),
      y: Math.max(2, Math.min(height - 3, pt.y + uy * smoothed[i])),
    };
  });
}

function computeSignedDistanceField(
  binaryMask: Uint8Array,
  width: number,
  height: number
): Float32Array {
  const INF = 1e6;
  const distOut = new Float32Array(width * height);
  const distIn = new Float32Array(width * height);

  for (let i = 0; i < width * height; i++) {
    if (binaryMask[i] > 0) {
      distOut[i] = 0;
      distIn[i] = INF;
    } else {
      distOut[i] = INF;
      distIn[i] = 0;
    }
  }

  const runChamfer = (d: Float32Array) => {
    const diag = 1.4142135;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        let v = d[idx];
        if (x > 0) v = Math.min(v, d[idx - 1] + 1);
        if (y > 0) {
          const up = idx - width;
          v = Math.min(v, d[up] + 1);
          if (x > 0) v = Math.min(v, d[up - 1] + diag);
          if (x < width - 1) v = Math.min(v, d[up + 1] + diag);
        }
        d[idx] = v;
      }
    }
    for (let y = height - 1; y >= 0; y--) {
      const row = y * width;
      for (let x = width - 1; x >= 0; x--) {
        const idx = row + x;
        let v = d[idx];
        if (x < width - 1) v = Math.min(v, d[idx + 1] + 1);
        if (y < height - 1) {
          const down = idx + width;
          v = Math.min(v, d[down] + 1);
          if (x > 0) v = Math.min(v, d[down - 1] + diag);
          if (x < width - 1) v = Math.min(v, d[down + 1] + diag);
        }
        d[idx] = v;
      }
    }
  };

  runChamfer(distOut);
  runChamfer(distIn);

  const sdf = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    sdf[i] = binaryMask[i] > 0 ? -distIn[i] : distOut[i];
  }
  return sdf;
}

/**
 * Generates a clean face-only transparent PNG mask cutout:
 * - Preserves full forehead, eyebrows, eyes, nose, cheeks, mouth, and complete chin.
 * - Excludes neck, collar, shoulders, hair (in face_mask mode), and background objects.
 * - Applies smooth 65% hardness high-feather edge transition right along the face contour.
 */
export async function generateFeatheredFaceCutout(
  imageSrc: string,
  boundingBox: NormalizedBox,
  options: FaceCutoutOptions = {}
): Promise<FaceCutoutResult> {
  const {
    hardnessPercent = 65,
    featherRadiusPx = 24,
    paddingRatio = 0.14,
    maskMode = "face_mask",
    edgeSnap = true,
    headContour,
    faceMaskContour,
    yawDeg = 0,
    offsetX = 0,
    offsetY = 0,
    outputSize = 512,
    brushStrokes = [],
  } = options;

  const img = await loadImageElement(imageSrc);
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;

  const activeContour =
    maskMode === "face_mask"
      ? faceMaskContour && faceMaskContour.length >= 6
        ? faceMaskContour
        : buildFallbackContour(boundingBox, "face_mask", yawDeg)
      : headContour && headContour.length >= 6
      ? headContour
      : buildFallbackContour(boundingBox, "sticker_head", yawDeg);

  let minCx = 1000;
  let minCy = 1000;
  let maxCx = 0;
  let maxCy = 0;
  for (const pt of activeContour) {
    if (pt.x < minCx) minCx = pt.x;
    if (pt.y < minCy) minCy = pt.y;
    if (pt.x > maxCx) maxCx = pt.x;
    if (pt.y > maxCy) maxCy = pt.y;
  }

  const rawX = (minCx / 1000) * imgW;
  const rawY = (minCy / 1000) * imgH;
  const rawW = Math.max(24, ((maxCx - minCx) / 1000) * imgW);
  const rawH = Math.max(24, ((maxCy - minCy) / 1000) * imgH);

  const baseSide = Math.max(rawW, rawH);
  const cropSide = baseSide * (1 + paddingRatio * 2);

  const centerX = rawX + rawW * 0.5 + offsetX * rawW;
  const centerY = rawY + rawH * 0.5 + offsetY * rawH;

  let sx = centerX - cropSide * 0.5;
  let sy = centerY - cropSide * 0.5;
  let sw = cropSide;
  let sh = cropSide;

  if (sx < 0) sx = 0;
  if (sy < 0) sy = 0;
  if (sx + sw > imgW) sx = Math.max(0, imgW - sw);
  if (sy + sh > imgH) sy = Math.max(0, imgH - sh);
  sw = Math.min(sw, imgW - sx);
  sh = Math.min(sh, imgH - sy);

  const targetW = outputSize;
  const targetH = Math.max(64, Math.round((sh / Math.max(1, sw)) * outputSize));

  const origCanvas = document.createElement("canvas");
  origCanvas.width = targetW;
  origCanvas.height = targetH;
  const origCtx = origCanvas.getContext("2d");
  if (!origCtx) throw new Error("Canvas 2D context unavailable.");
  origCtx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  const originalCropUrl = origCanvas.toDataURL("image/jpeg", 0.92);

  const workCanvas = document.createElement("canvas");
  workCanvas.width = targetW;
  workCanvas.height = targetH;
  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  const srcImgData = ctx.getImageData(0, 0, targetW, targetH);
  const srcRgba = srcImgData.data;

  let cropContourPts = activeContour.map((pt) => {
    const pxImg = (pt.x / 1000) * imgW + offsetX * rawW;
    const pyImg = (pt.y / 1000) * imgH + offsetY * rawH;
    return {
      x: ((pxImg - sx) / sw) * targetW,
      y: ((pyImg - sy) / sh) * targetH,
    };
  });

  if (edgeSnap) {
    cropContourPts = refineContourBoundarySafely(srcRgba, cropContourPts, targetW, targetH);
  }

  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = targetW;
  maskCanvas.height = targetH;
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
  if (!maskCtx) throw new Error("Canvas 2D context unavailable.");

  maskCtx.fillStyle = "#000000";
  maskCtx.fillRect(0, 0, targetW, targetH);
  maskCtx.fillStyle = "#ffffff";
  traceSmoothClosedSpline(maskCtx, cropContourPts);
  maskCtx.fill();

  const maskData = maskCtx.getImageData(0, 0, targetW, targetH).data;
  const binaryMask = new Uint8Array(targetW * targetH);
  for (let i = 0; i < targetW * targetH; i++) {
    binaryMask[i] = maskData[i * 4] > 127 ? 1 : 0;
  }

  // User Keep / Erase touch-up brush strokes
  if (brushStrokes.length > 0) {
    for (const stroke of brushStrokes) {
      const bx = stroke.x * targetW;
      const by = stroke.y * targetH;
      const br = stroke.radius * Math.max(targetW, targetH);
      const r2 = br * br;
      const minX = Math.max(0, Math.floor(bx - br));
      const maxX = Math.min(targetW - 1, Math.ceil(bx + br));
      const minY = Math.max(0, Math.floor(by - br));
      const maxY = Math.min(targetH - 1, Math.ceil(by + br));
      const val = stroke.mode === "keep" ? 1 : 0;

      for (let py = minY; py <= maxY; py++) {
        const dy = py - by;
        for (let px = minX; px <= maxX; px++) {
          const dx = px - bx;
          if (dx * dx + dy * dy <= r2) {
            binaryMask[py * targetW + px] = val;
          }
        }
      }
    }
  }

  // Signed Distance Field -> Balanced 65% Hardness + Smooth Feather Edge
  // 72% inward / 28% outward so the full face & chin stay intact without clipping,
  // while outer glow stops before neck, collar, or background objects.
  const sdf = computeSignedDistanceField(binaryMask, targetW, targetH);
  const outImgData = ctx.createImageData(targetW, targetH);
  const out = outImgData.data;

  const hardness = Math.min(0.98, Math.max(0.05, hardnessPercent / 100));
  const softnessScale = Math.max(0.06, 1.08 - hardness * 0.85);
  const bandWidth = Math.max(3, featherRadiusPx * softnessScale);
  const innerSolidDist = -bandWidth * 0.72;
  const outerZeroDist = bandWidth * 0.28;
  const span = Math.max(2, outerZeroDist - innerSolidDist);

  for (let i = 0; i < targetW * targetH; i++) {
    const d = sdf[i];
    const p = i * 4;

    let alpha = 0;
    if (d <= innerSolidDist) {
      alpha = 1;
    } else if (d < outerZeroDist) {
      const t = (d - innerSolidDist) / span;
      alpha = 0.5 * (1 + Math.cos(Math.PI * t));
    }

    out[p] = srcRgba[p];
    out[p + 1] = srcRgba[p + 1];
    out[p + 2] = srcRgba[p + 2];
    out[p + 3] = Math.round(srcRgba[p + 3] * alpha);
  }

  ctx.putImageData(outImgData, 0, 0);
  const cutoutDataUrl = workCanvas.toDataURL("image/png");

  return {
    cutoutDataUrl,
    originalCropUrl,
    width: targetW,
    height: targetH,
    activeContour,
  };
}
