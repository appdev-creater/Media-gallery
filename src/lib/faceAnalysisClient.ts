import {
  DetectedFaceMeta,
  FaceAngleCategory,
  FaceProfile,
} from "../types/gallery";
import { loadImageElement } from "./faceCutout";
import { detectFacesOnAndroid, isAndroidNativeApp } from "./androidBridge";

export interface AnalyzeFaceApiResponse {
  sceneTags: string[];
  faces: Array<{
    matchedProfileId?: string;
    suggestedName?: string;
    descriptorSummary: string;
    angleCategory: string;
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
    confidence: number;
    boundingBox: { x: number; y: number; width: number; height: number };
    faceCenter: { x: number; y: number };
    headContour?: Array<{ x: number; y: number }>;
    faceMaskContour?: Array<{ x: number; y: number }>;
  }>;
}

const VALID_ANGLES: FaceAngleCategory[] = [
  "Front",
  "Three-Quarter Left",
  "Three-Quarter Right",
  "Profile Left",
  "Profile Right",
  "High Angle",
  "Low Angle",
];

function normalizeAngle(raw: string): FaceAngleCategory {
  const match = VALID_ANGLES.find(
    (a) => a.toLowerCase() === raw.trim().toLowerCase()
  );
  return match ?? "Front";
}

async function prepareImageBase64(imageSrc: string): Promise<{
  imageBase64: string;
  mimeType: string;
}> {
  const img = await loadImageElement(imageSrc);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(32, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(32, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  return {
    imageBase64: dataUrl.split(",")[1],
    mimeType: "image/jpeg",
  };
}

export async function analyzeMediaFacesWithAi(
  imageSrc: string,
  existingProfiles: FaceProfile[]
): Promise<{
  sceneTags: string[];
  faces: DetectedFaceMeta[];
}> {
  const { imageBase64, mimeType } = await prepareImageBase64(imageSrc);

  let payload: AnalyzeFaceApiResponse & { error?: string };

  if (isAndroidNativeApp()) {
    payload = await detectFacesOnAndroid(imageBase64);
  } else {
    const response = await fetch("/api/analyze-face", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64,
        mimeType,
        existingProfiles: existingProfiles.map((p) => ({
          id: p.id,
          name: p.name,
          descriptorSummary: p.descriptorSummary,
        })),
      }),
    });

    payload = (await response.json()) as AnalyzeFaceApiResponse & { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Face analysis request failed.");
    }
  }

  const sanitizePolygon = (pts?: Array<{ x: number; y: number }>) =>
    Array.isArray(pts) && pts.length >= 6
      ? pts.map((pt) => ({
          x: Math.max(0, Math.min(1000, Math.round(pt.x))),
          y: Math.max(0, Math.min(1000, Math.round(pt.y))),
        }))
      : undefined;

  const faces: DetectedFaceMeta[] = (payload.faces || []).map((f, idx) => ({
    id: `face_${Date.now()}_${idx}`,
    profileId: f.matchedProfileId && existingProfiles.some((p) => p.id === f.matchedProfileId)
      ? f.matchedProfileId
      : undefined,
    suggestedName: f.suggestedName || `Subject ${idx + 1}`,
    descriptorSummary: f.descriptorSummary || "Detected portrait face",
    angleCategory: normalizeAngle(f.angleCategory || "Front"),
    yawDeg: Number.isFinite(f.yawDeg) ? f.yawDeg : 0,
    pitchDeg: Number.isFinite(f.pitchDeg) ? f.pitchDeg : 0,
    rollDeg: Number.isFinite(f.rollDeg) ? f.rollDeg : 0,
    confidence: Number.isFinite(f.confidence) ? f.confidence : 90,
    boundingBox: {
      x: Math.max(0, Math.min(950, f.boundingBox?.x ?? 250)),
      y: Math.max(0, Math.min(950, f.boundingBox?.y ?? 200)),
      width: Math.max(50, Math.min(1000, f.boundingBox?.width ?? 400)),
      height: Math.max(50, Math.min(1000, f.boundingBox?.height ?? 450)),
    },
    faceCenter: {
      x: f.faceCenter?.x ?? 500,
      y: f.faceCenter?.y ?? 425,
    },
    headContour: sanitizePolygon(f.headContour),
    faceMaskContour: sanitizePolygon(f.faceMaskContour),
  }));

  return {
    sceneTags: payload.sceneTags || [],
    faces,
  };
}
