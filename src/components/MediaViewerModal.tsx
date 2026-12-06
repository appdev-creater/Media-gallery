import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  File as FileIcon,
  Film,
  FolderInput,
  Heart,
  Image as ImageIcon,
  Info,
  Lock,
  Music,
  Play,
  Plus,
  RotateCcw,
  ScanFace,
  Share2,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FaceProfile, GalleryFolder, MediaItem } from "../types/gallery";
import { buildCssFilterString } from "../lib/imageProcessor";
import { formatDuration } from "../lib/mediaFileSupport";
import { buildMediaSummaryText } from "../lib/mediaActions";

interface MediaViewerModalProps {
  item: MediaItem;
  items: MediaItem[];
  folders: GalleryFolder[];
  profiles: FaceProfile[];
  onClose: () => void;
  onSelectItem: (item: MediaItem) => void;
  onToggleFavorite: (id: string) => void;
  onToggleVault: (id: string) => void;
  onMoveFolder: (id: string, folderId: string) => void;
  onRenameItem: (id: string, newTitle: string) => Promise<void>;
  onUpdateTags: (id: string, tags: string[]) => Promise<void>;
  onDuplicateItem: (id: string) => Promise<void>;
  onShareItem: (item: MediaItem) => Promise<void>;
  onDelete: (id: string) => void;
  onOpenEditor: (item: MediaItem) => void;
  onOpenFaceCutout: (item: MediaItem) => void;
  onOpenFaceProfile: (profileId: string) => void;
  onStartSlideshow: (startItem: MediaItem) => void;
  onNotify?: (msg: string) => void;
}

