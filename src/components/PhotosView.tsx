import React, { useMemo, useState } from "react";
import {
  Archive,
  CheckSquare,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Film,
  FolderInput,
  Grid3x3,
  Heart,
  Info,
  LayoutGrid,
  List,
  Lock,
  Play,
  ScanFace,
  Search,
  Share2,
  SlidersHorizontal,
  Square,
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

interface PhotosViewProps {
  media: MediaItem[];
  folders: GalleryFolder[];
  filter: MediaFilterState;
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
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchFolderId, setBatchFolderId] = useState<string>(
    folders[0]?.id ?? "folder_portraits"
  );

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

  return (
    <div className="space-y-4">
      {/* Compact Android Gallery Toolbar */}
      <div className="flex flex-col gap-3 border-b border-black/10 pb-4 dark:border-white/10">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-baseline justify-between gap-3 md:block">
            <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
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
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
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

      {/* Batch Selection Action Bar */}
      {selectionMode && (
        <div className="space-y-3 rounded-2xl border border-[#2563EB]/40 bg-[#2563EB]/10 p-4">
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
      ) : viewMode === "list" ? (
        /* Clean Native List View grouped by date */
        <div className="space-y-6">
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
                        onClick={() =>
                          selectionMode ? toggleSelect(item.id) : onOpenViewer(item)
                        }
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
        <div className="space-y-6">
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
                        onClick={() =>
                          selectionMode ? toggleSelect(item.id) : onOpenViewer(item)
                        }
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
    </div>
  );
};
