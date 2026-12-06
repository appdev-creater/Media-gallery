import { MediaType } from "../types/gallery";

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "svg",
  "avif",
  "apng",
  "ico",
  "jfif",
  "pjpeg",
  "pjp",
  "tif",
  "tiff",
  "heic",
  "heif",
  "dng",
  "cr2",
  "cr3",
  "nef",
  "nrw",
  "arw",
  "srf",
  "sr2",
  "orf",
  "rw2",
  "raf",
  "pef",
  "x3f",
  "raw",
  "psd",
  "tga",
]);

const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "m4v",
  "webm",
  "mkv",
  "mov",
  "avi",
  "3gp",
  "3g2",
  "flv",
  "f4v",
  "wmv",
  "asf",
  "ts",
  "mts",
  "m2ts",
  "ogv",
  "mpeg",
  "mpg",
  "vob",
  "rm",
  "rmvb",
  "divx",
]);

const AUDIO_EXTENSIONS = new Set([
  "mp3",
  "wav",
  "flac",
  "aac",
  "m4a",
  "ogg",
  "oga",
  "opus",
  "wma",
  "amr",
  "aiff",
  "aif",
  "alac",
  "mid",
  "midi",
  "weba",
  "mka",
]);

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  png: "image/png",
  apng: "image/apng",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  avif: "image/avif",
  ico: "image/x-icon",
  tif: "image/tiff",
  tiff: "image/tiff",
  heic: "image/heic",
  heif: "image/heif",
  dng: "image/x-adobe-dng",
  cr2: "image/x-canon-cr2",
  cr3: "image/x-canon-cr3",
  nef: "image/x-nikon-nef",
  arw: "image/x-sony-arw",
  raw: "image/x-raw",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mkv: "video/x-matroska",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  "3gp": "video/3gpp",
  flv: "video/x-flv",
  wmv: "video/x-ms-wmv",
  ts: "video/mp2t",
  ogv: "video/ogg",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
  aac: "audio/aac",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  opus: "audio/opus",
  amr: "audio/amr",
  wma: "audio/x-ms-wma",
  weba: "audio/webm",
};

export interface ClassifiedMediaFile {
  type: MediaType;
  mimeType: string;
  extension: string;
  title: string;
}

export function extractFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1].trim() : "";
}

export function classifyMediaFile(file: File): ClassifiedMediaFile {
  const ext = extractFileExtension(file.name);
  const rawMime = (file.type || "").toLowerCase();
  const title = file.name.replace(/\.[^.]+$/, "") || file.name || "Untitled Media";

  let type: MediaType = "file";
  if (rawMime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext)) {
    type = "photo";
  } else if (rawMime.startsWith("video/") || VIDEO_EXTENSIONS.has(ext)) {
    type = "video";
  } else if (rawMime.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext)) {
    type = "audio";
  }

  const mimeType =
    rawMime && rawMime !== "application/octet-stream"
      ? rawMime
      : EXT_TO_MIME[ext] || "application/octet-stream";

  return {
    type,
    mimeType,
    extension: ext || (rawMime.split("/")[1]?.split(";")[0] ?? "file"),
    title,
  };
}

export function probeImageDecode(
  src: string
): Promise<{ previewable: boolean; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      resolve({ previewable: false, width: 1200, height: 900 });
    }, 3000);

    img.onload = () => {
      clearTimeout(timer);
      const w = img.naturalWidth || 1200;
      const h = img.naturalHeight || 900;
      resolve({ previewable: w > 0 && h > 0, width: w, height: h });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve({ previewable: false, width: 1200, height: 900 });
    };
    img.src = src;
  });
}

export function probeVideoMetadata(
  src: string
): Promise<{ width: number; height: number; durationSec?: number; thumbnailSrc?: string }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (res: {
      width: number;
      height: number;
      durationSec?: number;
      thumbnailSrc?: string;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(res);
    };

    const timer = setTimeout(() => {
      finish({ width: 1280, height: 720 });
    }, 2800);

    video.onloadeddata = () => {
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const durationSec = Number.isFinite(video.duration) && video.duration > 0
        ? Math.max(1, Math.round(video.duration))
        : undefined;
      try {
        video.currentTime = Math.min(0.4, (durationSec ?? 1) / 2);
      } catch {
        finish({ width, height, durationSec });
      }
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const thumbnailSrc = canvas.toDataURL("image/jpeg", 0.8);
          const durationSec = Number.isFinite(video.duration) && video.duration > 0
            ? Math.max(1, Math.round(video.duration))
            : undefined;
          finish({
            width: canvas.width,
            height: canvas.height,
            durationSec,
            thumbnailSrc,
          });
          return;
        }
      } catch {
        // Fallback without thumbnail
      }
      finish({
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        durationSec:
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.max(1, Math.round(video.duration))
            : undefined,
      });
    };

    video.onerror = () => {
      finish({ width: 1280, height: 720 });
    };

    video.src = src;
  });
}

export function probeAudioDuration(src: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    let settled = false;

    const finish = (sec?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeAttribute("src");
      resolve(sec);
    };

    const timer = setTimeout(() => finish(undefined), 2000);

    audio.onloadedmetadata = () => {
      const d = audio.duration;
      finish(Number.isFinite(d) && d > 0 ? Math.max(1, Math.round(d)) : undefined);
    };
    audio.onerror = () => finish(undefined);
    audio.src = src;
  });
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
