import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  EyeOff,
  Film,
  FolderInput,
  FolderOpen,
  Grid3x3,
  Heart,
  Info,
  LayoutGrid,
  List,
  Lock,
  Moon,
  MoreHorizontal,
  MoreVertical,
  Play,
  ScanFace,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  GalleryFolder,
  GridDensityMode,
  MediaFilterState,
  MediaItem,
  ViewLayoutMode,
} from "../types/gallery";
import { MediaThumb } from "./MediaThumb";
import { formatDuration } from "../lib/mediaFileSupport";
import { isAndroidNativeApp } from "../lib/androidBridge";
import { MobileBottomSheet, MobileMenuPageView } from "./MobileBottomSheet";
import { pushBackHandler } from "../lib/backRegistry";

interface PhotosViewProps {
  media: MediaItem[];
  folders: GalleryFolder[];
  filter: MediaFilterState;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onChangeFilter: (patch: Partial<MediaFilterState>) => void;
  onOpenViewer: (item: MediaItem) => void;
  onStartSlideshow: (items: MediaItem[]) => void;
  onToggleFavorite: (id: string) => void;
  onBatchMoveFolder: (ids: string[], folderId: string) => Promise<void>;
  onBatchVault: (ids: string[]) => Promise<void>;
  onBatchDelete: (ids: string[]) => Promise<void>;
  onBatchFavorite: (ids: string[], favorite: boolean) => Promise<void>;
  onDuplicateItems: (ids: string[]) => Promise<void>;
  onShareItems: (items: MediaItem[]) => Promise<void>;
  onDownloadItems: (items: MediaItem[]) => Promise<void>;
  onOpenDetails: (items: MediaItem[], focusRename?: boolean) => void;
  onOpenEditor: (item: MediaItem) => void;
  onOpenFaceCutout: (item: MediaItem) => void;
}

