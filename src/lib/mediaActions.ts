import JSZip from "jszip";
import { MediaItem } from "../types/gallery";
import { triggerBlobDownload } from "./zipExporter";
import { isAndroidNativeApp, shareBlobViaAndroidBridge } from "./androidBridge";

function sanitizeFileSegment(text: string): string {
  return (
    text
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, "_")
      .replace(/^_+|_+$/g, "") || "media_file"
  );
}

export function getMediaFileExtension(item: MediaItem): string {
  if (item.fileExtension) return item.fileExtension.toLowerCase();
  const mimeSub = item.mimeType.split("/")[1]?.split(";")[0]?.toLowerCase();
  if (mimeSub && mimeSub !== "octet-stream") {
    if (mimeSub === "jpeg") return "jpg";
    if (mimeSub === "quicktime") return "mov";
    if (mimeSub === "x-matroska") return "mkv";
    return mimeSub;
  }
  if (item.type === "video") return "mp4";
  if (item.type === "audio") return "mp3";
  if (item.type === "photo") return "jpg";
  return "bin";
}

export function getMediaFileName(item: MediaItem): string {
  const base = sanitizeFileSegment(item.title);
  const ext = getMediaFileExtension(item);
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

export async function mediaItemToBlob(item: MediaItem): Promise<Blob> {
  const res = await fetch(item.src);
  if (!res.ok) {
    throw new Error(`Could not read "${item.title}" bytes.`);
  }
  return res.blob();
}

export async function exportMediaItemsZip(
  items: MediaItem[],
  archiveName = "kroma_selected_media"
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();
  const manifestEntries: Array<{
    id: string;
    fileName: string;
    title: string;
    type: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }> = [];

  for (const item of items) {
    const rawName = getMediaFileName(item);
    const count = usedNames.get(rawName) ?? 0;
    usedNames.set(rawName, count + 1);

    const ext = getMediaFileExtension(item);
    const uniqueName =
      count === 0
        ? rawName
        : `${rawName.replace(new RegExp(`\\.${ext}$`, "i"), "")}_${count + 1}.${ext}`;

    const blob = await mediaItemToBlob(item);
    zip.file(uniqueName, blob);

    manifestEntries.push({
      id: item.id,
      fileName: uniqueName,
      title: item.title,
      type: item.type,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      createdAt: new Date(item.createdAt).toISOString(),
    });
  }

  zip.file(
    "media_manifest.json",
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        totalItems: items.length,
        items: manifestEntries,
      },
      null,
      2
    )
  );

  const zipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  triggerBlobDownload(zipBlob, `${archiveName}.zip`);
}

export async function downloadMediaItems(items: MediaItem[]): Promise<string> {
  if (items.length === 0) return "No files selected.";
  if (items.length === 1) {
    const item = items[0];
    const filename = getMediaFileName(item);
    const blob = await mediaItemToBlob(item);
    triggerBlobDownload(blob, filename);
    return `Saved "${filename}".`;
  }
  await exportMediaItemsZip(items, `kroma_selected_${items.length}_files`);
  return `Saved ${items.length} files as ZIP archive.`;
}

export async function shareMediaItems(items: MediaItem[]): Promise<{
  status: "shared" | "cancelled" | "fallback";
  message: string;
}> {
  if (items.length === 0) {
    return { status: "fallback", message: "No files selected to share." };
  }

  try {
    if (isAndroidNativeApp()) {
      if (items.length === 1) {
        const blob = await mediaItemToBlob(items[0]);
        const ok = await shareBlobViaAndroidBridge(
          blob,
          getMediaFileName(items[0]),
          items[0].title
        );
        if (ok) {
          return { status: "shared", message: `Opened share sheet for "${items[0].title}".` };
        }
      } else {
        const zip = new JSZip();
        for (const item of items) {
          const blob = await mediaItemToBlob(item);
          zip.file(getMediaFileName(item), blob);
        }
        const zipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
        const ok = await shareBlobViaAndroidBridge(
          zipBlob,
          `kroma_shared_${items.length}_files.zip`,
          `Share ${items.length} files`
        );
        if (ok) {
          return {
            status: "shared",
            message: `Opened share sheet for ${items.length} files.`,
          };
        }
      }
    }

    const files: File[] = [];
    for (const item of items) {
      const blob = await mediaItemToBlob(item);
      files.push(
        new File([blob], getMediaFileName(item), {
          type: blob.type || item.mimeType || "application/octet-stream",
        })
      );
    }

    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
      share?: (data?: ShareData) => Promise<void>;
    };

    if (
      typeof nav.share === "function" &&
      (!nav.canShare || nav.canShare({ files }))
    ) {
      await nav.share({
        files,
        title: items.length === 1 ? items[0].title : `${items.length} Media Files`,
        text:
          items.length === 1
            ? `Shared from Kroma Vault (${getMediaFileName(items[0])})`
            : `Shared ${items.length} files from Kroma Vault`,
      });
      return {
        status: "shared",
        message:
          items.length === 1
            ? `Shared "${items[0].title}".`
            : `Shared ${items.length} files.`,
      };
    }

    // Text share fallback if device supports share() without file attachments
    if (typeof nav.share === "function" && items.length === 1) {
      await downloadMediaItems(items);
      return {
        status: "fallback",
        message: `Browser cannot attach files to share sheet — downloaded "${getMediaFileName(items[0])}" so you can share it directly.`,
      };
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return { status: "cancelled", message: "" };
    }
    // Fall through to offline file/ZIP download fallback
  }

  const fallbackMsg = await downloadMediaItems(items);
  return {
    status: "fallback",
    message: `Share sheet unavailable here — ${fallbackMsg}`,
  };
}

export function buildMediaSummaryText(
  items: MediaItem[],
  folderNameLookup: (folderId: string) => string
): string {
  if (items.length === 1) {
    const item = items[0];
    const lines = [
      `Title: ${item.title}`,
      `File: ${getMediaFileName(item)}`,
      `Type: ${item.type.toUpperCase()} (${item.mimeType})`,
      `Folder: ${folderNameLookup(item.folderId)}`,
      `Size: ${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB (${item.sizeBytes} bytes)`,
      `Created: ${new Date(item.createdAt).toLocaleString()}`,
    ];
    if (item.type === "photo" || item.type === "video") {
      lines.push(`Dimensions: ${item.width} x ${item.height} px`);
    }
    if (item.durationSec) {
      lines.push(`Duration: ${item.durationSec}s`);
    }
    if (item.tags.length > 0) {
      lines.push(`Tags: ${item.tags.join(", ")}`);
    }
    if (item.exif?.camera) {
      lines.push(`Camera: ${item.exif.camera}${item.exif.lens ? ` · ${item.exif.lens}` : ""}`);
    }
    return lines.join("\n");
  }

  const totalBytes = items.reduce((sum, i) => sum + i.sizeBytes, 0);
  return [
    `Selected Files: ${items.length}`,
    `Total Size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
    `Items: ${items.map((i) => getMediaFileName(i)).join(", ")}`,
  ].join("\n");
}