export const MediaViewerModal: React.FC<MediaViewerModalProps> = ({
  item,
  items,
  folders,
  profiles,
  onClose,
  onSelectItem,
  onToggleFavorite,
  onToggleVault,
  onMoveFolder,
  onRenameItem,
  onUpdateTags,
  onDuplicateItem,
  onShareItem,
  onDelete,
  onOpenEditor,
  onOpenFaceCutout,
  onOpenFaceProfile,
  onStartSlideshow,
  onNotify,
}) => {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [swipeDx, setSwipeDx] = useState(0);
  const [immersive, setImmersive] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [showFaceBoxes, setShowFaceBoxes] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(item.title);
  const [newTagDraft, setNewTagDraft] = useState("");
  const [copiedInfo, setCopiedInfo] = useState(false);

  const isPreviewablePhoto = item.type === "photo" && item.isPreviewable !== false;
  const extLabel = (
    item.fileExtension ||
    item.mimeType.split("/")[1]?.split(";")[0] ||
    item.type
  ).toUpperCase();

  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const movedDuringPointerRef = useRef<boolean>(false);
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentIndex = items.findIndex((i) => i.id === item.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < items.length - 1;

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSwipeDx(0);
  }, []);

  useEffect(() => {
    resetZoom();
    setShowMoveMenu(false);
    setVideoError(false);
    setEditingTitle(false);
    setTitleDraft(item.title);
  }, [item.id, item.title, resetZoom]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showInfo) setShowInfo(false);
        else onClose();
      }
      if (e.key === "ArrowLeft" && hasPrev) onSelectItem(items[currentIndex - 1]);
      if (e.key === "ArrowRight" && hasNext) onSelectItem(items[currentIndex + 1]);
      if (e.key === "+" || e.key === "=") setScale((s) => Math.min(5, +(s + 0.5).toFixed(2)));
      if (e.key === "-") {
        setScale((s) => {
          const next = Math.max(1, +(s - 0.5).toFixed(2));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [currentIndex, hasNext, hasPrev, items, onClose, onSelectItem, showInfo]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!isPreviewablePhoto) return;
    e.preventDefault();
    const delta = -e.deltaY * 0.0022;
    setScale((prev) => {
      const next = Math.min(5, Math.max(1, +(prev + delta).toFixed(2)));
      if (next <= 1.02) {
        setOffset({ x: 0, y: 0 });
        return 1;
      }
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("video,audio,button,a")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    movedDuringPointerRef.current = false;

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        ox: offset.x,
        oy: offset.y,
      };
    } else if (pointersRef.current.size === 2 && isPreviewablePhoto) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartScaleRef.current = scale;
      dragStartRef.current = null;
      setSwipeDx(0);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
      movedDuringPointerRef.current = true;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / Math.max(10, pinchStartDistRef.current);
      const nextScale = Math.min(5, Math.max(1, +(pinchStartScaleRef.current * ratio).toFixed(2)));
      setScale(nextScale);
      if (nextScale <= 1.02) setOffset({ x: 0, y: 0 });
      return;
    }

    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 8) {
        movedDuringPointerRef.current = true;
      }
      if (scale > 1.02) {
        setOffset({
          x: dragStartRef.current.ox + dx,
          y: dragStartRef.current.oy + dy,
        });
      } else if (Math.abs(dx) > Math.abs(dy) * 1.1) {
        setSwipeDx(dx);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const startDrag = dragStartRef.current;
    const wasMoved = movedDuringPointerRef.current;
    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }

    if (pointersRef.current.size === 0) {
      // Check horizontal swipe navigation when unzoomed
      if (scale <= 1.02 && startDrag) {
        const dx = e.clientX - startDrag.x;
        const dy = e.clientY - startDrag.y;
        if (Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          setSwipeDx(0);
          if (dx > 0 && hasPrev) {
            onSelectItem(items[currentIndex - 1]);
          } else if (dx < 0 && hasNext) {
            onSelectItem(items[currentIndex + 1]);
          }
          dragStartRef.current = null;
          return;
        }
      }
      setSwipeDx(0);
      dragStartRef.current = null;

      // Single-tap vs Double-tap detection
      if (!wasMoved) {
        if (isPreviewablePhoto) {
          const now = Date.now();
          if (now - lastTapRef.current < 240) {
            if (singleTapTimerRef.current) {
              clearTimeout(singleTapTimerRef.current);
              singleTapTimerRef.current = null;
            }
            lastTapRef.current = 0;
            if (scale > 1.2) {
              resetZoom();
            } else {
              setScale(2.5);
            }
          } else {
            lastTapRef.current = now;
            singleTapTimerRef.current = setTimeout(() => {
              setImmersive((v) => !v);
              singleTapTimerRef.current = null;
            }, 240);
          }
        } else {
          setImmersive((v) => !v);
        }
      }
    }
  };

  const handleDownload = () => {
    const ext =
      item.fileExtension ||
      (item.type === "video" ? "webm" : item.type === "audio" ? "mp3" : "jpg");
    const a = document.createElement("a");
    a.href = item.src;
    a.download = `${item.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const folderName = folders.find((f) => f.id === item.folderId)?.name ?? "Library";
  const formatBytes = (b: number) =>
    b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;

  const handleCopyDetails = async () => {
    const summary = buildMediaSummaryText(
      [item],
      (fid) => folders.find((f) => f.id === fid)?.name ?? "Library"
    );
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedInfo(true);
      onNotify?.("Copied file details to clipboard.");
      setTimeout(() => setCopiedInfo(false), 2000);
    } catch {
      onNotify?.("Could not access clipboard.");
    }
  };

  const infoContent = (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">Media Details</h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopyDetails}
            className="flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white"
            title="Copy details"
          >
            {copiedInfo ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedInfo ? "Copied" : "Copy Info"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowInfo(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white md:hidden"
            aria-label="Close details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inline Rename Title */}
      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        {editingTitle ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!titleDraft.trim()) return;
              await onRenameItem(item.id, titleDraft.trim());
              setEditingTitle(false);
            }}
            className="space-y-2"
          >
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              autoFocus
              className="h-9 w-full rounded-lg border border-[#2563EB] bg-black px-2.5 text-xs font-medium text-white focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="h-7 rounded-md bg-[#2563EB] px-2.5 text-[11px] font-semibold text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(item.title);
                  setEditingTitle(false);
                }}
                className="h-7 rounded-md px-2 text-[11px] text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold text-white">{item.title}</span>
            <button
              type="button"
              onClick={() => {
                setTitleDraft(item.title);
                setEditingTitle(true);
              }}
              className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-white/15 px-2 text-[11px] text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <Edit3 className="h-3 w-3" />
              <span>Rename</span>
            </button>
          </div>
        )}
      </div>

      <dl className="mt-4 space-y-2.5 text-xs">
        <div className="flex justify-between border-b border-white/10 pb-2">
          <dt className="text-zinc-400">Folder</dt>
          <dd className="text-zinc-100">{folderName}</dd>
        </div>
        <div className="flex justify-between border-b border-white/10 pb-2">
          <dt className="text-zinc-400">Format</dt>
          <dd className="font-mono-tabular text-zinc-100">
            {extLabel} ({item.mimeType})
          </dd>
        </div>
        {item.type !== "audio" && item.type !== "file" && item.isPreviewable !== false && (
          <div className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-zinc-400">Dimensions</dt>
            <dd className="font-mono-tabular text-zinc-100">
              {item.width} × {item.height} px
            </dd>
          </div>
        )}
        {item.durationSec && (
          <div className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-zinc-400">Duration</dt>
            <dd className="font-mono-tabular text-zinc-100">
              {formatDuration(item.durationSec)}
            </dd>
          </div>
        )}
        <div className="flex justify-between border-b border-white/10 pb-2">
          <dt className="text-zinc-400">File Size</dt>
          <dd className="font-mono-tabular text-zinc-100">{formatBytes(item.sizeBytes)}</dd>
        </div>
        <div className="flex justify-between border-b border-white/10 pb-2">
          <dt className="text-zinc-400">Captured</dt>
          <dd className="font-mono-tabular text-zinc-100">
            {new Date(item.createdAt).toLocaleDateString()}
          </dd>
        </div>
        {item.exif?.camera && (
          <div className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-zinc-400">Camera</dt>
            <dd className="text-zinc-100">{item.exif.camera}</dd>
          </div>
        )}
        {item.exif?.lens && (
          <div className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-zinc-400">Optics</dt>
            <dd className="font-mono-tabular text-zinc-100">{item.exif.lens}</dd>
          </div>
        )}
        {item.exif?.iso && (
          <div className="flex justify-between border-b border-white/10 pb-2">
            <dt className="text-zinc-400">Exposure</dt>
            <dd className="font-mono-tabular text-zinc-100">
              ISO {item.exif.iso} · {item.exif.aperture} · {item.exif.shutter}
            </dd>
          </div>
        )}
      </dl>

      {item.detectedFaces && item.detectedFaces.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Detected Faces</span>
            <button
              type="button"
              onClick={() => setShowFaceBoxes((v) => !v)}
              className="text-xs text-[#60A5FA] hover:underline"
            >
              {showFaceBoxes ? "Hide Boxes" : "Show Boxes"}
            </button>
          </div>
          <ul className="mt-2.5 space-y-2">
            {item.detectedFaces.map((f) => {
              const matchedProfile = f.profileId
                ? profiles.find((p) => p.id === f.profileId)
                : undefined;

              return (
                <li
                  key={f.id}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {matchedProfile?.coverCutoutUrl && (
                        <div className="alpha-checkerboard h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-white/10 p-0.5">
                          <img
                            src={matchedProfile.coverCutoutUrl}
                            alt={matchedProfile.name}
                            className="h-full w-full object-contain"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">
                          {matchedProfile?.name || f.suggestedName || "Detected Subject"}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-zinc-400">
                          {f.angleCategory} · Yaw {f.yawDeg}° · {f.confidence}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenFaceCutout(item)}
                      className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB]/20 px-2.5 text-[11px] font-medium text-[#60A5FA] hover:bg-[#2563EB]/30"
                    >
                      <ScanFace className="h-3.5 w-3.5" />
                      <span>Cutout Studio</span>
                    </button>
                    {matchedProfile && (
                      <button
                        type="button"
                        onClick={() => onOpenFaceProfile(matchedProfile.id)}
                        className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open Profile</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-5">
        <span className="text-xs font-semibold text-white">Tags</span>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
          {item.tags.length === 0 ? (
            <span>No tags</span>
          ) : (
            item.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  onUpdateTags(
                    item.id,
                    item.tags.filter((t) => t !== tag)
                  )
                }
                className="inline-flex items-center gap-1 hover:text-rose-400"
                title={`Remove "${tag}"`}
              >
                <span>#{tag}</span>
                <X className="h-3 w-3 opacity-60" />
              </button>
            ))
          )}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const clean = newTagDraft
              .split(",")
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean);
            if (clean.length === 0) return;
            await onUpdateTags(item.id, Array.from(new Set([...item.tags, ...clean])));
            setNewTagDraft("");
          }}
          className="mt-2 flex items-center gap-1.5"
        >
          <input
            type="text"
            value={newTagDraft}
            onChange={(e) => setNewTagDraft(e.target.value)}
            placeholder="Add tag..."
            className="h-8 flex-1 rounded-lg border border-white/15 bg-black px-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#2563EB] focus:outline-none"
          />
          <button
            type="submit"
            className="flex h-8 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
          >
            <Plus className="h-3 w-3" />
            <span>Add</span>
          </button>
        </form>
      </div>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black text-[#F3F4F6]"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      {/* Top Action Bar (auto-hides in immersive mode) */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 border-b border-white/10 bg-black/75 px-4 py-3 backdrop-blur-md transition-all duration-200 md:px-6 ${
          immersive
            ? "pointer-events-none -translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-white md:text-base">
            {item.title}
          </h2>
          <p className="font-mono-tabular truncate text-xs text-zinc-400">
            {folderName} ·{" "}
            {item.type === "audio" || item.type === "file" || item.isPreviewable === false
              ? extLabel
              : `${item.width} × ${item.height}`}
            {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ""}
            {" · "}
            {formatBytes(item.sizeBytes)}
            {isPreviewablePhoto ? ` · ${Math.round(scale * 100)}%` : ""}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isPreviewablePhoto && (
            <>
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(1, +(s - 0.5).toFixed(2)))}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
                title="Zoom Out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(5, +(s + 0.5).toFixed(2)))}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
                title="Zoom In"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              {scale > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Fit
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
              showInfo ? "bg-[#2563EB] text-white" : "text-zinc-300 hover:bg-white/10 hover:text-white"
            }`}
            title="EXIF & Details"
          >
            <Info className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
            title="Close (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Gesture Zoom & Horizontal Swipe Stage */}
      <div className="relative flex flex-1 overflow-hidden">
        <div
          ref={stageRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative flex flex-1 items-center justify-center overflow-hidden select-none ${
            isPreviewablePhoto
              ? scale > 1
                ? "cursor-grab active:cursor-grabbing touch-none"
                : "cursor-zoom-in touch-none"
              : "touch-pan-y"
          }`}
        >
          {item.type === "video" ? (
            videoError ? (
              <div className="mx-4 flex max-w-md flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-8 text-center shadow-2xl">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2563EB]/15 text-[#60A5FA]">
                  <Film className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{item.title}</h3>
                <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                  {extLabel} · {formatBytes(item.sizeBytes)}
                </p>
                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  This video container or codec cannot be decoded directly by the embedded browser engine. It is safely stored offline and ready to export or play externally.
                </p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="mt-5 flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Download className="h-4 w-4" />
                  <span>Save {extLabel} File</span>
                </button>
              </div>
            ) : (
              <video
                src={item.src}
                controls
                autoPlay
                loop
                playsInline
                onError={() => setVideoError(true)}
                className="max-h-[84vh] max-w-[96vw] rounded-lg bg-black shadow-2xl"
              />
            )
          ) : item.type === "audio" ? (
            <div
              className="mx-4 flex w-full max-w-md flex-col items-center rounded-3xl border border-white/15 bg-gradient-to-b from-[#131826] to-[#0B0C10] p-8 text-center shadow-2xl"
              style={{ transform: `translate3d(${swipeDx}px, 0, 0)` }}
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-white/10 bg-[#2563EB]/15 text-[#60A5FA]">
                <Music className="h-11 w-11" />
              </div>
              <h3 className="mt-5 max-w-full truncate text-base font-semibold text-white">
                {item.title}
              </h3>
              <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                {extLabel}
                {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ""} ·{" "}
                {formatBytes(item.sizeBytes)}
              </p>
              <audio src={item.src} controls autoPlay className="mt-6 w-full" />
            </div>
          ) : !isPreviewablePhoto ? (
            <div
              className="mx-4 flex max-w-md flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-8 text-center shadow-2xl"
              style={{ transform: `translate3d(${swipeDx}px, 0, 0)` }}
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-200">
                {item.type === "photo" ? (
                  <ImageIcon className="h-9 w-9 text-[#60A5FA]" />
                ) : (
                  <FileIcon className="h-9 w-9 text-[#60A5FA]" />
                )}
              </div>
              <h3 className="mt-4 max-w-full truncate text-base font-semibold text-white">
                {item.title}
              </h3>
              <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                {extLabel} · {item.mimeType} · {formatBytes(item.sizeBytes)}
              </p>
              <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                Stored offline in full original fidelity. Save or open in a native RAW/media viewer for full inspection.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="mt-5 flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" />
                <span>Save Original {extLabel}</span>
              </button>
            </div>
          ) : (
            <div
              className="relative flex items-center justify-center transition-transform duration-75 ease-out"
              style={{
                transform: `translate3d(${offset.x + swipeDx}px, ${offset.y}px, 0) scale(${scale})`,
              }}
            >
              <img
                src={item.src}
                alt={item.title}
                referrerPolicy="no-referrer"
                draggable={false}
                style={{ filter: buildCssFilterString(item.edits) }}
                className="max-h-screen max-w-screen object-contain"
              />

              {showFaceBoxes &&
                item.detectedFaces?.map((face) => (
                  <div
                    key={face.id}
                    style={{
                      left: `${face.boundingBox.x / 10}%`,
                      top: `${face.boundingBox.y / 10}%`,
                      width: `${face.boundingBox.width / 10}%`,
                      height: `${face.boundingBox.height / 10}%`,
                    }}
                    className="pointer-events-none absolute rounded-lg border-2 border-[#3B82F6] shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
                  >
                    <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-[#0B0C0F]/90 px-2 py-0.5 text-[11px] font-medium text-white">
                      {face.suggestedName || "Face"} · {face.angleCategory}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {/* Previous / Next Navigation Arrows */}
          {!immersive && hasPrev && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectItem(items[currentIndex - 1]);
              }}
              className="hidden sm:flex absolute left-3 top-1/2 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              aria-label="Previous item"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {!immersive && hasNext && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectItem(items[currentIndex + 1]);
              }}
              className="hidden sm:flex absolute right-3 top-1/2 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              aria-label="Next item"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}

          {!immersive && isPreviewablePhoto && scale === 1 && !showInfo && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/60 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur-sm">
              Tap to hide bars · Swipe for next · Pinch or double-tap to zoom
            </div>
          )}
        </div>

        {/* Desktop Right Side Sheet */}
        {showInfo && (
          <aside className="hidden md:block w-80 shrink-0 overflow-y-auto border-l border-white/10 bg-[#0F1014] p-5 pt-20">
            {infoContent}
          </aside>
        )}
      </div>

      {/* Mobile Bottom Sheet for Details & Tappable Faces */}
      {showInfo && (
        <div className="fixed inset-0 z-40 flex items-end bg-black/55 md:hidden" onClick={() => setShowInfo(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[75vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#0F1014] px-5 pb-8 pt-3 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
            {infoContent}
          </div>
        </div>
      )}

      {/* Bottom Action Dock (auto-hides in immersive mode) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 border-t border-white/10 bg-black/80 px-3 py-2.5 backdrop-blur-md transition-all duration-200 md:px-6 ${
          immersive
            ? "pointer-events-none translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        {showMoveMenu && (
          <div className="absolute bottom-full left-1/2 mb-2 w-64 -translate-x-1/2 rounded-xl border border-white/15 bg-[#121318] p-2 shadow-2xl">
            <div className="px-2 py-1 text-xs font-medium text-zinc-400">Move to Folder</div>
            <div className="mt-1 max-h-48 overflow-y-auto">
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    onMoveFolder(item.id, folder.id);
                    setShowMoveMenu(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    folder.id === item.folderId
                      ? "bg-[#2563EB] text-white"
                      : "text-zinc-200 hover:bg-white/10"
                  }`}
                >
                  <span className="truncate">{folder.name}</span>
                  {folder.id === item.folderId && <span>Current</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mx-auto flex max-w-4xl items-center justify-between gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              item.isFavorite ? "text-rose-400" : "text-zinc-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Heart className={`h-4 w-4 ${item.isFavorite ? "fill-rose-500 text-rose-500" : ""}`} />
            <span>{item.isFavorite ? "Favorited" : "Favorite"}</span>
          </button>

          {isPreviewablePhoto && (
            <>
              <button
                type="button"
                onClick={() => onOpenEditor(item)}
                className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Edit & Filter</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenFaceCutout(item)}
                className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#2563EB]/20 px-3 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/30 whitespace-nowrap"
              >
                <ScanFace className="h-4 w-4" />
                <span>Face Cutout (65%)</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onStartSlideshow(item)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            <span>Slideshow</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMoveMenu((v) => !v)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            <FolderInput className="h-4 w-4" />
            <span>Folder</span>
          </button>

          <button
            type="button"
            onClick={() => onShareItem(item)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#2563EB]/20 px-3 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#2563EB]/30 whitespace-nowrap"
          >
            <Share2 className="h-4 w-4" />
            <span>Share</span>
          </button>

          <button
            type="button"
            onClick={() => onDuplicateItem(item.id)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            <Copy className="h-4 w-4" />
            <span>Copy</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleVault(item.id)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            {item.isVaulted ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            <span>{item.isVaulted ? "Unvault" : "Vault"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(item.id)}
            className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/15 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
};
