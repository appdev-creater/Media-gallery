import React, { useEffect, useState } from "react";
import {
  Archive,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Plus,
  Share2,
  X,
} from "lucide-react";
import { GalleryFolder, MediaItem } from "../types/gallery";
import { MediaThumb } from "./MediaThumb";
import { formatDuration } from "../lib/mediaFileSupport";
import {
  buildMediaSummaryText,
  getMediaFileExtension,
  getMediaFileName,
} from "../lib/mediaActions";

interface MediaDetailsModalProps {
  items: MediaItem[];
  folders: GalleryFolder[];
  focusRename?: boolean;
  onClose: () => void;
  onRenameItem: (id: string, newTitle: string) => Promise<void>;
  onUpdateTags: (id: string, tags: string[]) => Promise<void>;
  onMoveFolder: (id: string, folderId: string) => Promise<void>;
  onShareItems: (items: MediaItem[]) => Promise<void>;
  onDownloadItems: (items: MediaItem[]) => Promise<void>;
  onOpenViewer?: (item: MediaItem) => void;
  onNotify?: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const MediaDetailsModal: React.FC<MediaDetailsModalProps> = ({
  items,
  folders,
  focusRename = false,
  onClose,
  onRenameItem,
  onUpdateTags,
  onMoveFolder,
  onShareItems,
  onDownloadItems,
  onOpenViewer,
  onNotify,
}) => {
  const single = items.length === 1 ? items[0] : null;

  const [editingTitle, setEditingTitle] = useState(focusRename);
  const [titleDraft, setTitleDraft] = useState(single?.title ?? "");
  const [newTag, setNewTag] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    setTitleDraft(single?.title ?? "");
    setEditingTitle(focusRename);
  }, [single?.id, single?.title, focusRename]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (items.length === 0) return null;

