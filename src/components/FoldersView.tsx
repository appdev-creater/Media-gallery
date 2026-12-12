import React, { useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Folder, FolderPlus, LayoutGrid, List, Moon, MoreVertical, Play, Sun, Trash2 } from "lucide-react";
import { GalleryFolder, MediaItem, ViewLayoutMode } from "../types/gallery";
import { MediaThumb } from "./MediaThumb";
import { isAndroidNativeApp } from "../lib/androidBridge";
import { MobileBottomSheet, MobileMenuPageView } from "./MobileBottomSheet";
import { pushBackHandler } from "../lib/backRegistry";

interface FoldersViewProps {
  folders: GalleryFolder[];
  media: MediaItem[];
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onCreateFolder: (name: string, description: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onOpenFolder: (folderId: string) => void;
  onStartFolderSlideshow: (items: MediaItem[]) => void;
}

export const FoldersView: React.FC<FoldersViewProps> = ({
  folders,
  media,
  darkMode,
  onToggleDarkMode,
  onCreateFolder,
  onDeleteFolder,
  onOpenFolder,
  onStartFolderSlideshow,
}) => {
  const [viewMode, setViewMode] = useState<ViewLayoutMode>("grid");
  const [showCreate, setShowCreate] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [mobileMenuPage, setMobileMenuPage] = useState<"root" | "view">("root");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");

  useEffect(() => {
    if (!showCreate) return;
    return pushBackHandler(() => {
      setShowCreate(false);
      return true;
    });
  }, [showCreate]);

  useEffect(() => {
    if (!showMobileMenu || mobileMenuPage === "root") return;
    return pushBackHandler(() => {
      setMobileMenuPage("root");
      return true;
    });
  }, [showMobileMenu, mobileMenuPage]);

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
      <div className="flex items-center justify-between gap-3 border-b border-black/10 pb-3 dark:border-white/10 md:pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
            Folders
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-zinc-600 dark:text-zinc-400 md:text-sm">
            {isAndroidNativeApp()
              ? "Device albums & custom folders"
              : "Organize photos and videos into offline albums for fast browsing and slideshows."}
          </p>
        </div>

        {/* Mobile Actions */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuPage("root");
              setShowMobileMenu(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-zinc-800 transition-colors active:scale-95 dark:border-white/10 dark:bg-[#14161D] dark:text-zinc-100"
            aria-label="Folder options menu"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden shrink-0 items-center gap-2 md:flex">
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
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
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
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-900 sm:aspect-[16/10]">
                    {cover ? (
                      <MediaThumb item={cover} hoverZoom />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-500">
                        <Folder className="h-10 w-10" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 text-white sm:bottom-3 sm:left-4 sm:right-4">
                      <div className="truncate text-sm font-semibold sm:text-base">{folder.name}</div>
                      <div className="font-mono-tabular text-[11px] text-zinc-300 sm:text-xs">
                        {items.length} items · {totalMb} MB
                      </div>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between px-3 py-2 sm:px-4 sm:py-3">
                  <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400 sm:text-xs">
                    {folder.description || "Album"}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartFolderSlideshow(items)}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Play</span>
                      </button>
                    )}
                    {folders.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteFolder(folder.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete folder"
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
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setShowCreate(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl border border-black/10 bg-white p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] shadow-2xl dark:border-white/15 dark:bg-[#121318] sm:rounded-2xl sm:p-6"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-300 dark:bg-white/20 sm:hidden" />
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

      {/* Native Mobile Overflow List Menu Sheet */}
      <MobileBottomSheet
        open={showMobileMenu}
        onClose={() => {
          setShowMobileMenu(false);
          setMobileMenuPage("root");
        }}
        ariaLabel="Folders menu"
      >
        <MobileMenuPageView
          pageKey={mobileMenuPage}
          direction={mobileMenuPage === "view" ? 1 : -1}
        >
          {mobileMenuPage === "root" ? (
            <div className="space-y-3">
              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMenu(false);
                    setShowCreate(true);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <FolderPlus className="h-[18px] w-[18px] text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>New Folder</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => setMobileMenuPage("view")}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <LayoutGrid className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>View</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{viewMode === "grid" ? "Grid" : "List"}</span>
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
                  onClick={() => setMobileMenuPage("root")}
                  className="flex h-9 items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Menu</span>
                </button>
                <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Folder Layout
                </span>
                <span className="w-12" />
              </div>

              <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
                {(
                  [
                    { id: "grid", label: "Grid View" },
                    { id: "list", label: "List View" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setViewMode(opt.id);
                      setShowMobileMenu(false);
                      setMobileMenuPage("root");
                    }}
                    className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-medium text-zinc-900 active:bg-black/5 dark:text-white dark:active:bg-white/5"
                  >
                    <span>{opt.label}</span>
                    {viewMode === opt.id && (
                      <Check className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </MobileMenuPageView>
      </MobileBottomSheet>
    </div>
  );
};