function getDateBucketLabel(timestamp: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  if (timestamp >= startOfToday) return "Today";
  if (timestamp >= startOfToday - oneDay) return "Yesterday";
  if (timestamp >= startOfToday - oneDay * 7) return "This Week";
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const PhotosView: React.FC<PhotosViewProps> = ({
  media,
  folders,
  filter,
  darkMode,
  onToggleDarkMode,
  onChangeFilter,
  onOpenViewer,
  onStartSlideshow,
  onToggleFavorite,
  onBatchMoveFolder,
  onBatchVault,
  onBatchDelete,
  onBatchFavorite,
  onDuplicateItems,
  onShareItems,
  onDownloadItems,
  onOpenDetails,
  onOpenEditor,
  onOpenFaceCutout,
}) => {
  const [viewMode, setViewMode] = useState<ViewLayoutMode>("grid");
  const [density, setDensity] = useState<GridDensityMode>("standard");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [showMobileOptionsSheet, setShowMobileOptionsSheet] = useState(false);
  const [mobileMenuPage, setMobileMenuPage] = useState<
    "root" | "layout" | "sort" | "orientation" | "album"
  >("root");
  const [menuSlideDir, setMenuSlideDir] = useState(1);
  const [showMobileSelectionMore, setShowMobileSelectionMore] = useState(false);
  const [showMobileMoveSheet, setShowMobileMoveSheet] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showHighlights, setShowHighlights] = useState(true);
  const [reelPreviewIdx, setReelPreviewIdx] = useState(0);
  const [batchFolderId, setBatchFolderId] = useState<string>(
    folders[0]?.id ?? "folder_portraits"
  );

  // Touch Gestures: Long-Press Drag-Select, Pinch-to-Resize, Fast-Scroll Date Scrubber
  const [dragSelecting, setDragSelecting] = useState(false);
  const [pinchFeedback, setPinchFeedback] = useState<string | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [showEdgeTrack, setShowEdgeTrack] = useState(false);
  const [scrubActive, setScrubActive] = useState(false);
  const [scrubLabel, setScrubLabel] = useState("");

  const gridContainerRef = useRef<HTMLDivElement>(null);
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectionModeRef = useRef<boolean>(selectionMode);
  selectionModeRef.current = selectionMode;
  const visibleItemsRef = useRef<MediaItem[]>(media);
  const longPressTimerRef = useRef<number | null>(null);
  const dragSelectRef = useRef<{
    active: boolean;
    suppressClickUntil: number;
    startX: number;
    startY: number;
    mode: "add" | "remove";
    anchorIdx: number;
    lastIdx: number;
    snapshot: Set<string>;
  }>({
    active: false,
    suppressClickUntil: 0,
    startX: 0,
    startY: 0,
    mode: "add",
    anchorIdx: -1,
    lastIdx: -1,
    snapshot: new Set(),
  });
  const gridPinchRef = useRef<{ dist: number; cooldownUntil: number } | null>(null);
  const pinchBadgeTimerRef = useRef<number | null>(null);
  const scrubHideTimerRef = useRef<number | null>(null);
  const scrubberTrackRef = useRef<HTMLDivElement>(null);

  const navigateMenuPage = (
    next: "root" | "layout" | "sort" | "orientation" | "album"
  ) => {
    setMenuSlideDir(next === "root" ? -1 : 1);
    setMobileMenuPage(next);
  };

  const visibleItems = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    const list = media.filter((item) => {
      if (item.isVaulted) return false;
      if (filter.folderId !== "all" && item.folderId !== filter.folderId) return false;
      if (filter.type !== "all" && item.type !== filter.type) return false;
      if (filter.favoritesOnly && !item.isFavorite) return false;
      if (filter.facesOnly && (!item.detectedFaces || item.detectedFaces.length === 0)) {
        return false;
      }
      if (filter.orientation !== "all") {
        const ratio = item.width / Math.max(1, item.height);
        if (filter.orientation === "portrait" && ratio >= 0.95) return false;
        if (filter.orientation === "landscape" && ratio <= 1.05) return false;
        if (filter.orientation === "square" && (ratio < 0.95 || ratio > 1.05)) return false;
      }
      if (q) {
        const folderName = folders.find((f) => f.id === item.folderId)?.name ?? "";
        const faceNames = (item.detectedFaces || [])
          .map((f) => `${f.suggestedName || ""} ${f.angleCategory}`)
          .join(" ");
        const haystack = `${item.title} ${folderName} ${item.tags.join(" ")} ${faceNames}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (filter.sortBy === "oldest") return a.createdAt - b.createdAt;
      if (filter.sortBy === "largest") return b.sizeBytes - a.sizeBytes;
      if (filter.sortBy === "name") return a.title.localeCompare(b.title);
      return b.createdAt - a.createdAt;
    });

    return list;
  }, [filter, folders, media]);

  visibleItemsRef.current = visibleItems;

  const groupedSections = useMemo(() => {
    if (filter.sortBy !== "newest" && filter.sortBy !== "oldest") {
      return [{ label: null as string | null, items: visibleItems }];
    }
    const groups: Array<{ label: string; items: MediaItem[] }> = [];
    for (const item of visibleItems) {
      const label = getDateBucketLabel(item.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(item);
      } else {
        groups.push({ label, items: [item] });
      }
    }
    return groups;
  }, [filter.sortBy, visibleItems]);

  const bestShotHighlights = useMemo(() => {
    const pool = media.filter(
      (m) => !m.isVaulted && (m.type === "photo" || m.type === "video")
    );
    if (pool.length <= 2) return pool;
    const newest = Math.max(...pool.map((m) => m.createdAt));
    const scored = pool.slice(0, 80).map((m) => {
      let s = 0;
      if (m.isFavorite) s += 45;
      if (m.detectedFaces && m.detectedFaces.length > 0) {
        s += 28 + Math.min(12, m.detectedFaces.length * 4);
      }
      if (m.type === "video" && (m.durationSec ?? 0) >= 2 && (m.durationSec ?? 0) <= 25) s += 16;
      if (m.type === "photo") s += 10;
      const mp = (m.width * m.height) / 1_000_000;
      s += Math.min(14, mp * 2.5);
      const daysOld = Math.max(0, (newest - m.createdAt) / (1000 * 60 * 60 * 24));
      s += Math.max(0, 18 - daysOld * 0.4);
      return { item: m, score: s };
    });
    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.item)
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [media]);

  const showHighlightsStrip =
    showHighlights &&
    bestShotHighlights.length >= 2 &&
    !selectionMode &&
    !showMobileSearch &&
    filter.query.trim() === "" &&
    filter.folderId === "all" &&
    !filter.facesOnly &&
    filter.type !== "audio";

  useEffect(() => {
    if (!showHighlightsStrip || bestShotHighlights.length <= 1) return;
    const timer = window.setInterval(() => {
      setReelPreviewIdx((i) => (i + 1) % bestShotHighlights.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [showHighlightsStrip, bestShotHighlights.length]);

  const selectedItems = useMemo(
    () => visibleItems.filter((item) => selectedIds.includes(item.id)),
    [visibleItems, selectedIds]
  );

  const allSelectedFavorited =
    selectedItems.length > 0 && selectedItems.every((i) => i.isFavorite);

  const singleSelected = selectedItems.length === 1 ? selectedItems[0] : null;
  const singleIsPreviewablePhoto =
    singleSelected?.type === "photo" && singleSelected?.isPreviewable !== false;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const activeFolderLabel =
    filter.folderId === "all"
      ? "All Media"
      : folders.find((f) => f.id === filter.folderId)?.name ?? "Folder";

  const gridClass =
    density === "compact"
      ? "grid grid-cols-4 gap-1 sm:grid-cols-5 md:gap-1.5 lg:grid-cols-6"
      : density === "standard"
      ? "grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:gap-2 lg:grid-cols-5"
      : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4";

  const cycleDensity = () => {
    setDensity((prev) =>
      prev === "compact" ? "standard" : prev === "standard" ? "cards" : "compact"
    );
  };

  const densityLabel =
    density === "compact" ? "4-Col" : density === "standard" ? "3-Col" : "Cards";

  const hasActiveNonDefaultOptions =
    filter.orientation !== "all" ||
    filter.sortBy !== "newest" ||
    filter.folderId !== "all";

  // Android / Browser Back support for Selection Mode, Search Bar, and Sub-Menu Page
  useEffect(() => {
    if (!selectionMode) return;
    return pushBackHandler(() => {
      setSelectionMode(false);
      setSelectedIds([]);
      setShowMobileSelectionMore(false);
      setShowMobileMoveSheet(false);
      return true;
    });
  }, [selectionMode]);

  useEffect(() => {
    if (!showMobileSearch) return;
    return pushBackHandler(() => {
      setShowMobileSearch(false);
      onChangeFilter({ query: "" });
      return true;
    });
  }, [showMobileSearch, onChangeFilter]);

  useEffect(() => {
    if (!showMobileOptionsSheet || mobileMenuPage === "root") return;
    return pushBackHandler(() => {
      navigateMenuPage("root");
      return true;
    });
  }, [showMobileOptionsSheet, mobileMenuPage]);

  // Passive scroll tracker for Fast-Scroll Date Handle
  useEffect(() => {
    const onScroll = () => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      if (maxScroll <= 80) {
        setShowEdgeTrack(false);
        setScrollProgress(0);
        return;
      }
      setShowEdgeTrack(true);
      if (!scrubActive) {
        setScrollProgress(Math.min(1, Math.max(0, window.scrollY / maxScroll)));
      }
      if (scrubHideTimerRef.current) window.clearTimeout(scrubHideTimerRef.current);
      scrubHideTimerRef.current = window.setTimeout(() => {
        setShowEdgeTrack(false);
      }, 1500);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (scrubHideTimerRef.current) window.clearTimeout(scrubHideTimerRef.current);
      if (pinchBadgeTimerRef.current) window.clearTimeout(pinchBadgeTimerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, [scrubActive, visibleItems.length]);

  const showDensityBadge = (nextDensity: GridDensityMode) => {
    const text =
      nextDensity === "compact"
        ? "4 Columns"
        : nextDensity === "standard"
        ? "3 Columns"
        : "Large Cards";
    setPinchFeedback(text);
    if (pinchBadgeTimerRef.current) window.clearTimeout(pinchBadgeTimerRef.current);
    pinchBadgeTimerRef.current = window.setTimeout(() => {
      setPinchFeedback(null);
    }, 1050);
  };

  const clearPendingLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Non-passive touchmove guard while drag-selecting so mobile browser doesn't scroll or cancel drag
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el || !dragSelecting) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (dragSelectRef.current.active && e.touches.length === 1) {
        e.preventDefault();
      }
    };
    el.addEventListener("touchmove", onNativeTouchMove, { passive: false });
    return () => {
      el.removeEventListener("touchmove", onNativeTouchMove);
    };
  }, [dragSelecting]);

  const applyDragSelectRange = (anchorIdx: number, currentIdx: number) => {
    const st = dragSelectRef.current;
    const list = visibleItemsRef.current;
    if (anchorIdx < 0 || currentIdx < 0 || anchorIdx >= list.length || currentIdx >= list.length) {
      return;
    }
    const lo = Math.min(anchorIdx, currentIdx);
    const hi = Math.max(anchorIdx, currentIdx);
    const next = new Set(st.snapshot);
    for (let i = lo; i <= hi; i++) {
      const id = list[i].id;
      if (st.mode === "add") next.add(id);
      else next.delete(id);
    }
    setSelectedIds(Array.from(next));
  };

  const handleTileTouchStart = (e: React.TouchEvent, itemId: string) => {
    if (e.touches.length !== 1) {
      clearPendingLongPress();
      return;
    }
    const t = e.touches[0];
    dragSelectRef.current.startX = t.clientX;
    dragSelectRef.current.startY = t.clientY;
    clearPendingLongPress();

    const holdMs = selectionModeRef.current ? 220 : 350;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      const list = visibleItemsRef.current;
      const anchorIdx = list.findIndex((x) => x.id === itemId);
      if (anchorIdx < 0) return;
      const currentSel = selectedIdsRef.current;
      const alreadySelected = currentSel.includes(itemId);
      const mode: "add" | "remove" = selectionModeRef.current && alreadySelected ? "remove" : "add";
      dragSelectRef.current = {
        active: true,
        suppressClickUntil: Date.now() + 450,
        startX: t.clientX,
        startY: t.clientY,
        mode,
        anchorIdx,
        lastIdx: anchorIdx,
        snapshot: new Set(currentSel),
      };
      if (!selectionModeRef.current) setSelectionMode(true);
      setDragSelecting(true);
      applyDragSelectRange(anchorIdx, anchorIdx);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // Ignore unsupported vibrate
        }
      }
    }, holdMs);
  };

  const handleTileContextMenu = (e: React.MouseEvent) => {
    if (dragSelectRef.current.active || Date.now() < dragSelectRef.current.suppressClickUntil) {
      e.preventDefault();
    }
  };

  const handleContainerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && viewMode === "grid" && !dragSelectRef.current.active) {
      clearPendingLongPress();
      const d = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      );
      gridPinchRef.current = { dist: Math.max(20, d), cooldownUntil: 0 };
    }
  };

  const handleContainerTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && gridPinchRef.current && viewMode === "grid" && !dragSelectRef.current.active) {
      const d = Math.hypot(
        e.touches[1].clientX - e.touches[0].clientX,
        e.touches[1].clientY - e.touches[0].clientY
      );
      const ratio = d / Math.max(20, gridPinchRef.current.dist);
      const now = Date.now();
      if (now > gridPinchRef.current.cooldownUntil) {
        if (ratio > 1.18) {
          setDensity((prev) => {
            const next: GridDensityMode =
              prev === "compact" ? "standard" : prev === "standard" ? "cards" : "cards";
            if (next !== prev) showDensityBadge(next);
            return next;
          });
          gridPinchRef.current = { dist: d, cooldownUntil: now + 280 };
        } else if (ratio < 0.84) {
          setDensity((prev) => {
            const next: GridDensityMode =
              prev === "cards" ? "standard" : prev === "standard" ? "compact" : "compact";
            if (next !== prev) showDensityBadge(next);
            return next;
          });
          gridPinchRef.current = { dist: d, cooldownUntil: now + 280 };
        }
      }
      return;
    }

    if (e.touches.length !== 1) return;
    const t = e.touches[0];

    if (longPressTimerRef.current !== null) {
      if (
        Math.hypot(
          t.clientX - dragSelectRef.current.startX,
          t.clientY - dragSelectRef.current.startY
        ) > 10
      ) {
        clearPendingLongPress();
      }
    }

    if (dragSelectRef.current.active) {
      const el = document
        .elementFromPoint(t.clientX, t.clientY)
        ?.closest<HTMLElement>("[data-media-id]");
      const hitId = el?.dataset.mediaId;
      if (hitId) {
        const hitIdx = visibleItemsRef.current.findIndex((x) => x.id === hitId);
        if (hitIdx >= 0 && hitIdx !== dragSelectRef.current.lastIdx) {
          dragSelectRef.current.lastIdx = hitIdx;
          applyDragSelectRange(dragSelectRef.current.anchorIdx, hitIdx);
        }
      }
    }
  };

  const handleContainerTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      gridPinchRef.current = null;
    }
    if (e.touches.length === 0) {
      clearPendingLongPress();
      if (dragSelectRef.current.active) {
        dragSelectRef.current.active = false;
        dragSelectRef.current.anchorIdx = -1;
        dragSelectRef.current.lastIdx = -1;
        dragSelectRef.current.suppressClickUntil = Date.now() + 260;
        setDragSelecting(false);
      }
    }
  };

  const handleScrubTouch = (clientY: number) => {
    const track = scrubberTrackRef.current;
    if (!track || visibleItems.length === 0) return;
    const rect = track.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (clientY - rect.top) / Math.max(1, rect.height)));
    setScrollProgress(pct);
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    window.scrollTo({ top: pct * maxScroll, behavior: "auto" });
    const idx = Math.min(
      visibleItems.length - 1,
      Math.max(0, Math.round(pct * (visibleItems.length - 1)))
    );
    const item = visibleItems[idx];
    if (item) {
      const label =
        filter.sortBy === "newest" || filter.sortBy === "oldest"
          ? getDateBucketLabel(item.createdAt)
          : item.title.slice(0, 18);
      setScrubLabel(label);
    }
  };

  const handleTileActivate = (item: MediaItem) => {
    if (Date.now() < dragSelectRef.current.suppressClickUntil) return;
    if (selectionMode) toggleSelect(item.id);
    else onOpenViewer(item);
  };

  return (
    <div className={`space-y-3 md:space-y-4 ${selectionMode ? "pb-24 md:pb-0" : ""}`}>
      {/* Mobile Native Gallery Header + Single Horizontal Filter Strip */}
      <div className="space-y-2.5 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
              {activeFolderLabel}
            </h1>
            <p className="font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
              {visibleItems.length} items
              {filter.folderId !== "all" ? " · Filtered" : ""}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setShowMobileSearch((v) => !v)}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                showMobileSearch || filter.query
                  ? "bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]"
                  : "text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
              }`}
              aria-label="Search media"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectionMode((m) => !m);
                setSelectedIds([]);
                setShowMobileSelectionMore(false);
                setShowMobileMoveSheet(false);
              }}
              className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                selectionMode
                  ? "bg-[#2563EB] text-white"
                  : "bg-black/[0.06] text-zinc-800 dark:bg-white/[0.09] dark:text-zinc-100"
              }`}
            >
              <span>{selectionMode ? "Done" : "Select"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuSlideDir(1);
                setMobileMenuPage("root");
                setShowMobileOptionsSheet(true);
              }}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                hasActiveNonDefaultOptions
                  ? "bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]"
                  : "text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
              }`}
              aria-label="Gallery menu"
            >
              <MoreVertical className="h-[19px] w-[19px]" />
            </button>
          </div>
        </div>

        {/* Expandable Mobile Search Bar */}
        {(showMobileSearch || filter.query.length > 0) && (
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-zinc-400" />
            <input
              type="search"
              value={filter.query}
              onChange={(e) => onChangeFilter({ query: e.target.value })}
              placeholder="Search photos, videos, albums..."
              autoFocus={showMobileSearch}
              className="h-11 w-full rounded-2xl border border-black/10 bg-white pl-10 pr-10 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#2563EB] focus:outline-none dark:border-white/10 dark:bg-[#111216] dark:text-white"
            />
            {(filter.query || showMobileSearch) && (
              <button
                type="button"
                onClick={() => {
                  onChangeFilter({ query: "" });
                  setShowMobileSearch(false);
                }}
                className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Single Sleek Horizontal Filter Strip */}
        <div
          data-no-tab-swipe="true"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {(
            [
              { id: "all", label: "All" },
              { id: "photo", label: "Photos" },
              { id: "video", label: "Videos" },
              { id: "audio", label: "Audio" },
              ...(!isAndroidNativeApp() ? [{ id: "file" as const, label: "Files" }] : []),
            ] as const
          ).map((t) => {
            const active =
              filter.type === t.id && !filter.favoritesOnly && !filter.facesOnly;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  onChangeFilter({ type: t.id, favoritesOnly: false, facesOnly: false })
                }
                className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-black/[0.05] text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300"
                }`}
              >
                {t.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onChangeFilter({ favoritesOnly: !filter.favoritesOnly })}
            className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              filter.favoritesOnly
                ? "bg-rose-500 text-white"
                : "bg-black/[0.05] text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300"
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${filter.favoritesOnly ? "fill-current" : ""}`} />
            <span>Favorites</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeFilter({ facesOnly: !filter.facesOnly })}
            className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              filter.facesOnly
                ? "bg-[#2563EB] text-white"
                : "bg-black/[0.05] text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300"
            }`}
          >
            <ScanFace className="h-3.5 w-3.5" />
            <span>Faces</span>
          </button>

          {filter.folderId !== "all" && (
            <button
              type="button"
              onClick={() => onChangeFilter({ folderId: "all" })}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-xs font-medium text-zinc-700 dark:border-white/15 dark:bg-[#111216] dark:text-zinc-200 whitespace-nowrap"
            >
              <span>All Folders</span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Compact Mobile Selection Counter Bar */}
        {selectionMode && (
          <div className="flex items-center justify-between rounded-2xl bg-[#2563EB]/12 px-3.5 py-2 text-xs">
            <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-white">
              {selectedItems.length} selected
            </span>
            <div className="flex items-center gap-3 font-medium">
              <button
                type="button"
                onClick={() => setSelectedIds(visibleItems.map((i) => i.id))}
                className="text-[#2563EB] dark:text-[#60A5FA]"
              >
                Select All
              </button>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-zinc-600 dark:text-zinc-300"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Desktop Gallery Toolbar */}
      <div className="hidden md:flex flex-col gap-3 border-b border-black/10 pb-4 dark:border-white/10">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              {activeFolderLabel}
            </h1>
            <p className="mt-0.5 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
              {isAndroidNativeApp()
                ? `${visibleItems.length} items`
                : `${visibleItems.length} items · Offline Library`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={filter.query}
                onChange={(e) => onChangeFilter({ query: e.target.value })}
                placeholder="Search title, tag, person..."
                className="h-11 w-full rounded-xl border border-black/10 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#2563EB] focus:outline-none dark:border-white/10 dark:bg-[#111216] dark:text-white"
              />
            </div>

            {/* Grid / List View Switcher */}
            <div
              className="flex h-11 items-center rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#111216]"
              role="group"
              aria-label="Layout mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  viewMode === "grid"
                    ? "bg-[#2563EB] text-white"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
                title="Grid view"
                aria-label="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  viewMode === "list"
                    ? "bg-[#2563EB] text-white"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
                title="List view"
                aria-label="List view"
              >
                <List className="h-4 w-4" />
              </button>
            </div>

            {/* Grid Density Toggle */}
            {viewMode === "grid" && (
              <button
                type="button"
                onClick={cycleDensity}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap"
                title="Switch grid density"
              >
                <Grid3x3 className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{densityLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                showAdvancedFilters
                  ? "border-[#2563EB] bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]"
                  : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectionMode((m) => !m);
                setSelectedIds([]);
              }}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                selectionMode
                  ? "border-[#2563EB] bg-[#2563EB] text-white"
                  : "border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>{selectionMode ? "Done" : "Select"}</span>
            </button>

            <button
              type="button"
              disabled={visibleItems.length === 0}
              onClick={() => onStartSlideshow(visibleItems)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 whitespace-nowrap disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Slideshow</span>
            </button>
          </div>
        </div>

        {/* Segmented Media Type & Quick Filter Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]">
            {(
              [
                { id: "all", label: "All Media" },
                { id: "photo", label: "Photos" },
                { id: "video", label: "Videos" },
                { id: "audio", label: "Audio" },
                { id: "file", label: "Files" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeFilter({ type: t.id })}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter.type === t.id
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-[#1F222B] dark:text-white"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeFilter({ favoritesOnly: !filter.favoritesOnly })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                filter.favoritesOnly
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-500"
                  : "border-black/10 bg-white text-zinc-600 hover:text-zinc-900 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-300"
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${filter.favoritesOnly ? "fill-current" : ""}`} />
              <span>Favorites</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeFilter({ facesOnly: !filter.facesOnly })}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                filter.facesOnly
                  ? "border-[#2563EB] bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]"
                  : "border-black/10 bg-white text-zinc-600 hover:text-zinc-900 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-300"
              }`}
            >
              <ScanFace className="h-3.5 w-3.5" />
              <span>Has Faces</span>
            </button>

            {filter.folderId !== "all" && (
              <button
                type="button"
                onClick={() => onChangeFilter({ folderId: "all" })}
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 text-xs text-zinc-700 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200"
              >
                <span>Clear Folder</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Advanced Filtering Drawer */}
        {showAdvancedFilters && (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111216] sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Orientation
              </label>
              <select
                value={filter.orientation}
                onChange={(e) =>
                  onChangeFilter({
                    orientation: e.target.value as MediaFilterState["orientation"],
                  })
                }
                className="h-10 w-full rounded-lg border border-black/10 bg-white px-3 text-xs text-zinc-900 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white"
              >
                <option value="all">All Orientations</option>
                <option value="portrait">Portrait (Vertical)</option>
                <option value="landscape">Landscape (Wide)</option>
                <option value="square">Square (1:1)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Folder Scope
              </label>
              <select
                value={filter.folderId}
                onChange={(e) => onChangeFilter({ folderId: e.target.value })}
                className="h-10 w-full rounded-lg border border-black/10 bg-white px-3 text-xs text-zinc-900 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white"
              >
                <option value="all">All Folders</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Sort Order
              </label>
              <select
                value={filter.sortBy}
                onChange={(e) =>
                  onChangeFilter({
                    sortBy: e.target.value as MediaFilterState["sortBy"],
                  })
                }
                className="h-10 w-full rounded-lg border border-black/10 bg-white px-3 text-xs text-zinc-900 dark:border-white/10 dark:bg-[#1A1D24] dark:text-white"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="largest">Largest File Size</option>
                <option value="name">Title (A–Z)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Desktop Batch Selection Action Bar */}
      {selectionMode && (
        <div className="hidden md:block space-y-3 rounded-2xl border border-[#2563EB]/40 bg-[#2563EB]/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-zinc-900 dark:text-white">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono-tabular">{selectedItems.length} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds(visibleItems.map((i) => i.id))}
                className="text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    visibleItems
                      .filter((i) => !selectedIds.includes(i.id))
                      .map((i) => i.id)
                  )
                }
                className="text-zinc-600 hover:underline dark:text-zinc-300"
              >
                Invert
              </button>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-zinc-500 hover:underline dark:text-zinc-400"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectionMode(false);
                setSelectedIds([]);
              }}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
            >
              Done
            </button>
          </div>

          {selectedItems.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenDetails(selectedItems, false)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                <Info className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Detail</span>
              </button>

              <button
                type="button"
                onClick={() => onShareItems(selectedItems)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={() => onDownloadItems(selectedItems)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                {selectedItems.length > 1 ? (
                  <Archive className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{selectedItems.length > 1 ? "Save ZIP" : "Save"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onBatchFavorite(
                    selectedItems.map((i) => i.id),
                    !allSelectedFavorited
                  )
                }
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                <Heart
                  className={`h-3.5 w-3.5 ${
                    allSelectedFavorited ? "fill-rose-500 text-rose-500" : ""
                  }`}
                />
                <span>{allSelectedFavorited ? "Unfavorite" : "Favorite"}</span>
              </button>

              <button
                type="button"
                onClick={() => onDuplicateItems(selectedItems.map((i) => i.id))}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </button>

              <button
                type="button"
                onClick={() => onStartSlideshow(selectedItems)}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Slideshow</span>
              </button>

              {singleSelected && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenViewer(singleSelected)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenDetails([singleSelected], true)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Rename</span>
                  </button>
                </>
              )}

              {singleSelected && singleIsPreviewablePhoto && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenEditor(singleSelected)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenFaceCutout(singleSelected)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-[#2563EB] transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-[#60A5FA] dark:hover:bg-[#222632] whitespace-nowrap"
                  >
                    <ScanFace className="h-3.5 w-3.5" />
                    <span>Cutout</span>
                  </button>
                </>
              )}

              <div className="flex items-center gap-1.5">
                <select
                  value={batchFolderId}
                  onChange={(e) => setBatchFolderId(e.target.value)}
                  className="h-10 rounded-xl border border-black/15 bg-white px-2.5 text-xs text-zinc-900 dark:border-white/15 dark:bg-[#181B22] dark:text-white"
                  aria-label="Destination folder"
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await onBatchMoveFolder(
                      selectedItems.map((i) => i.id),
                      batchFolderId
                    );
                    setSelectedIds([]);
                    setSelectionMode(false);
                  }}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  <span>Move</span>
                </button>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await onBatchVault(selectedItems.map((i) => i.id));
                  setSelectedIds([]);
                  setSelectionMode(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:bg-[#181B22] dark:text-white dark:hover:bg-[#222632] whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Vault</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onBatchDelete(selectedItems.map((i) => i.id));
                  setSelectedIds([]);
                  setSelectionMode(false);
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-700 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Tap one or more files below for Detail, Share, Save, Rename, Copy, Move, Vault, or Delete options.
            </p>
          )}
        </div>
      )}

      {/* Mobile Native Swipe-to-Dismiss List Menu Sheet */}
      <MobileBottomSheet
        open={showMobileOptionsSheet}
        onClose={() => {
          setShowMobileOptionsSheet(false);
          setMobileMenuPage("root");
        }}
        ariaLabel="Gallery menu"
      >
        <MobileMenuPageView pageKey={mobileMenuPage} direction={menuSlideDir}>
          {mobileMenuPage === "root" ? (
            <div className="space-y-3">
              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                <button
                  type="button"
                  disabled={visibleItems.length === 0}
                  onClick={() => {
                    setShowMobileOptionsSheet(false);
                    onStartSlideshow(visibleItems);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5 disabled:opacity-40"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <Play className="h-[18px] w-[18px] text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Play Slideshow</span>
                  </span>
                  <span className="font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                    {visibleItems.length} items
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateMenuPage("layout")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <LayoutGrid className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>View</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>
                      {viewMode === "list"
                        ? "List"
                        : density === "compact"
                        ? "4 Columns"
                        : density === "standard"
                        ? "3 Columns"
                        : "Cards"}
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateMenuPage("sort")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <ArrowUpDown className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>Sort By</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>
                      {filter.sortBy === "newest"
                        ? "Newest"
                        : filter.sortBy === "oldest"
                        ? "Oldest"
                        : filter.sortBy === "largest"
                        ? "Largest"
                        : "Name"}
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateMenuPage("orientation")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <SlidersHorizontal className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>Orientation</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="capitalize">
                      {filter.orientation === "all" ? "All" : filter.orientation}
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateMenuPage("album")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <FolderOpen className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>Album</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="max-w-[130px] truncate">
                      {filter.folderId === "all"
                        ? "All Albums"
                        : folders.find((f) => f.id === filter.folderId)?.name ?? "Album"}
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              </div>

              {onToggleDarkMode && (
                <div className="overflow-hidden rounded-2xl bg-white dark:bg-[#1B1D24]">
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                  >
                    <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                      {darkMode ? (
                        <Moon className="h-[18px] w-[18px] text-zinc-400" />
                      ) : (
                        <Sun className="h-[18px] w-[18px] text-amber-500" />
                      )}
                      <span>Dark Theme</span>
                    </span>
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        darkMode ? "bg-[#2563EB]" : "bg-zinc-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          darkMode ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => navigateMenuPage("root")}
                  className="flex h-9 items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Menu</span>
                </button>
                <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {mobileMenuPage === "layout"
                    ? "View Layout"
                    : mobileMenuPage === "sort"
                    ? "Sort By"
                    : mobileMenuPage === "orientation"
                    ? "Orientation"
                    : "Select Album"}
                </span>
                <span className="w-12" />
              </div>

              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                {mobileMenuPage === "layout" &&
                  (
                    [
                      { id: "compact", label: "4 Columns", mode: "grid" as const, d: "compact" as const },
                      { id: "standard", label: "3 Columns", mode: "grid" as const, d: "standard" as const },
                      { id: "cards", label: "Large Cards", mode: "grid" as const, d: "cards" as const },
                      { id: "list", label: "List View", mode: "list" as const, d: density },
                    ] as const
                  ).map((opt) => {
                    const active =
                      opt.mode === "list"
                        ? viewMode === "list"
                        : viewMode === "grid" && density === opt.d;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setViewMode(opt.mode);
                          if (opt.mode === "grid") setDensity(opt.d);
                          setShowMobileOptionsSheet(false);
                          setMobileMenuPage("root");
                        }}
                        className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />}
                      </button>
                    );
                  })}

                {mobileMenuPage === "sort" &&
                  (
                    [
                      { id: "newest", label: "Newest First" },
                      { id: "oldest", label: "Oldest First" },
                      { id: "largest", label: "Largest Size" },
                      { id: "name", label: "Name (A–Z)" },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        onChangeFilter({ sortBy: s.id });
                        setShowMobileOptionsSheet(false);
                        setMobileMenuPage("root");
                      }}
                      className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                    >
                      <span>{s.label}</span>
                      {filter.sortBy === s.id && (
                        <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                    </button>
                  ))}

                {mobileMenuPage === "orientation" &&
                  (
                    [
                      { id: "all", label: "All Orientations" },
                      { id: "portrait", label: "Portrait (Vertical)" },
                      { id: "landscape", label: "Landscape (Wide)" },
                      { id: "square", label: "Square (1:1)" },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        onChangeFilter({ orientation: o.id });
                        setShowMobileOptionsSheet(false);
                        setMobileMenuPage("root");
                      }}
                      className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                    >
                      <span>{o.label}</span>
                      {filter.orientation === o.id && (
                        <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                    </button>
                  ))}

                {mobileMenuPage === "album" && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeFilter({ folderId: "all" });
                        setShowMobileOptionsSheet(false);
                        setMobileMenuPage("root");
                      }}
                      className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                    >
                      <span>All Albums</span>
                      {filter.folderId === "all" && (
                        <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                    </button>
                    {folders.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          onChangeFilter({ folderId: f.id });
                          setShowMobileOptionsSheet(false);
                          setMobileMenuPage("root");
                        }}
                        className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                      >
                        <span className="truncate">{f.name}</span>
                        {filter.folderId === f.id && (
                          <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                        )}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </MobileMenuPageView>
      </MobileBottomSheet>

      {/* Mobile Fixed Thumb-Zone Selection Dock */}
      {selectionMode && selectedItems.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4rem)] z-40 border-t border-black/10 bg-[#F7F7F5]/95 px-2 py-2 backdrop-blur-md dark:border-white/10 dark:bg-[#0D0E12]/95 md:hidden">
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              onClick={() => onShareItems(selectedItems)}
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-[#2563EB] dark:text-[#60A5FA]"
            >
              <Share2 className="h-[18px] w-[18px]" />
              <span className="text-[11px] font-medium">Share</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onBatchFavorite(
                  selectedItems.map((i) => i.id),
                  !allSelectedFavorited
                )
              }
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-zinc-700 dark:text-zinc-200"
            >
              <Heart
                className={`h-[18px] w-[18px] ${
                  allSelectedFavorited ? "fill-rose-500 text-rose-500" : ""
                }`}
              />
              <span className="text-[11px] font-medium">
                {allSelectedFavorited ? "Unfav" : "Favorite"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowMobileMoveSheet(true)}
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-zinc-700 dark:text-zinc-200"
            >
              <FolderInput className="h-[18px] w-[18px]" />
              <span className="text-[11px] font-medium">Move</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await onBatchDelete(selectedItems.map((i) => i.id));
                setSelectedIds([]);
                setSelectionMode(false);
              }}
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-rose-500"
            >
              <Trash2 className="h-[18px] w-[18px]" />
              <span className="text-[11px] font-medium">Delete</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMobileSelectionMore(true)}
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl text-zinc-700 dark:text-zinc-200"
            >
              <MoreHorizontal className="h-[18px] w-[18px]" />
              <span className="text-[11px] font-medium">More</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Selection "More Actions" Swipeable Bottom Sheet */}
      <MobileBottomSheet
        open={selectionMode && showMobileSelectionMore && selectedItems.length > 0}
        onClose={() => setShowMobileSelectionMore(false)}
        surfaceClassName="border-t border-black/10 bg-[#F7F7F5] dark:border-white/15 dark:bg-[#111216]"
        ariaLabel="More selection actions"
      >
        <div className="mb-2 px-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
          {selectedItems.length} item{selectedItems.length === 1 ? "" : "s"} selected
        </div>
        <div className="divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/5 dark:border-white/10 dark:bg-[#181B22]">
          {singleSelected && singleIsPreviewablePhoto && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowMobileSelectionMore(false);
                  onOpenEditor(singleSelected);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Edit Photo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileSelectionMore(false);
                  onOpenFaceCutout(singleSelected);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
              >
                <ScanFace className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Face Cutout Studio</span>
              </button>
            </>
          )}
          {singleSelected && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowMobileSelectionMore(false);
                  onOpenViewer(singleSelected);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
              >
                <ExternalLink className="h-4 w-4 text-zinc-500" />
                <span>Open Full View</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMobileSelectionMore(false);
                  onOpenDetails([singleSelected], true);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
              >
                <Edit3 className="h-4 w-4 text-zinc-500" />
                <span>Rename</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setShowMobileSelectionMore(false);
              onOpenDetails(selectedItems, false);
            }}
            className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
          >
            <Info className="h-4 w-4 text-zinc-500" />
            <span>Details</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMobileSelectionMore(false);
              onDownloadItems(selectedItems);
            }}
            className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
          >
            {selectedItems.length > 1 ? (
              <Archive className="h-4 w-4 text-zinc-500" />
            ) : (
              <Download className="h-4 w-4 text-zinc-500" />
            )}
            <span>{selectedItems.length > 1 ? "Save as ZIP" : "Save Copy"}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setShowMobileSelectionMore(false);
              await onDuplicateItems(selectedItems.map((i) => i.id));
            }}
            className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
          >
            <Copy className="h-4 w-4 text-zinc-500" />
            <span>Duplicate</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMobileSelectionMore(false);
              onStartSlideshow(selectedItems);
            }}
            className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
          >
            <Play className="h-4 w-4 text-zinc-500" />
            <span>Play Slideshow</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setShowMobileSelectionMore(false);
              await onBatchVault(selectedItems.map((i) => i.id));
              setSelectedIds([]);
              setSelectionMode(false);
            }}
            className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm font-medium text-zinc-900 dark:text-white"
          >
            <Lock className="h-4 w-4 text-zinc-500" />
            <span>Move to Private Vault</span>
          </button>
        </div>
      </MobileBottomSheet>

      {/* Mobile Move Folder Swipeable Bottom Sheet */}
      <MobileBottomSheet
        open={selectionMode && showMobileMoveSheet && selectedItems.length > 0}
        onClose={() => setShowMobileMoveSheet(false)}
        maxHeightClass="max-h-[70vh]"
        surfaceClassName="border-t border-black/10 bg-[#F7F7F5] dark:border-white/15 dark:bg-[#111216]"
        ariaLabel="Move to folder"
      >
        <div className="mb-3 flex items-center justify-between px-1">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
            Move {selectedItems.length} item{selectedItems.length === 1 ? "" : "s"} to
          </h3>
          <button
            type="button"
            onClick={() => setShowMobileMoveSheet(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-1.5">
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={async () => {
                await onBatchMoveFolder(
                  selectedItems.map((i) => i.id),
                  f.id
                );
                setShowMobileMoveSheet(false);
                setSelectedIds([]);
                setSelectionMode(false);
              }}
              className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-black/10 bg-white px-4 text-left text-sm font-medium text-zinc-900 active:scale-[0.99] dark:border-white/10 dark:bg-[#181B22] dark:text-white"
            >
              <span className="truncate">{f.name}</span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>
          ))}
        </div>
      </MobileBottomSheet>

      {/* Empty State */}
      {visibleItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 py-20 text-center dark:border-white/15">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No matching media files
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {isAndroidNativeApp()
              ? "No matching photos or videos found for the current filters."
              : "Adjust active filters or import photos, videos, audio, or RAW files from your device."}
          </p>
        </div>
      ) : (
        <>
          {showHighlightsStrip && (
            <section className="space-y-2 pb-1">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Highlights</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHighlights(false)}
                  className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
                >
                  <EyeOff className="h-3 w-3" />
                  <span>Hide</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:max-w-xl">
                {/* Card 1: Best Shots First */}
                <button
                  type="button"
                  onClick={() => onStartSlideshow([...bestShotHighlights].reverse())}
                  className="group relative h-32 overflow-hidden rounded-2xl bg-zinc-900 text-left focus:outline-none"
                >
                  <MediaThumb
                    item={
                      bestShotHighlights.find((x) => x.isFavorite) ??
                      bestShotHighlights[bestShotHighlights.length - 1]
                    }
                    hoverZoom
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/85" />
                  <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                    <Sparkles className="h-2.5 w-2.5 text-[#93C5FD]" />
                    BEST SHOTS
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-2.5 text-white">
                    <div className="truncate text-xs font-bold">
                      Top {bestShotHighlights.length} Picks
                    </div>
                    <div className="text-[10px] text-white/75">Tap to view</div>
                  </div>
                </button>

                {/* Card 2: Auto-Prepared Short Video Preview */}
                <button
                  type="button"
                  onClick={() => onStartSlideshow(bestShotHighlights)}
                  className="group relative h-32 overflow-hidden rounded-2xl bg-zinc-900 text-left focus:outline-none"
                >
                  <div className="h-full w-full transition-transform duration-[2400ms] ease-linear group-hover:scale-105">
                    <MediaThumb
                      item={
                        bestShotHighlights[
                          reelPreviewIdx % bestShotHighlights.length
                        ]
                      }
                    />
                  </div>
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/85" />
                  <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-[#2563EB]/90 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                    <Film className="h-2.5 w-2.5" />
                    SHORT VIDEO
                  </span>
                  <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                    <Play className="h-3 w-3 fill-current" />
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-2.5 text-white">
                    <div className="truncate text-xs font-bold">Auto Memory Reel</div>
                    <div className="text-[10px] text-white/75">
                      ~{Math.max(4, Math.round(bestShotHighlights.length * 2.5))}s · Ready
                    </div>
                  </div>
                </button>
              </div>
            </section>
          )}

          {viewMode === "list" ? (
        /* Clean Native List View grouped by date */
        <div
          ref={gridContainerRef}
          onTouchStart={handleContainerTouchStart}
          onTouchMove={handleContainerTouchMove}
          onTouchEnd={handleContainerTouchEnd}
          onTouchCancel={handleContainerTouchEnd}
          className={`space-y-6 select-none ${dragSelecting ? "touch-none" : ""}`}
        >
          {groupedSections.map((group, gi) => (
            <section key={group.label || gi}>
              {group.label && (
                <h2 className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
                  {group.label}
                </h2>
              )}
              <div className="divide-y divide-black/10 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111216]">
                {group.items.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const folderName = folders.find((f) => f.id === item.folderId)?.name ?? "Library";
                  const dateText = new Date(item.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  });

                  return (
                    <div
                      key={item.id}
                      data-media-id={item.id}
                      onTouchStart={(e) => handleTileTouchStart(e, item.id)}
                      onContextMenu={handleTileContextMenu}
                      className={`flex items-center gap-3 px-3 py-2.5 transition-colors sm:px-4 ${
                        isSelected
                          ? "bg-[#2563EB]/10"
                          : "hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                      }`}
                    >
                      {selectionMode && (
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.id)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200"
                          aria-label={isSelected ? "Deselect item" : "Select item"}
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleTileActivate(item)}
                        className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus:outline-none"
                      >
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-950 sm:h-16 sm:w-16">
                          <MediaThumb item={item} compact />
                          {(item.type === "video" || item.type === "audio") && item.durationSec && (
                            <span className="absolute bottom-1 right-1 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 font-mono-tabular text-[10px] text-white">
                              {item.type === "video" && <Film className="h-2.5 w-2.5" />}
                              {formatDuration(item.durationSec)}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                            {item.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                            <span>{folderName}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.type === "audio" || item.type === "file" || item.isPreviewable === false
                                ? (item.fileExtension || item.type).toUpperCase()
                                : `${item.width}×${item.height}`}
                            </span>
                            {item.durationSec && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatDuration(item.durationSec)}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{formatBytes(item.sizeBytes)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{dateText}</span>
                            {item.detectedFaces && item.detectedFaces.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#2563EB] dark:text-[#60A5FA]">
                                  {item.detectedFaces.length} face
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(item.id)}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-black/5 hover:text-rose-500 dark:hover:bg-white/10"
                          aria-label="Toggle favorite"
                        >
                          <Heart
                            className={`h-4 w-4 ${
                              item.isFavorite ? "fill-rose-500 text-rose-500" : ""
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenViewer(item)}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                          aria-label="Open media detail"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Grid View: Borderless Native Android Tiles (Compact / Standard) or Editorial Cards */
        <div
          ref={gridContainerRef}
          onTouchStart={handleContainerTouchStart}
          onTouchMove={handleContainerTouchMove}
          onTouchEnd={handleContainerTouchEnd}
          onTouchCancel={handleContainerTouchEnd}
          className={`space-y-6 select-none ${dragSelecting ? "touch-none" : ""}`}
        >
          {groupedSections.map((group, gi) => (
            <section key={group.label || gi}>
              {group.label && (
                <h2 className="mb-2.5 text-xs font-semibold tracking-wide text-zinc-500 dark:text-zinc-400">
                  {group.label}
                </h2>
              )}
              <div className={gridClass}>
                {group.items.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const isTileMode = density !== "cards";

                  return (
                    <div
                      key={item.id}
                      data-media-id={item.id}
                      onTouchStart={(e) => handleTileTouchStart(e, item.id)}
                      onContextMenu={handleTileContextMenu}
                      className={`group relative overflow-hidden transition-all ${
                        isTileMode
                          ? `rounded-sm sm:rounded-md bg-zinc-950 ${
                              isSelected ? "ring-2 ring-[#2563EB] ring-offset-1 ring-offset-black" : ""
                            }`
                          : `rounded-2xl border ${
                              isSelected
                                ? "border-[#2563EB] ring-2 ring-[#2563EB]"
                                : "border-black/10 bg-white dark:border-white/10 dark:bg-[#111216]"
                            }`
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleTileActivate(item)}
                        className="block w-full text-left focus:outline-none"
                      >
                        <div
                          className={`relative w-full overflow-hidden bg-zinc-950 ${
                            isTileMode ? "aspect-square" : "aspect-[4/5]"
                          }`}
                        >
                          <MediaThumb item={item} hoverZoom showDurationBadge />

                          {/* Show scrim title & resolution only in Editorial Cards mode */}
                          {!isTileMode && (
                            <>
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/80 via-black/35 to-transparent opacity-90 transition-opacity group-hover:opacity-100" />
                              <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                                <div className="truncate text-xs font-semibold">{item.title}</div>
                                <div className="mt-0.5 font-mono-tabular truncate text-[11px] text-zinc-300">
                                  {item.type === "audio" || item.type === "file" || item.isPreviewable === false
                                    ? `${(item.fileExtension || item.type).toUpperCase()}${
                                        item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ""
                                      }`
                                    : `${item.width} × ${item.height}`}
                                  {item.detectedFaces && item.detectedFaces.length > 0
                                    ? ` · ${item.detectedFaces.length} face`
                                    : ""}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      </button>

                      {/* Selection Checkbox or Favorite Indicator */}
                      {selectionMode ? (
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.id)}
                          className="absolute left-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-md bg-black/65 text-white backdrop-blur-sm"
                          aria-label={isSelected ? "Deselect item" : "Select item"}
                        >
                          {isSelected ? (
                            <CheckSquare className="h-4 w-4 text-[#60A5FA]" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(item.id);
                          }}
                          className={`absolute left-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-opacity ${
                            item.isFavorite
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                          }`}
                          aria-label="Toggle favorite"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${
                              item.isFavorite ? "fill-rose-500 text-rose-500" : ""
                            }`}
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
        </>
      )}

      {/* Pinch-to-Resize Grid Toast Badge */}
      {pinchFeedback && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full bg-zinc-900/90 px-4 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md dark:bg-white/95 dark:text-zinc-950 md:hidden">
          {pinchFeedback}
        </div>
      )}

      {/* Fast-Scroll Date Scrubber Handle (Mobile) */}
      {visibleItems.length >= 12 && !selectionMode && !showMobileOptionsSheet && (
        <div
          ref={scrubberTrackRef}
          data-no-tab-swipe="true"
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            e.stopPropagation();
            setScrubActive(true);
            handleScrubTouch(e.touches[0].clientY);
          }}
          onTouchMove={(e) => {
            if (e.touches.length !== 1) return;
            e.stopPropagation();
            handleScrubTouch(e.touches[0].clientY);
          }}
          onTouchEnd={() => setScrubActive(false)}
          onTouchCancel={() => setScrubActive(false)}
          className={`fixed bottom-24 right-0.5 top-28 z-30 w-7 touch-none transition-opacity duration-200 md:hidden ${
            scrubActive || showEdgeTrack ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
          aria-hidden="true"
        >
          <div
            style={{ top: `calc(${scrollProgress * 88}% + 2%)` }}
            className="absolute right-0.5 flex items-center gap-2.5"
          >
            {scrubActive && scrubLabel && (
              <div className="whitespace-nowrap rounded-full bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white shadow-lg">
                {scrubLabel}
              </div>
            )}
            <div
              className={`flex items-center justify-center rounded-full shadow-md transition-all ${
                scrubActive
                  ? "h-12 w-3 bg-[#2563EB]"
                  : "h-10 w-1.5 bg-zinc-700/70 dark:bg-white/60"
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
};