  const folderNameLookup = (folderId: string) =>
    folders.find((f) => f.id === folderId)?.name ?? "Library";

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!single || !titleDraft.trim()) return;
    await onRenameItem(single.id, titleDraft.trim());
    setEditingTitle(false);
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!single) return;
    const clean = newTag
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (clean.length === 0) return;
    const merged = Array.from(new Set([...single.tags, ...clean]));
    await onUpdateTags(single.id, merged);
    setNewTag("");
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!single) return;
    await onUpdateTags(
      single.id,
      single.tags.filter((t) => t !== tagToRemove)
    );
  };

  const handleCopySummary = async () => {
    const text = buildMediaSummaryText(items, folderNameLookup);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      onNotify?.("Copied file details to clipboard.");
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      onNotify?.("Could not access clipboard.");
    }
  };

  const totalBytes = items.reduce((sum, i) => sum + i.sizeBytes, 0);
  const typeCounts = {
    photo: items.filter((i) => i.type === "photo").length,
    video: items.filter((i) => i.type === "video").length,
    audio: items.filter((i) => i.type === "audio").length,
    file: items.filter((i) => i.type === "file").length,
  };
  const earliest = Math.min(...items.map((i) => i.createdAt));
  const latest = Math.max(...items.map((i) => i.createdAt));
  const uniqueFormats = Array.from(
    new Set(items.map((i) => getMediaFileExtension(i).toUpperCase()))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Selected file details"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-black/10 bg-white text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#0F1014] dark:text-[#F3F4F6] md:rounded-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-zinc-300 dark:bg-white/20 md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-black/10 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-zinc-900 dark:text-white">
              {single ? "File Details" : `${items.length} Selected Files`}
            </h2>
            <p className="mt-0.5 font-mono-tabular truncate text-xs text-zinc-500 dark:text-zinc-400">
              {single
                ? `${getMediaFileName(single)} · ${formatBytes(single.sizeBytes)}`
                : `Total ${formatBytes(totalBytes)} · ${uniqueFormats.join(", ")}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            aria-label="Close file details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {single ? (
            <>
              {/* Preview + Title / Rename */}
              <div className="flex items-start gap-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-zinc-950">
                  <MediaThumb item={single} compact />
                </div>

                <div className="min-w-0 flex-1">
                  {editingTitle ? (
                    <form onSubmit={handleSaveRename} className="space-y-2">
                      <input
                        type="text"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        autoFocus
                        placeholder="Enter file title..."
                        className="h-10 w-full rounded-xl border border-[#2563EB] bg-white px-3 text-sm font-semibold text-zinc-900 focus:outline-none dark:bg-[#171922] dark:text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          className="h-8 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                        >
                          Save Name
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTitleDraft(single.title);
                            setEditingTitle(false);
                          }}
                          className="h-8 rounded-lg px-2.5 text-xs text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-white break-words">
                          {single.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setTitleDraft(single.title);
                            setEditingTitle(true);
                          }}
                          className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-black/10 px-2.5 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Rename</span>
                        </button>
                      </div>
                      <p className="mt-1 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                        {getMediaFileExtension(single).toUpperCase()} · {single.type}
                        {single.isVaulted ? " · Vaulted" : ""}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Quick Folder Assignment */}
              <div className="flex items-center justify-between gap-3 border-y border-black/10 py-3 dark:border-white/10">
                <label
                  htmlFor="detail-folder-select"
                  className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                >
                  Album Folder
                </label>
                <select
                  id="detail-folder-select"
                  value={single.folderId}
                  onChange={(e) => onMoveFolder(single.id, e.target.value)}
                  className="h-9 rounded-lg border border-black/10 bg-zinc-50 px-3 text-xs font-medium text-zinc-900 dark:border-white/10 dark:bg-[#171922] dark:text-white"
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Technical Specs */}
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">File Name</dt>
                  <dd className="font-mono-tabular truncate text-right text-zinc-900 dark:text-zinc-100">
                    {getMediaFileName(single)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Format & MIME</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {getMediaFileExtension(single).toUpperCase()} · {single.mimeType}
                  </dd>
                </div>
                {(single.type === "photo" || single.type === "video") &&
                  single.isPreviewable !== false && (
                    <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                      <dt className="text-zinc-500 dark:text-zinc-400">Resolution</dt>
                      <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                        {single.width} × {single.height} px
                      </dd>
                    </div>
                  )}
                {single.durationSec && (
                  <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Duration</dt>
                    <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                      {formatDuration(single.durationSec)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">File Size</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {formatBytes(single.sizeBytes)} ({single.sizeBytes.toLocaleString()} B)
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Created</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {new Date(single.createdAt).toLocaleString()}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Offline Store</dt>
                  <dd className="text-right text-zinc-900 dark:text-zinc-100">
                    {single.hasBlob ? "IndexedDB Binary Blob" : "Offline Local Asset"}
                  </dd>
                </div>
                {single.exif?.camera && (
                  <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Camera & Lens</dt>
                    <dd className="text-right text-zinc-900 dark:text-zinc-100">
                      {single.exif.camera}
                      {single.exif.lens ? ` · ${single.exif.lens}` : ""}
                    </dd>
                  </div>
                )}
                {single.exif?.iso && (
                  <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Exposure</dt>
                    <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                      ISO {single.exif.iso} · {single.exif.aperture} · {single.exif.shutter}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Editable Tags */}
              <div>
                <div className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Tags
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-600 dark:text-zinc-300">
                  {single.tags.length === 0 ? (
                    <span className="text-zinc-400">No tags yet</span>
                  ) : (
                    single.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="group inline-flex items-center gap-1 text-zinc-700 hover:text-rose-500 dark:text-zinc-300 dark:hover:text-rose-400"
                        title={`Remove "${tag}"`}
                      >
                        <span>#{tag}</span>
                        <X className="h-3 w-3 opacity-55 group-hover:opacity-100" />
                      </button>
                    ))
                  )}
                </div>
                <form onSubmit={handleAddTag} className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Add tag (e.g. vacation, raw)..."
                    className="h-9 flex-1 rounded-lg border border-black/10 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#2563EB] focus:outline-none dark:border-white/10 dark:bg-[#171922] dark:text-white"
                  />
                  <button
                    type="submit"
                    className="flex h-9 items-center gap-1 rounded-lg border border-black/10 px-3 text-xs font-medium text-zinc-800 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            /* Multi-File Summary */
            <>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Selected Items</dt>
                  <dd className="font-mono-tabular text-zinc-900 dark:text-zinc-100">
                    {items.length} files
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Combined Size</dt>
                  <dd className="font-mono-tabular text-zinc-900 dark:text-zinc-100">
                    {formatBytes(totalBytes)} ({totalBytes.toLocaleString()} B)
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Breakdown</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {[
                      typeCounts.photo ? `${typeCounts.photo} photo` : "",
                      typeCounts.video ? `${typeCounts.video} video` : "",
                      typeCounts.audio ? `${typeCounts.audio} audio` : "",
                      typeCounts.file ? `${typeCounts.file} file` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Formats</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {uniqueFormats.join(", ")}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-black/5 pb-2 dark:border-white/5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Date Span</dt>
                  <dd className="font-mono-tabular text-right text-zinc-900 dark:text-zinc-100">
                    {new Date(earliest).toLocaleDateString()} –{" "}
                    {new Date(latest).toLocaleDateString()}
                  </dd>
                </div>
              </dl>

              <div>
                <div className="mb-2 text-xs font-semibold text-zinc-900 dark:text-white">
                  Selected Queue ({items.length})
                </div>
                <div className="max-h-52 divide-y divide-black/10 overflow-y-auto rounded-xl border border-black/10 dark:divide-white/10 dark:border-white/10">
                  {items.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-950">
                        <MediaThumb item={item} compact />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-zinc-900 dark:text-white">
                          {item.title}
                        </div>
                        <div className="font-mono-tabular truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {getMediaFileExtension(item).toUpperCase()} · {formatBytes(item.sizeBytes)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-black/10 px-5 py-3.5 dark:border-white/10">
          <button
            type="button"
            onClick={handleCopySummary}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 px-3 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap"
          >
            {copiedSummary ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedSummary ? "Copied" : "Copy Info"}</span>
          </button>

          <button
            type="button"
            onClick={() => onDownloadItems(items)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 px-3 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap"
          >
            {items.length > 1 ? (
              <Archive className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{items.length > 1 ? "Save ZIP" : "Save File"}</span>
          </button>

          {single && onOpenViewer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenViewer(single);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 px-3 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onShareItems(items)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share</span>
          </button>
        </div>
      </div>
    </div>
  );
};
