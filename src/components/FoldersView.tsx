import React, { useState } from "react";
import { ChevronRight, Folder, FolderPlus, LayoutGrid, List, Play, Trash2 } from "lucide-react";
import { GalleryFolder, MediaItem, ViewLayoutMode } from "../types/gallery";
import { MediaThumb } from "./MediaThumb";
import { isAndroidNativeApp } from "../lib/androidBridge";

interface FoldersViewProps {
  folders: GalleryFolder[];
  media: MediaItem[];
  onCreateFolder: (name: string, description: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onOpenFolder: (folderId: string) => void;
  onStartFolderSlideshow: (items: MediaItem[]) => void;
}

export const FoldersView: React.FC<FoldersViewProps> = ({
  folders,
  media,
  onCreateFolder,
  onDeleteFolder,
  onOpenFolder,
  onStartFolderSlideshow,
}) => {
  const [viewMode, setViewMode] = useState<ViewLayoutMode>("grid");
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateFolder(name.trim(), desc.trim());
    setName("");
    setDesc("");
    setShowCreate(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-black/10 pb-4 dark:border-white/10 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
            Folders
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 md:text-sm">
            {isAndroidNativeApp()
              ? "Device albums and custom folders."
              : "Organize photos and videos into offline albums for fast browsing and slideshows."}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <div
            className="flex h-11 items-center rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#111216]"
            role="group"
            aria-label="Folder layout mode"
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
              aria-label="Folder grid view"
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
              aria-label="Folder list view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" />
            <span>New Folder</span>
          </button>
        </div>
      </div>

      {viewMode === "list" ? (
        <div className="divide-y divide-black/10 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111216]">
          {folders.map((folder) => {
            const items = media.filter((m) => m.folderId === folder.id && !m.isVaulted);
            const cover = items[0];
            const totalMb = (
              items.reduce((acc, i) => acc + i.sizeBytes, 0) /
              (1024 * 1024)
            ).toFixed(1);

            return (
              <div
                key={folder.id}
                className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03] sm:px-4"
              >
                <button
                  type="button"
                  onClick={() => onOpenFolder(folder.id)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus:outline-none"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-900 sm:h-16 sm:w-16">
                    {cover ? (
                      <MediaThumb item={cover} compact />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-500">
                        <Folder className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {folder.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{items.length} items</span>
                      <span aria-hidden="true">·</span>
                      <span>{totalMb} MB</span>
                      {folder.description && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans truncate">{folder.description}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onStartFolderSlideshow(items)}
                      className="flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
                      title="Play folder slideshow"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Play</span>
                    </button>
                  )}
                  {folders.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteFolder(folder.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                      title="Delete folder"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label={`Open ${folder.name}`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((folder) => {
            const items = media.filter((m) => m.folderId === folder.id && !m.isVaulted);
            const cover = items[0];
            const totalMb = (
              items.reduce((acc, i) => acc + i.sizeBytes, 0) /
              (1024 * 1024)
            ).toFixed(1);

            return (
              <div
                key={folder.id}
                className="group overflow-hidden rounded-2xl border border-black/10 bg-white transition-colors hover:border-[#2563EB]/50 dark:border-white/10 dark:bg-[#111216]"
              >
                <button
                  type="button"
                  onClick={() => onOpenFolder(folder.id)}
                  className="block w-full text-left focus:outline-none"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-900">
                    {cover ? (
                      <MediaThumb item={cover} hoverZoom />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-500">
                        <Folder className="h-10 w-10" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <div className="truncate text-base font-semibold">{folder.name}</div>
                      <div className="font-mono-tabular text-xs text-zinc-300">
                        {items.length} items · {totalMb} MB
                      </div>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between px-4 py-3">
                  <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {folder.description || "Local gallery folder"}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartFolderSlideshow(items)}
                        className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Play
                      </button>
                    )}
                    {folders.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteFolder(folder.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete folder (items move to first folder)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#121318]"
          >
            <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
              Create Gallery Folder
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Folder Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Client Shoots"
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-3 text-sm text-zinc-900 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#1B1E27] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="e.g. RAW and graded deliverables"
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-3 text-sm text-zinc-900 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#1B1E27] dark:text-white"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-10 rounded-xl px-4 text-xs font-medium text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Create Folder
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
