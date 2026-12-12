import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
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
  MoreVertical,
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
import { buildMediaSummaryText, downloadMediaItems } from "../lib/mediaActions";
import { MobileBottomSheet, MobileMenuPageView } from "./MobileBottomSheet";
import { pushBackHandler } from "../lib/backRegistry";
import { MediaThumb } from "./MediaThumb";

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
  const [swipeDy, setSwipeDy] = useState(0);
  const [isGestureActive, setIsGestureActive] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [showMoreSheet, setShowMoreSheet] = useState(false);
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
  const activeFilmThumbRef = useRef<HTMLButtonElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    ox: number;
    oy: number;
    time: number;
  } | null>(null);
  const gestureLockRef = useRef<"x" | "y" | null>(null);
  const movedDuringPointerRef = useRef<boolean>(false);
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentIndex = items.findIndex((i) => i.id === item.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < items.length - 1;
  const prevItem = hasPrev ? items[currentIndex - 1] : null;
  const nextItem = hasNext ? items[currentIndex + 1] : null;

  const clampOffset = useCallback((ox: number, oy: number, targetScale: number) => {
    if (targetScale <= 1.02) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const maxX = rect ? ((targetScale - 1) * rect.width) / 2 : 500;
    const maxY = rect ? ((targetScale - 1) * rect.height) / 2 : 500;
    return {
      x: Math.max(-maxX, Math.min(maxX, ox)),
      y: Math.max(-maxY, Math.min(maxY, oy)),
    };
  }, []);

  const zoomAtPoint = useCallback(
    (nextScale: number, clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || nextScale <= 1.02) {
        setScale(1);
        setOffset({ x: 0, y: 0 });
        return;
      }
      const dxFromCenter = clientX - (rect.left + rect.width / 2);
      const dyFromCenter = clientY - (rect.top + rect.height / 2);
      const nextOffset = clampOffset(
        -dxFromCenter * (nextScale - 1) * 0.65,
        -dyFromCenter * (nextScale - 1) * 0.65,
        nextScale
      );
      setScale(nextScale);
      setOffset(nextOffset);
    },
    [clampOffset]
  );

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSwipeDx(0);
    setSwipeDy(0);
    setIsGestureActive(false);
    gestureLockRef.current = null;
  }, []);

  useEffect(() => {
    resetZoom();
    setShowMoveMenu(false);
    setShowMoreSheet(false);
    setVideoError(false);
    setEditingTitle(false);
    setTitleDraft(item.title);
    activeFilmThumbRef.current?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [item.id, item.title, resetZoom]);

  useEffect(() => {
    return pushBackHandler(() => {
      if (showMoveMenu) {
        setShowMoveMenu(false);
        return true;
      }
      if (showMoreSheet) {
        setShowMoreSheet(false);
        return true;
      }
      if (showInfo) {
        setShowInfo(false);
        return true;
      }
      if (scale > 1.05) {
        resetZoom();
        return true;
      }
      onClose();
      return true;
    });
  }, [onClose, resetZoom, scale, showInfo, showMoreSheet, showMoveMenu]);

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
          else setOffset((prev) => clampOffset(prev.x, prev.y, next));
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [clampOffset, currentIndex, hasNext, hasPrev, items, onClose, onSelectItem, showInfo]);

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
      gestureLockRef.current = null;
      setIsGestureActive(true);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        ox: offset.x,
        oy: offset.y,
        time: Date.now(),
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
      gestureLockRef.current = null;
      setSwipeDx(0);
      setSwipeDy(0);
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
      setOffset((prev) => clampOffset(prev.x, prev.y, nextScale));
      return;
    }

    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 8) {
        movedDuringPointerRef.current = true;
      }
      if (scale > 1.02) {
        setOffset(
          clampOffset(
            dragStartRef.current.ox + dx,
            dragStartRef.current.oy + dy,
            scale
          )
        );
      } else {
        if (!gestureLockRef.current && Math.hypot(dx, dy) > 10) {
          gestureLockRef.current =
            Math.abs(dx) >= Math.abs(dy) * 1.1 ? "x" : "y";
        }
        if (gestureLockRef.current === "x") {
          const noNeighbor = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext);
          setSwipeDx(noNeighbor ? dx * 0.28 : dx);
          setSwipeDy(0);
        } else if (gestureLockRef.current === "y") {
          setSwipeDx(0);
          setSwipeDy(dy > 0 ? dy : dy * 0.45);
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const startDrag = dragStartRef.current;
    const wasMoved = movedDuringPointerRef.current;
    const lock = gestureLockRef.current;
    pointersRef.current.delete(e.pointerId);

    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }

    if (pointersRef.current.size === 0) {
      setIsGestureActive(false);
      gestureLockRef.current = null;

      if (scale <= 1.02 && startDrag) {
        const dx = e.clientX - startDrag.x;
        const dy = e.clientY - startDrag.y;
        const elapsed = Math.max(1, Date.now() - startDrag.time);
        const vx = dx / elapsed;
        const vy = dy / elapsed;

        if (lock === "x") {
          if ((dx > 55 || (dx > 22 && vx > 0.38)) && hasPrev) {
            setSwipeDx(0);
            setSwipeDy(0);
            onSelectItem(items[currentIndex - 1]);
            dragStartRef.current = null;
            return;
          }
          if ((dx < -55 || (dx < -22 && vx < -0.38)) && hasNext) {
            setSwipeDx(0);
            setSwipeDy(0);
            onSelectItem(items[currentIndex + 1]);
            dragStartRef.current = null;
            return;
          }
        } else if (lock === "y") {
          if (dy > 95 || (dy > 44 && vy > 0.45)) {
            setSwipeDx(0);
            setSwipeDy(0);
            dragStartRef.current = null;
            onClose();
            return;
          }
          if (dy < -70) {
            setSwipeDx(0);
            setSwipeDy(0);
            dragStartRef.current = null;
            setShowInfo(true);
            return;
          }
        }
      }

      setSwipeDx(0);
      setSwipeDy(0);
      dragStartRef.current = null;

      // Single-tap vs Double-tap focal zoom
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
              zoomAtPoint(2.5, e.clientX, e.clientY);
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

  const handleDownload = async () => {
    try {
      const msg = await downloadMediaItems([item]);
      onNotify?.(msg);
    } catch (err: unknown) {
      onNotify?.(err instanceof Error ? err.message : "Could not save file.");
    }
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

  const dismissScale = swipeDy > 0 ? Math.max(0.84, 1 - swipeDy / 720) : 1;
  const dismissBackdropOpacity = swipeDy > 0 ? Math.max(0.22, 1 - swipeDy / 340) : 1;

  const renderAdjacentSlide = (target: MediaItem, position: "prev" | "next") => {
    const baseOffset = position === "prev" ? "-100%" : "100%";
    const canImg = target.type === "photo" && target.isPreviewable !== false;
    return (
      <div
        key={`adj-${target.id}`}
        style={{
          transform: `translate3d(calc(${baseOffset} + ${swipeDx}px), 0, 0)`,
        }}
        className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
          isGestureActive ? "" : "transition-transform duration-200 ease-out"
        }`}
      >
        {canImg ? (
          <img
            src={target.src}
            alt={target.title}
            draggable={false}
            style={{ filter: buildCssFilterString(target.edits) }}
            className="max-h-screen max-w-screen object-contain"
          />
        ) : target.thumbnailSrc ? (
          <img
            src={target.thumbnailSrc}
            alt={target.title}
            draggable={false}
            className="max-h-[75vh] max-w-[90vw] rounded-xl object-contain"
          />
        ) : (
          <div className="rounded-3xl border border-white/15 bg-[#101218] p-8 text-center">
            <p className="text-sm font-semibold text-white">{target.title}</p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-no-tab-swipe="true"
      className="fixed inset-0 z-50 flex flex-col text-[#F3F4F6]"
      style={{ backgroundColor: `rgba(0, 0, 0, ${dismissBackdropOpacity})` }}
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      {/* Top Action Bar (auto-hides in immersive mode) */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/50 to-transparent px-2.5 pb-4 pt-[calc(env(safe-area-inset-top)+0.6rem)] transition-all duration-200 md:border-b md:border-white/10 md:bg-black/75 md:px-6 md:py-3 md:backdrop-blur-md ${
          immersive
            ? "pointer-events-none -translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5 md:gap-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 md:hidden"
            aria-label="Back to gallery"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white md:text-base">
              {item.title}
            </h2>
            <p className="font-mono-tabular truncate text-[11px] text-zinc-300 md:text-xs md:text-zinc-400">
              {folderName} ·{" "}
              {item.type === "audio" || item.type === "file" || item.isPreviewable === false
                ? extLabel
                : `${item.width} × ${item.height}`}
              {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ""}
              {" · "}
              {formatBytes(item.sizeBytes)}
              {isPreviewablePhoto && scale > 1 ? ` · ${Math.round(scale * 100)}%` : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isPreviewablePhoto && (
            <div className="hidden md:flex items-center gap-1">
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
            </div>
          )}

          {isPreviewablePhoto && scale > 1 && (
            <button
              type="button"
              onClick={resetZoom}
              className="flex h-9 items-center gap-1 rounded-full bg-white/15 px-3 text-xs font-medium text-white backdrop-blur-sm md:hidden"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Fit</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              showInfo ? "bg-[#2563EB] text-white" : "text-zinc-200 hover:bg-white/15 hover:text-white"
            }`}
            title="Details"
            aria-label="Details"
          >
            <Info className="h-5 w-5 md:h-4 md:w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowMoreSheet(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-200 transition-colors hover:bg-white/15 hover:text-white md:hidden"
            aria-label="More options"
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="hidden md:flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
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
          {swipeDx > 4 && prevItem && renderAdjacentSlide(prevItem, "prev")}
          {swipeDx < -4 && nextItem && renderAdjacentSlide(nextItem, "next")}

          {item.type === "video" ? (
            videoError ? (
              <div
                className={`mx-4 flex max-w-md flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-8 text-center shadow-2xl ${
                  isGestureActive ? "" : "transition-transform duration-200 ease-out"
                }`}
                style={{ transform: `translate3d(${swipeDx}px, ${swipeDy}px, 0) scale(${dismissScale})` }}
              >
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
                style={{ transform: `translate3d(${swipeDx}px, ${swipeDy}px, 0) scale(${dismissScale})` }}
                className={`max-h-[84vh] max-w-[96vw] rounded-lg bg-black shadow-2xl ${
                  isGestureActive ? "" : "transition-transform duration-200 ease-out"
                }`}
              />
            )
          ) : item.type === "audio" ? (
            <div
              className={`mx-4 flex w-full max-w-md flex-col items-center rounded-3xl border border-white/15 bg-gradient-to-b from-[#131826] to-[#0B0C10] p-8 text-center shadow-2xl ${
                isGestureActive ? "" : "transition-transform duration-200 ease-out"
              }`}
              style={{ transform: `translate3d(${swipeDx}px, ${swipeDy}px, 0) scale(${dismissScale})` }}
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
              className={`mx-4 flex max-w-md flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-8 text-center shadow-2xl ${
                isGestureActive ? "" : "transition-transform duration-200 ease-out"
              }`}
              style={{ transform: `translate3d(${swipeDx}px, ${swipeDy}px, 0) scale(${dismissScale})` }}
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
              className={`relative flex items-center justify-center ${
                isGestureActive ? "" : "transition-transform duration-200 ease-out"
              }`}
              style={{
                transform: `translate3d(${offset.x + swipeDx}px, ${offset.y + swipeDy}px, 0) scale(${
                  scale > 1.02 ? scale : dismissScale
                })`,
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
            <div className="hidden md:block pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/60 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur-sm">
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

      {/* Mobile Swipeable Bottom Sheet for Details & Tappable Faces */}
      <MobileBottomSheet
        open={showInfo}
        onClose={() => setShowInfo(false)}
        maxHeightClass="max-h-[75vh]"
        surfaceClassName="border-t border-white/15 bg-[#0F1014] text-white"
        ariaLabel="Media Details"
      >
        {infoContent}
      </MobileBottomSheet>

      {/* Mobile Swipeable More Actions & Move Folder Bottom Sheet */}
      <MobileBottomSheet
        open={showMoreSheet}
        onClose={() => {
          setShowMoreSheet(false);
          setShowMoveMenu(false);
        }}
        maxHeightClass="max-h-[78vh]"
        surfaceClassName="border-t border-white/15 bg-[#121318] text-white"
        ariaLabel="More options"
      >
        <MobileMenuPageView
          pageKey={showMoveMenu ? "move" : "root"}
          direction={showMoveMenu ? 1 : -1}
        >
          {showMoveMenu ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 pb-1">
                <button
                  type="button"
                  onClick={() => setShowMoveMenu(false)}
                  className="flex items-center gap-1.5 text-xs font-medium text-[#60A5FA]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <span className="text-sm font-semibold text-white">Move to Folder</span>
                <span className="w-10" />
              </div>
              <div className="space-y-1.5">
                {folders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      onMoveFolder(item.id, folder.id);
                      setShowMoveMenu(false);
                      setShowMoreSheet(false);
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-2xl px-4 text-left text-sm font-medium transition-colors ${
                      folder.id === item.folderId
                        ? "bg-[#2563EB] text-white"
                        : "bg-white/[0.06] text-zinc-100"
                    }`}
                  >
                    <span className="truncate">{folder.name}</span>
                    {folder.id === item.folderId && <Check className="h-4 w-4" />}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/10 overflow-hidden rounded-2xl bg-white/[0.05]">
              <button
                type="button"
                onClick={() => {
                  setShowMoreSheet(false);
                  onStartSlideshow(item);
                }}
                className="flex min-h-[50px] w-full items-center gap-3.5 px-4 text-left text-sm font-medium text-white"
              >
                <Play className="h-4 w-4 text-zinc-400" />
                <span>Play Slideshow</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMoveMenu(true)}
                className="flex min-h-[50px] w-full items-center justify-between px-4 text-left text-sm font-medium text-white"
              >
                <span className="flex items-center gap-3.5">
                  <FolderInput className="h-4 w-4 text-zinc-400" />
                  <span>Move to Folder</span>
                </span>
                <span className="text-xs text-zinc-400">{folderName}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreSheet(false);
                  handleDownload();
                }}
                className="flex min-h-[50px] w-full items-center gap-3.5 px-4 text-left text-sm font-medium text-white"
              >
                <Download className="h-4 w-4 text-zinc-400" />
                <span>Save Copy to Device</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreSheet(false);
                  onDuplicateItem(item.id);
                }}
                className="flex min-h-[50px] w-full items-center gap-3.5 px-4 text-left text-sm font-medium text-white"
              >
                <Copy className="h-4 w-4 text-zinc-400" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreSheet(false);
                  onToggleVault(item.id);
                }}
                className="flex min-h-[50px] w-full items-center gap-3.5 px-4 text-left text-sm font-medium text-white"
              >
                {item.isVaulted ? (
                  <Unlock className="h-4 w-4 text-zinc-400" />
                ) : (
                  <Lock className="h-4 w-4 text-zinc-400" />
                )}
                <span>{item.isVaulted ? "Remove from Private Vault" : "Hide in Private Vault"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreSheet(false);
                  setShowInfo(true);
                }}
                className="flex min-h-[50px] w-full items-center gap-3.5 px-4 text-left text-sm font-medium text-white"
              >
                <Info className="h-4 w-4 text-zinc-400" />
                <span>Details & Rename</span>
              </button>
            </div>
          )}
        </MobileMenuPageView>
      </MobileBottomSheet>

      {/* Horizontal Filmstrip Quick-Scrub Dock */}
      {!immersive && items.length > 1 && scale <= 1.02 && !showInfo && !showMoreSheet && (
        <div
          data-no-tab-swipe="true"
          className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.35rem)] z-20 flex items-center gap-1.5 overflow-x-auto px-4 py-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:bottom-16 md:justify-center"
        >
          {items.slice(Math.max(0, currentIndex - 15), Math.min(items.length, currentIndex + 16)).map((thumb) => {
            const active = thumb.id === item.id;
            return (
              <button
                key={thumb.id}
                ref={active ? activeFilmThumbRef : undefined}
                type="button"
                onClick={() => onSelectItem(thumb)}
                className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-lg transition-all ${
                  active
                    ? "scale-110 ring-2 ring-white shadow-lg"
                    : "opacity-55 hover:opacity-90"
                }`}
                aria-label={thumb.title}
              >
                <MediaThumb item={thumb} compact />
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom Action Dock (auto-hides in immersive mode) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2 pb-[calc(env(safe-area-inset-bottom)+0.4rem)] pt-5 transition-all duration-200 md:border-t md:border-white/10 md:bg-black/80 md:px-6 md:py-2.5 md:backdrop-blur-md ${
          immersive
            ? "pointer-events-none translate-y-full opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        {/* Desktop Move Menu */}
        {showMoveMenu && !showMoreSheet && (
          <div className="hidden md:block absolute bottom-full left-1/2 mb-2 w-64 -translate-x-1/2 rounded-xl border border-white/15 bg-[#121318] p-2 shadow-2xl">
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

        {/* Mobile Native 5-Action Thumb-Zone Dock (zero truncation or overflow) */}
        <div
          className={`grid items-center gap-1 md:hidden ${
            isPreviewablePhoto ? "grid-cols-5" : "grid-cols-4"
          }`}
        >
          <button
            type="button"
            onClick={() => onShareItem(item)}
            className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-white active:bg-white/10"
          >
            <Share2 className="h-5 w-5" />
            <span className="text-[11px] font-medium">Share</span>
          </button>

          {isPreviewablePhoto ? (
            <>
              <button
                type="button"
                onClick={() => onOpenEditor(item)}
                className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-white active:bg-white/10"
              >
                <SlidersHorizontal className="h-5 w-5" />
                <span className="text-[11px] font-medium">Edit</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenFaceCutout(item)}
                className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[#60A5FA] active:bg-white/10"
              >
                <ScanFace className="h-5 w-5" />
                <span className="text-[11px] font-medium">Cutout</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleDownload}
              className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-white active:bg-white/10"
            >
              <Download className="h-5 w-5" />
              <span className="text-[11px] font-medium">Save</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl active:bg-white/10 ${
              item.isFavorite ? "text-rose-400" : "text-white"
            }`}
          >
            <Heart className={`h-5 w-5 ${item.isFavorite ? "fill-rose-500 text-rose-500" : ""}`} />
            <span className="text-[11px] font-medium">Favorite</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(item.id)}
            className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-rose-400 active:bg-white/10"
          >
            <Trash2 className="h-5 w-5" />
            <span className="text-[11px] font-medium">Delete</span>
          </button>
        </div>

        {/* Desktop Full Action Bar */}
        <div className="hidden md:flex mx-auto max-w-4xl items-center justify-between gap-1 overflow-x-auto">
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
