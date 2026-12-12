import {
  FaceAngleRecord,
  FaceProfile,
  GalleryFolder,
  MediaItem,
} from "../types/gallery";
import { generateFeatheredFaceCutout } from "./faceCutout";
import { isAndroidNativeApp } from "./androidBridge";

const DB_NAME = "kroma_gallery_offline_db";
const DB_VERSION = 2;
const STORE_MEDIA = "media";
const STORE_MEDIA_BLOBS = "mediaBlobs";
const STORE_FOLDERS = "folders";
const STORE_PROFILES = "faceProfiles";
const STORE_ANGLES = "faceAngles";
const STORE_META = "meta";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
        db.createObjectStore(STORE_MEDIA_BLOBS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_ANGLES)) {
        db.createObjectStore(STORE_ANGLES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, "readonly");
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result?.value as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function setMeta<T>(key: string, value: T): Promise<void> {
  await putInStore(STORE_META, { key, value });
}

export async function hashPinSha256(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`kroma-vault-salt:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function getVaultPinHash(): Promise<string | undefined> {
  return getMeta<string>("vaultPinHash");
}

export async function setVaultPinHash(pin: string): Promise<void> {
  const hashed = await hashPinSha256(pin);
  await setMeta("vaultPinHash", hashed);
}

export async function verifyVaultPin(pin: string): Promise<boolean> {
  const stored = await getVaultPinHash();
  if (!stored) return false;
  const candidate = await hashPinSha256(pin);
  return candidate === stored;
}

/**
 * Generates a short playable offline WebM motion reel using offscreen Canvas + MediaRecorder
 * so the gallery immediately contains genuine playable video clips alongside photos.
 */
async function createSyntheticVideoClip(
  label: string,
  palette: [string, string, string]
): Promise<{ dataUrl: string; thumbnailSrc: string; durationSec: number; sizeBytes: number } | null> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const drawFrame = (progress: number) => {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, palette[0]);
      grad.addColorStop(0.5 + Math.sin(progress * Math.PI * 2) * 0.15, palette[1]);
      grad.addColorStop(1, palette[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Soft geometric light ribbons
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 4; i++) {
        const cx = canvas.width * (0.2 + i * 0.2) + Math.sin(progress * Math.PI * 2 + i) * 38;
        const cy = canvas.height * 0.5 + Math.cos(progress * Math.PI * 2 + i * 1.4) * 32;
        ctx.beginPath();
        ctx.arc(cx, cy, 54 + i * 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "600 20px sans-serif";
      ctx.fillText(label, 32, canvas.height - 34);
    };

    drawFrame(0.15);
    const thumbnailSrc = canvas.toDataURL("image/jpeg", 0.85);

    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      return null;
    }

    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
      ? "video/webm;codecs=vp8"
      : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";
    if (!mimeType) return null;

    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const recorded = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      recorder.start();
      let step = 0;
      const totalSteps = 30;
      const timer = setInterval(() => {
        step += 1;
        drawFrame(step / totalSteps);
        if (step >= totalSteps) {
          clearInterval(timer);
          recorder.stop();
        }
      }, 45);
    });

    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(recorded);
    });

    return {
      dataUrl,
      thumbnailSrc,
      durationSec: 2,
      sizeBytes: recorded.size,
    };
  } catch {
    return null;
  }
}

export async function initializeAndLoadGallery(): Promise<{
  media: MediaItem[];
  folders: GalleryFolder[];
  profiles: FaceProfile[];
  angles: FaceAngleRecord[];
}> {
  const seeded = await getMeta<boolean>("seeded_v1");
  const seededV5 = await getMeta<boolean>("seeded_v5");

  const MAYA_FRONT_HEAD: Array<{ x: number; y: number }> = [
    { x: 495, y: 215 }, { x: 585, y: 235 }, { x: 655, y: 315 }, { x: 695, y: 430 },
    { x: 715, y: 555 }, { x: 660, y: 635 }, { x: 575, y: 610 }, { x: 495, y: 625 },
    { x: 415, y: 610 }, { x: 325, y: 635 }, { x: 265, y: 555 }, { x: 295, y: 420 },
    { x: 345, y: 315 }, { x: 410, y: 235 },
  ];
  const MAYA_FRONT_MASK: Array<{ x: number; y: number }> = [
    { x: 496, y: 286 }, { x: 548, y: 294 }, { x: 596, y: 330 }, { x: 618, y: 405 },
    { x: 610, y: 476 }, { x: 580, y: 542 }, { x: 538, y: 588 }, { x: 496, y: 608 },
    { x: 454, y: 588 }, { x: 412, y: 542 }, { x: 382, y: 476 }, { x: 374, y: 405 },
    { x: 396, y: 330 }, { x: 444, y: 294 },
  ];

  const MAYA_34_HEAD: Array<{ x: number; y: number }> = [
    { x: 435, y: 215 }, { x: 530, y: 232 }, { x: 595, y: 295 }, { x: 618, y: 365 },
    { x: 635, y: 425 }, { x: 612, y: 485 }, { x: 592, y: 535 }, { x: 540, y: 555 },
    { x: 440, y: 565 }, { x: 320, y: 615 }, { x: 215, y: 580 }, { x: 210, y: 445 },
    { x: 255, y: 325 }, { x: 335, y: 245 },
  ];
  const MAYA_34_MASK: Array<{ x: number; y: number }> = [
    { x: 506, y: 272 }, { x: 556, y: 290 }, { x: 586, y: 332 }, { x: 588, y: 368 },
    { x: 614, y: 422 }, { x: 598, y: 444 }, { x: 594, y: 470 }, { x: 578, y: 514 },
    { x: 528, y: 526 }, { x: 464, y: 504 }, { x: 414, y: 456 }, { x: 410, y: 396 },
    { x: 428, y: 336 }, { x: 460, y: 292 },
  ];

  const LIAM_FRONT_HEAD: Array<{ x: number; y: number }> = [
    { x: 500, y: 150 }, { x: 585, y: 175 }, { x: 642, y: 245 }, { x: 658, y: 345 },
    { x: 635, y: 435 }, { x: 595, y: 515 }, { x: 540, y: 558 }, { x: 500, y: 568 },
    { x: 460, y: 558 }, { x: 405, y: 515 }, { x: 365, y: 435 }, { x: 342, y: 345 },
    { x: 358, y: 245 }, { x: 415, y: 175 },
  ];
  const LIAM_FRONT_MASK: Array<{ x: number; y: number }> = [
    { x: 500, y: 214 }, { x: 554, y: 220 }, { x: 604, y: 252 }, { x: 624, y: 316 },
    { x: 620, y: 384 }, { x: 596, y: 448 }, { x: 552, y: 496 }, { x: 500, y: 514 },
    { x: 448, y: 496 }, { x: 404, y: 448 }, { x: 380, y: 384 }, { x: 376, y: 316 },
    { x: 396, y: 252 }, { x: 446, y: 220 },
  ];

  const LIAM_PROFILE_HEAD: Array<{ x: number; y: number }> = [
    { x: 585, y: 248 }, { x: 675, y: 265 }, { x: 745, y: 335 }, { x: 750, y: 425 },
    { x: 710, y: 510 }, { x: 635, y: 530 }, { x: 540, y: 540 }, { x: 465, y: 542 },
    { x: 452, y: 495 }, { x: 452, y: 455 }, { x: 425, y: 425 }, { x: 455, y: 365 },
    { x: 458, y: 300 }, { x: 505, y: 260 },
  ];
  const LIAM_PROFILE_MASK: Array<{ x: number; y: number }> = [
    { x: 508, y: 292 }, { x: 544, y: 298 }, { x: 576, y: 336 }, { x: 606, y: 392 },
    { x: 606, y: 448 }, { x: 568, y: 496 }, { x: 506, y: 522 }, { x: 458, y: 512 },
    { x: 446, y: 474 }, { x: 446, y: 446 }, { x: 428, y: 424 }, { x: 444, y: 385 },
    { x: 452, y: 355 }, { x: 466, y: 312 },
  ];

  const isNativeAndroid = isAndroidNativeApp();

  if (isNativeAndroid) {
    const androidCleaned = await getMeta<boolean>("android_clean_v1");
    if (!seeded) {
      await setMeta("seeded_v1", true);
      await setMeta("seeded_v2", true);
      await setMeta("seeded_v3", true);
      await setMeta("seeded_v4", true);
      await setMeta("seeded_v5", true);
      await setMeta("android_clean_v1", true);
    } else if (!androidCleaned) {
      const demoMediaIds = [
        "media_maya_front",
        "media_maya_34",
        "media_liam_front",
        "media_liam_profile",
        "media_alpine_ridge",
        "media_kyoto_rain",
        "media_video_alpine",
      ];
      const demoAngleIds = [
        "angle_maya_front",
        "angle_maya_34",
        "angle_liam_front",
        "angle_liam_profile",
      ];
      const demoProfileIds = ["profile_maya_lin", "profile_liam_vance"];
      const demoFolderIds = [
        "folder_portraits",
        "folder_travel",
        "folder_reels",
        "folder_exports",
      ];

      await Promise.all([
        ...demoMediaIds.map((id) => deleteFromStore(STORE_MEDIA, id)),
        ...demoAngleIds.map((id) => deleteFromStore(STORE_ANGLES, id)),
        ...demoProfileIds.map((id) => deleteFromStore(STORE_PROFILES, id)),
      ]);

      const remainingMedia = await getAllFromStore<MediaItem>(STORE_MEDIA);
      const usedFolderIds = new Set(remainingMedia.map((m) => m.folderId));
      for (const fid of demoFolderIds) {
        if (!usedFolderIds.has(fid)) {
          await deleteFromStore(STORE_FOLDERS, fid);
        }
      }
      await setMeta("android_clean_v1", true);
    }
  } else if (!seeded) {
    const now = Date.now();
    const initialFolders: GalleryFolder[] = [
      { id: "folder_portraits", name: "Portraits", description: "Studio and natural light portraits", createdAt: now - 500000 },
      { id: "folder_travel", name: "Alpine & Travel", description: "Landscapes and street frames", createdAt: now - 400000 },
      { id: "folder_reels", name: "Video Reels", description: "Offline motion clips", createdAt: now - 300000 },
      { id: "folder_exports", name: "Edited Exports", description: "Processed and cropped exports", createdAt: now - 200000 },
    ];

    for (const f of initialFolders) {
      await putInStore(STORE_FOLDERS, f);
    }

    const mayaProfileId = "profile_maya_lin";
    const liamProfileId = "profile_liam_vance";

    const initialMedia: MediaItem[] = [
      {
        id: "media_maya_front",
        title: "Maya — Window Studio",
        type: "photo",
        src: "/src/assets/images/portrait_maya_front_1796364243328.jpg",
        mimeType: "image/jpeg",
        width: 1200,
        height: 1600,
        sizeBytes: 412000,
        folderId: "folder_portraits",
        createdAt: now - 3600 * 1000 * 18,
        isFavorite: true,
        isVaulted: false,
        tags: ["portrait", "studio", "monochrome"],
        exif: { camera: "Leica M11", lens: "35mm f/1.4", iso: 200, aperture: "f/2.0", shutter: "1/250s" },
        detectedFaces: [
          {
            id: "det_maya_1",
            profileId: mayaProfileId,
            suggestedName: "Maya Lin",
            descriptorSummary: "Shoulder-length brown hair, neutral front gaze",
            angleCategory: "Front",
            yawDeg: 0,
            pitchDeg: 0,
            rollDeg: 0,
            confidence: 98,
            boundingBox: { x: 325, y: 245, width: 345, height: 390 },
            faceCenter: { x: 495, y: 420 },
            headContour: MAYA_FRONT_HEAD,
            faceMaskContour: MAYA_FRONT_MASK,
          },
        ],
      },
      {
        id: "media_maya_34",
        title: "Maya — Golden Hour Walk",
        type: "photo",
        src: "/src/assets/images/portrait_maya_threequarter_1796364243649.jpg",
        mimeType: "image/jpeg",
        width: 1200,
        height: 1600,
        sizeBytes: 468000,
        folderId: "folder_portraits",
        createdAt: now - 3600 * 1000 * 14,
        isFavorite: false,
        isVaulted: false,
        tags: ["portrait", "golden hour", "street"],
        exif: { camera: "Leica M11", lens: "50mm f/1.4", iso: 160, aperture: "f/1.8", shutter: "1/500s" },
        detectedFaces: [
          {
            id: "det_maya_2",
            profileId: mayaProfileId,
            suggestedName: "Maya Lin",
            descriptorSummary: "Warm brown hair, 45° right three-quarter angle",
            angleCategory: "Three-Quarter Right",
            yawDeg: 45,
            pitchDeg: 3,
            rollDeg: 0,
            confidence: 96,
            boundingBox: { x: 310, y: 215, width: 355, height: 405 },
            faceCenter: { x: 495, y: 395 },
            headContour: MAYA_34_HEAD,
            faceMaskContour: MAYA_34_MASK,
          },
        ],
      },
      {
        id: "media_liam_front",
        title: "Liam — Park Bench Daylight",
        type: "photo",
        src: "/src/assets/images/portrait_liam_front_1796364243673.jpg",
        mimeType: "image/jpeg",
        width: 1200,
        height: 1600,
        sizeBytes: 441000,
        folderId: "folder_portraits",
        createdAt: now - 3600 * 1000 * 10,
        isFavorite: true,
        isVaulted: false,
        tags: ["portrait", "daylight", "front"],
        exif: { camera: "Sony A7RV", lens: "50mm f/1.2", iso: 100, aperture: "f/2.0", shutter: "1/400s" },
        detectedFaces: [
          {
            id: "det_liam_1",
            profileId: liamProfileId,
            suggestedName: "Liam Vance",
            descriptorSummary: "Short dark hair, trimmed beard, direct gaze",
            angleCategory: "Front",
            yawDeg: 2,
            pitchDeg: 0,
            rollDeg: 0,
            confidence: 99,
            boundingBox: { x: 335, y: 185, width: 330, height: 390 },
            faceCenter: { x: 500, y: 365 },
            headContour: LIAM_FRONT_HEAD,
            faceMaskContour: LIAM_FRONT_MASK,
          },
        ],
      },
      {
        id: "media_liam_profile",
        title: "Liam — Concrete Profile",
        type: "photo",
        src: "/src/assets/images/portrait_liam_profile_1796364244050.jpg",
        mimeType: "image/jpeg",
        width: 1200,
        height: 1600,
        sizeBytes: 429000,
        folderId: "folder_portraits",
        createdAt: now - 3600 * 1000 * 7,
        isFavorite: false,
        isVaulted: false,
        tags: ["portrait", "profile", "architecture"],
        exif: { camera: "Sony A7RV", lens: "85mm f/1.4", iso: 250, aperture: "f/2.8", shutter: "1/320s" },
        detectedFaces: [
          {
            id: "det_liam_2",
            profileId: liamProfileId,
            suggestedName: "Liam Vance",
            descriptorSummary: "Short dark hair, trimmed beard, left side profile",
            angleCategory: "Profile Left",
            yawDeg: -82,
            pitchDeg: 0,
            rollDeg: 0,
            confidence: 95,
            boundingBox: { x: 405, y: 255, width: 325, height: 365 },
            faceCenter: { x: 545, y: 420 },
            headContour: LIAM_PROFILE_HEAD,
            faceMaskContour: LIAM_PROFILE_MASK,
          },
        ],
      },
      {
        id: "media_alpine_ridge",
        title: "Dolomites Dawn Ridge",
        type: "photo",
        src: "/src/assets/images/gallery_alpine_ridge_1796364245520.jpg",
        mimeType: "image/jpeg",
        width: 1920,
        height: 1080,
        sizeBytes: 684000,
        folderId: "folder_travel",
        createdAt: now - 3600 * 1000 * 5,
        isFavorite: true,
        isVaulted: false,
        tags: ["landscape", "mountains", "sunrise"],
        exif: { camera: "Fujifilm GFX100S", lens: "32-64mm", iso: 100, aperture: "f/8.0", shutter: "1/60s" },
      },
      {
        id: "media_kyoto_rain",
        title: "Lantern Cobblestone Rain",
        type: "photo",
        src: "/src/assets/images/gallery_kyoto_rain_1796364245124.jpg",
        mimeType: "image/jpeg",
        width: 1600,
        height: 1200,
        sizeBytes: 572000,
        folderId: "folder_travel",
        createdAt: now - 3600 * 1000 * 2,
        isFavorite: false,
        isVaulted: false,
        tags: ["street", "night", "rain"],
        exif: { camera: "Leica Q3", lens: "28mm f/1.7", iso: 1600, aperture: "f/2.0", shutter: "1/125s" },
      },
    ];

    const reel1 = await createSyntheticVideoClip("Alpine Mist Timelapse", ["#0f172a", "#1e3a5f", "#d97706"]);
    if (reel1) {
      initialMedia.push({
        id: "media_video_alpine",
        title: "Alpine Mist Timelapse",
        type: "video",
        src: reel1.dataUrl,
        thumbnailSrc: reel1.thumbnailSrc,
        mimeType: "video/webm",
        width: 640,
        height: 360,
        durationSec: reel1.durationSec,
        sizeBytes: reel1.sizeBytes,
        folderId: "folder_reels",
        createdAt: now - 3600 * 1000 * 1,
        isFavorite: false,
        isVaulted: false,
        tags: ["video", "timelapse", "ambient"],
      });
    }

    for (const m of initialMedia) {
      await putInStore(STORE_MEDIA, m);
    }

    const seededAngles: FaceAngleRecord[] = [];
    let mayaCover = "";
    let liamCover = "";

    try {
      const mayaFront = await generateFeatheredFaceCutout(
        initialMedia[0].src,
        initialMedia[0].detectedFaces![0].boundingBox,
        {
          hardnessPercent: 65,
          featherRadiusPx: 24,
          maskMode: "face_mask",
          headContour: MAYA_FRONT_HEAD,
          faceMaskContour: MAYA_FRONT_MASK,
        }
      );
      mayaCover = mayaFront.cutoutDataUrl;
      seededAngles.push({
        id: "angle_maya_front",
        profileId: mayaProfileId,
        sourceMediaId: initialMedia[0].id,
        angleCategory: "Front",
        yawDeg: 0,
        pitchDeg: 0,
        rollDeg: 0,
        hardnessPercent: 65,
        featherRadiusPx: 24,
        maskMode: "face_mask",
        cutoutDataUrl: mayaFront.cutoutDataUrl,
        originalCropUrl: mayaFront.originalCropUrl,
        boundingBox: initialMedia[0].detectedFaces![0].boundingBox,
        capturedAt: now - 3600 * 1000 * 17,
      });

      const maya34 = await generateFeatheredFaceCutout(
        initialMedia[1].src,
        initialMedia[1].detectedFaces![0].boundingBox,
        {
          hardnessPercent: 65,
          featherRadiusPx: 24,
          maskMode: "face_mask",
          headContour: MAYA_34_HEAD,
          faceMaskContour: MAYA_34_MASK,
        }
      );
      seededAngles.push({
        id: "angle_maya_34",
        profileId: mayaProfileId,
        sourceMediaId: initialMedia[1].id,
        angleCategory: "Three-Quarter Right",
        yawDeg: 45,
        pitchDeg: 3,
        rollDeg: 0,
        hardnessPercent: 65,
        featherRadiusPx: 24,
        maskMode: "face_mask",
        cutoutDataUrl: maya34.cutoutDataUrl,
        originalCropUrl: maya34.originalCropUrl,
        boundingBox: initialMedia[1].detectedFaces![0].boundingBox,
        capturedAt: now - 3600 * 1000 * 13,
      });

      const liamFront = await generateFeatheredFaceCutout(
        initialMedia[2].src,
        initialMedia[2].detectedFaces![0].boundingBox,
        {
          hardnessPercent: 65,
          featherRadiusPx: 24,
          maskMode: "face_mask",
          headContour: LIAM_FRONT_HEAD,
          faceMaskContour: LIAM_FRONT_MASK,
        }
      );
      liamCover = liamFront.cutoutDataUrl;
      seededAngles.push({
        id: "angle_liam_front",
        profileId: liamProfileId,
        sourceMediaId: initialMedia[2].id,
        angleCategory: "Front",
        yawDeg: 2,
        pitchDeg: 0,
        rollDeg: 0,
        hardnessPercent: 65,
        featherRadiusPx: 24,
        maskMode: "face_mask",
        cutoutDataUrl: liamFront.cutoutDataUrl,
        originalCropUrl: liamFront.originalCropUrl,
        boundingBox: initialMedia[2].detectedFaces![0].boundingBox,
        capturedAt: now - 3600 * 1000 * 9,
      });

      const liamProfile = await generateFeatheredFaceCutout(
        initialMedia[3].src,
        initialMedia[3].detectedFaces![0].boundingBox,
        {
          hardnessPercent: 65,
          featherRadiusPx: 24,
          maskMode: "face_mask",
          headContour: LIAM_PROFILE_HEAD,
          faceMaskContour: LIAM_PROFILE_MASK,
        }
      );
      seededAngles.push({
        id: "angle_liam_profile",
        profileId: liamProfileId,
        sourceMediaId: initialMedia[3].id,
        angleCategory: "Profile Left",
        yawDeg: -82,
        pitchDeg: 0,
        rollDeg: 0,
        hardnessPercent: 65,
        featherRadiusPx: 24,
        maskMode: "face_mask",
        cutoutDataUrl: liamProfile.cutoutDataUrl,
        originalCropUrl: liamProfile.originalCropUrl,
        boundingBox: initialMedia[3].detectedFaces![0].boundingBox,
        capturedAt: now - 3600 * 1000 * 6,
      });
    } catch (err) {
      console.warn("Initial cutout seed skipped:", err);
    }

    for (const a of seededAngles) {
      await putInStore(STORE_ANGLES, a);
    }

    const seededProfiles: FaceProfile[] = [
      {
        id: mayaProfileId,
        name: "Maya Lin",
        descriptorSummary: "Shoulder-length brown hair, editorial studio & golden hour portraits",
        coverCutoutUrl: mayaCover || initialMedia[0].src,
        createdAt: now - 3600 * 1000 * 18,
        updatedAt: now - 3600 * 1000 * 13,
      },
      {
        id: liamProfileId,
        name: "Liam Vance",
        descriptorSummary: "Short dark hair, trimmed beard, daylight & architectural profiles",
        coverCutoutUrl: liamCover || initialMedia[2].src,
        createdAt: now - 3600 * 1000 * 10,
        updatedAt: now - 3600 * 1000 * 6,
      },
    ];

    for (const p of seededProfiles) {
      await putInStore(STORE_PROFILES, p);
    }

    await setMeta("seeded_v1", true);
    await setMeta("seeded_v2", true);
    await setMeta("seeded_v3", true);
    await setMeta("seeded_v4", true);
    await setMeta("seeded_v5", true);
  } else if (!seededV5) {
    const existingMedia = await getAllFromStore<MediaItem>(STORE_MEDIA);
    const contourMap: Record<string, { head: Array<{ x: number; y: number }>; mask: Array<{ x: number; y: number }> }> = {
      media_maya_front: { head: MAYA_FRONT_HEAD, mask: MAYA_FRONT_MASK },
      media_maya_34: { head: MAYA_34_HEAD, mask: MAYA_34_MASK },
      media_liam_front: { head: LIAM_FRONT_HEAD, mask: LIAM_FRONT_MASK },
      media_liam_profile: { head: LIAM_PROFILE_HEAD, mask: LIAM_PROFILE_MASK },
    };

    for (const m of existingMedia) {
      const c = contourMap[m.id];
      if (c && m.detectedFaces && m.detectedFaces[0]) {
        const updated: MediaItem = {
          ...m,
          detectedFaces: m.detectedFaces.map((df, i) =>
            i === 0 ? { ...df, headContour: c.head, faceMaskContour: c.mask } : df
          ),
        };
        await putInStore(STORE_MEDIA, updated);
      }
    }

    const angleRefreshMap: Array<{
      angleId: string;
      mediaId: string;
      profileId: string;
      isCover?: boolean;
    }> = [
      { angleId: "angle_maya_front", mediaId: "media_maya_front", profileId: "profile_maya_lin", isCover: true },
      { angleId: "angle_maya_34", mediaId: "media_maya_34", profileId: "profile_maya_lin" },
      { angleId: "angle_liam_front", mediaId: "media_liam_front", profileId: "profile_liam_vance", isCover: true },
      { angleId: "angle_liam_profile", mediaId: "media_liam_profile", profileId: "profile_liam_vance" },
    ];

    const existingAngles = await getAllFromStore<FaceAngleRecord>(STORE_ANGLES);
    const existingProfiles = await getAllFromStore<FaceProfile>(STORE_PROFILES);

    for (const ref of angleRefreshMap) {
      const angleRec = existingAngles.find((a) => a.id === ref.angleId);
      const mediaRec = existingMedia.find((m) => m.id === ref.mediaId);
      const c = contourMap[ref.mediaId];
      if (angleRec && mediaRec && c) {
        try {
          const fresh = await generateFeatheredFaceCutout(mediaRec.src, angleRec.boundingBox, {
            hardnessPercent: 65,
            featherRadiusPx: 24,
            paddingRatio: 0.14,
            maskMode: "face_mask",
            headContour: c.head,
            faceMaskContour: c.mask,
          });
          await putInStore(STORE_ANGLES, {
            ...angleRec,
            featherRadiusPx: 24,
            maskMode: "face_mask",
            cutoutDataUrl: fresh.cutoutDataUrl,
            originalCropUrl: fresh.originalCropUrl,
          });
          if (ref.isCover) {
            const prof = existingProfiles.find((p) => p.id === ref.profileId);
            if (prof) {
              await putInStore(STORE_PROFILES, {
                ...prof,
                coverCutoutUrl: fresh.cutoutDataUrl,
              });
            }
          }
        } catch {
          // Ignore if image fails
        }
      }
    }
    await setMeta("seeded_v2", true);
    await setMeta("seeded_v3", true);
    await setMeta("seeded_v4", true);
    await setMeta("seeded_v5", true);
  }

  const [media, blobRecords, folders, profiles, angles] = await Promise.all([
    getAllFromStore<MediaItem>(STORE_MEDIA),
    getAllFromStore<{ id: string; blob: Blob }>(STORE_MEDIA_BLOBS),
    getAllFromStore<GalleryFolder>(STORE_FOLDERS),
    getAllFromStore<FaceProfile>(STORE_PROFILES),
    getAllFromStore<FaceAngleRecord>(STORE_ANGLES),
  ]);

  const blobMap = new Map<string, Blob>();
  for (const rec of blobRecords) {
    if (rec?.id && rec?.blob) {
      blobMap.set(rec.id, rec.blob);
    }
  }

  const hydratedMedia = media.map((item) => {
    if (item.hasBlob) {
      const storedBlob = blobMap.get(item.id);
      if (storedBlob) {
        return { ...item, src: URL.createObjectURL(storedBlob) };
      }
    }
    return item;
  });

  return {
    media: hydratedMedia.sort((a, b) => b.createdAt - a.createdAt),
    folders: folders.sort((a, b) => a.createdAt - b.createdAt),
    profiles: profiles.sort((a, b) => b.updatedAt - a.updatedAt),
    angles: angles.sort((a, b) => b.capturedAt - a.capturedAt),
  };
}

export async function saveMediaBlob(id: string, blob: Blob): Promise<void> {
  await putInStore(STORE_MEDIA_BLOBS, { id, blob });
}

export async function removeMediaBlob(id: string): Promise<void> {
  await deleteFromStore(STORE_MEDIA_BLOBS, id);
}

export async function saveMediaItem(item: MediaItem): Promise<void> {
  const persistable: MediaItem =
    item.hasBlob && item.src.startsWith("blob:")
      ? { ...item, src: "" }
      : item;
  await putInStore(STORE_MEDIA, persistable);
}

export async function removeMediaItem(id: string): Promise<void> {
  await Promise.all([
    deleteFromStore(STORE_MEDIA, id),
    deleteFromStore(STORE_MEDIA_BLOBS, id),
  ]);
}

export async function saveFolder(folder: GalleryFolder): Promise<void> {
  await putInStore(STORE_FOLDERS, folder);
}

export async function removeFolder(id: string): Promise<void> {
  await deleteFromStore(STORE_FOLDERS, id);
}

export async function saveFaceProfile(profile: FaceProfile): Promise<void> {
  await putInStore(STORE_PROFILES, profile);
}

export async function removeFaceProfile(id: string): Promise<void> {
  await deleteFromStore(STORE_PROFILES, id);
}

export async function saveFaceAngle(angle: FaceAngleRecord): Promise<void> {
  await putInStore(STORE_ANGLES, angle);
}

export async function removeFaceAngle(id: string): Promise<void> {
  await deleteFromStore(STORE_ANGLES, id);
}
