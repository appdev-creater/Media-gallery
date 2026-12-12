import type { AnalyzeFaceApiResponse } from "./faceAnalysisClient";

export interface AndroidDeviceMediaItem {
  id: string;
  title: string;
  type: "photo" | "video" | "audio";
  src: string;
  thumbnailSrc?: string;
  mimeType: string;
  fileExtension: string;
  width: number;
  height: number;
  durationSec?: number;
  sizeBytes: number;
  bucketName: string;
  createdAt: number;
}

interface KromaAndroidBridgeInterface {
  getPlatformInfo?: () => string;
  setCanNavigateBack?: (canGoBack: boolean) => void;
  hasMediaPermission?: () => boolean;
  getMediaAccessInfo?: () => string;
  openAppSettings?: () => void;
  requestMediaPermission?: () => void;
  listDeviceMediaAsync?: (requestId: string, limit: number) => void;
  saveFileBase64?: (base64Data: string, fileName: string, mimeType: string) => string;
  shareFileBase64?: (
    base64Data: string,
    fileName: string,
    mimeType: string,
    title: string
  ) => boolean;
  detectFacesAsync?: (requestId: string, base64Jpeg: string) => void;
}

declare global {
  interface Window {
    KromaAndroidBridge?: KromaAndroidBridgeInterface;
    __onKromaMediaPermissionResult?: (granted: boolean) => void;
    __onKromaDeviceMedia?: (requestId: string, jsonPayload: string) => void;
    __onKromaAndroidFaces?: (requestId: string, jsonPayload: string) => void;
    __onKromaAppResumed?: () => void;
    __kromaHandleAndroidBack?: () => boolean;
  }
}

export function isAndroidNativeApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.KromaAndroidBridge);
}

export function hasAndroidMediaPermission(): boolean {
  try {
    return Boolean(window.KromaAndroidBridge?.hasMediaPermission?.());
  } catch {
    return false;
  }
}

export interface AndroidMediaAccessInfo {
  hasFullVisual: boolean;
  hasLimitedVisual: boolean;
  hasAudio: boolean;
  hasAnyVisual: boolean;
}

export function getAndroidMediaAccessInfo(): AndroidMediaAccessInfo {
  try {
    const raw = window.KromaAndroidBridge?.getMediaAccessInfo?.();
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AndroidMediaAccessInfo>;
      return {
        hasFullVisual: Boolean(parsed.hasFullVisual),
        hasLimitedVisual: Boolean(parsed.hasLimitedVisual),
        hasAudio: Boolean(parsed.hasAudio),
        hasAnyVisual: Boolean(parsed.hasAnyVisual),
      };
    }
  } catch {
    // Fallback below
  }
  const hasAny = hasAndroidMediaPermission();
  return {
    hasFullVisual: hasAny,
    hasLimitedVisual: false,
    hasAudio: false,
    hasAnyVisual: hasAny,
  };
}

export function openAndroidAppSettings(): void {
  try {
    window.KromaAndroidBridge?.openAppSettings?.();
  } catch {
    // Ignore outside Android WebView
  }
}

export function setAndroidCanNavigateBack(canGoBack: boolean): void {
  try {
    window.KromaAndroidBridge?.setCanNavigateBack?.(canGoBack);
  } catch {
    // Ignore outside Android WebView
  }
}

export function requestAndroidMediaPermission(): Promise<boolean> {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.requestMediaPermission) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(hasAndroidMediaPermission());
    }, 30000);

    window.__onKromaMediaPermissionResult = (granted: boolean) => {
      clearTimeout(timer);
      delete window.__onKromaMediaPermissionResult;
      resolve(Boolean(granted));
    };

    bridge.requestMediaPermission?.();
  });
}

const deviceMediaResolvers = new Map<string, (items: AndroidDeviceMediaItem[]) => void>();
const androidFaceResolvers = new Map<
  string,
  { resolve: (data: AnalyzeFaceApiResponse) => void; reject: (err: Error) => void }
>();

if (typeof window !== "undefined") {
  window.__onKromaDeviceMedia = (requestId: string, jsonPayload: string) => {
    const cb = deviceMediaResolvers.get(requestId);
    if (!cb) return;
    deviceMediaResolvers.delete(requestId);
    try {
      const parsed = JSON.parse(jsonPayload) as AndroidDeviceMediaItem[];
      cb(Array.isArray(parsed) ? parsed : []);
    } catch {
      cb([]);
    }
  };

  window.__onKromaAndroidFaces = (requestId: string, jsonPayload: string) => {
    const entry = androidFaceResolvers.get(requestId);
    if (!entry) return;
    androidFaceResolvers.delete(requestId);
    try {
      const parsed = JSON.parse(jsonPayload) as AnalyzeFaceApiResponse & { error?: string };
      if (parsed.error) {
        entry.reject(new Error(parsed.error));
      } else {
        entry.resolve(parsed);
      }
    } catch {
      entry.reject(new Error("Invalid face detection payload from Android."));
    }
  };
}

export function fetchAndroidDeviceMedia(limit = 500): Promise<AndroidDeviceMediaItem[]> {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.listDeviceMediaAsync) {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    const reqId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const timer = setTimeout(() => {
      deviceMediaResolvers.delete(reqId);
      resolve([]);
    }, 15000);

    deviceMediaResolvers.set(reqId, (items) => {
      clearTimeout(timer);
      resolve(items);
    });

    bridge.listDeviceMediaAsync?.(reqId, limit);
  });
}

export function detectFacesOnAndroid(base64Jpeg: string): Promise<AnalyzeFaceApiResponse> {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.detectFacesAsync) {
    return Promise.reject(new Error("Android offline face detector unavailable."));
  }

  return new Promise((resolve, reject) => {
    const reqId = `face_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const timer = setTimeout(() => {
      androidFaceResolvers.delete(reqId);
      reject(new Error("On-device face detection timed out."));
    }, 20000);

    androidFaceResolvers.set(reqId, {
      resolve: (data) => {
        clearTimeout(timer);
        resolve(data);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    bridge.detectFacesAsync?.(reqId, base64Jpeg);
  });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("Failed to read file bytes."));
    reader.readAsDataURL(blob);
  });
}

export async function saveBlobViaAndroidBridge(
  blob: Blob,
  filename: string
): Promise<boolean> {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.saveFileBase64) return false;
  try {
    const base64 = await blobToBase64(blob);
    const resStr = bridge.saveFileBase64(
      base64,
      filename,
      blob.type || "application/octet-stream"
    );
    const parsed = JSON.parse(resStr) as { ok?: boolean };
    return Boolean(parsed.ok);
  } catch {
    return false;
  }
}

export function saveDataUrlViaAndroidBridge(
  dataUrl: string,
  filename: string,
  mimeType = "image/png"
): boolean {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.saveFileBase64) return false;
  try {
    const resStr = bridge.saveFileBase64(dataUrl, filename, mimeType);
    const parsed = JSON.parse(resStr) as { ok?: boolean };
    return Boolean(parsed.ok);
  } catch {
    return false;
  }
}

export async function shareBlobViaAndroidBridge(
  blob: Blob,
  filename: string,
  title: string
): Promise<boolean> {
  const bridge = window.KromaAndroidBridge;
  if (!bridge?.shareFileBase64) return false;
  try {
    const base64 = await blobToBase64(blob);
    return Boolean(
      bridge.shareFileBase64(
        base64,
        filename,
        blob.type || "application/octet-stream",
        title
      )
    );
  } catch {
    return false;
  }
}
