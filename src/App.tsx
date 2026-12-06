import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  Github,
  Images,
  Loader2,
  Lock,
  Moon,
  Plus,
  ScanFace,
  Sun,
} from "lucide-react";
import {
  DetectedFaceMeta,
  FaceAngleCategory,
  FaceAngleRecord,
  FaceProfile,
  GalleryFolder,
  MainTab,
  MediaEdits,
  MediaFilterState,
  MediaItem,
} from "./types/gallery";
import {
  removeFaceAngle,
  removeFaceProfile,
  removeFolder,
  removeMediaItem,
  saveFaceAngle,
  saveFaceProfile,
  saveFolder,
  saveMediaBlob,
  saveMediaItem,
  initializeAndLoadGallery,
} from "./lib/offlineDb";
import {
  classifyMediaFile,
  probeAudioDuration,
  probeImageDecode,
  probeVideoMetadata,
} from "./lib/mediaFileSupport";
import {
  downloadMediaItems,
  mediaItemToBlob,
  shareMediaItems,
} from "./lib/mediaActions";
import { generateFeatheredFaceCutout } from "./lib/faceCutout";
import { analyzeMediaFacesWithAi } from "./lib/faceAnalysisClient";
import { PhotosView } from "./components/PhotosView";
import { FoldersView } from "./components/FoldersView";
import { FacesView } from "./components/FacesView";
import { VaultView } from "./components/VaultView";
import { MediaViewerModal } from "./components/MediaViewerModal";
import { MediaEditorModal } from "./components/MediaEditorModal";
import { FaceCutoutStudioModal } from "./components/FaceCutoutStudioModal";
import { SlideshowModal } from "./components/SlideshowModal";
import { AndroidExportModal } from "./components/AndroidExportModal";
import { MediaDetailsModal } from "./components/MediaDetailsModal";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { GitHubAuthState, GitHubSyncView } from "./components/GitHubSyncView";

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<MainTab>("photos");
  const [darkMode, setDarkMode] = useState(true);

  const [media, setMedia] = useState<MediaItem[]>([]);
  const [folders, setFolders] = useState<GalleryFolder[]>([]);
  const [profiles, setProfiles] = useState<FaceProfile[]>([]);
  const [angles, setAngles] = useState<FaceAngleRecord[]>([]);

  const [filter, setFilter] = useState<MediaFilterState>({
    query: "",
    type: "all",
    orientation: "all",
    favoritesOnly: false,
    facesOnly: false,
    folderId: "all",
    sortBy: "newest",
  });

  // Active modals
  const [viewerItemId, setViewerItemId] = useState<string | null>(null);
  const [editorItem, setEditorItem] = useState<MediaItem | null>(null);
  const [cutoutContext, setCutoutContext] = useState<{
    item: MediaItem;
    profileId?: string;
    angle?: FaceAngleCategory;
  } | null>(null);
  const [slideshowState, setSlideshowState] = useState<{
    items: MediaItem[];
    initialIndex: number;
  } | null>(null);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const [focusedFaceProfileId, setFocusedFaceProfileId] = useState<string | null>(null);
  const [detailsContext, setDetailsContext] = useState<{
    itemIds: string[];
    focusRename?: boolean;
  } | null>(null);

  const [scanningAi, setScanningAi] = useState(false);
  const [scanProgressLabel, setScanProgressLabel] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [githubAuth, setGithubAuth] = useState<GitHubAuthState | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [darkMode]);

  useEffect(() => {
    initializeAndLoadGallery()
      .then((data) => {
        setMedia(data.media);
        setFolders(data.folders);
        setProfiles(data.profiles);
        setAngles(data.angles);
      })
      .catch((err) => {
        console.error("Failed to initialize offline store:", err);
        setBannerMessage({
          type: "error",
          text: "Could not access IndexedDB offline storage.",
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const showToast = useCallback((type: "info" | "error", text: string) => {
    setBannerMessage({ type, text });
    setTimeout(() => {
      setBannerMessage((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const viewerItem = useMemo(
    () => media.find((m) => m.id === viewerItemId) ?? null,
    [media, viewerItemId]
  );

  const detailsItems = useMemo(
    () =>
      detailsContext
        ? media.filter((m) => detailsContext.itemIds.includes(m.id))
        : [],
    [detailsContext, media]
  );

  const viewerList = useMemo(() => {
    if (!viewerItem) return [];
    return media.filter((m) => m.isVaulted === viewerItem.isVaulted);
  }, [media, viewerItem]);

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const defaultFolder =
      filter.folderId !== "all"
        ? filter.folderId
        : folders[0]?.id ?? "folder_portraits";

    let importedCount = 0;
    for (const file of Array.from(files)) {
      try {
        const classified = classifyMediaFile(file);
        const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        await saveMediaBlob(id, file);
        const objectUrl = URL.createObjectURL(file);
        const baseTags = Array.from(
          new Set(["imported", classified.type, classified.extension].filter(Boolean))
        );

        let item: MediaItem;

        if (classified.type === "video") {
          const meta = await probeVideoMetadata(objectUrl);
          item = {
            id,
            title: classified.title,
            type: "video",
            src: objectUrl,
            thumbnailSrc: meta.thumbnailSrc,
            mimeType: classified.mimeType,
            fileExtension: classified.extension,
            hasBlob: true,
            isPreviewable: true,
            width: meta.width,
            height: meta.height,
            durationSec: meta.durationSec,
            sizeBytes: file.size,
            folderId: folders.find((f) => f.id === "folder_reels")?.id ?? defaultFolder,
            createdAt: Date.now(),
            isFavorite: false,
            isVaulted: false,
            tags: baseTags,
          };
        } else if (classified.type === "audio") {
          const durationSec = await probeAudioDuration(objectUrl);
          item = {
            id,
            title: classified.title,
            type: "audio",
            src: objectUrl,
            mimeType: classified.mimeType,
            fileExtension: classified.extension,
            hasBlob: true,
            isPreviewable: true,
            width: 1000,
            height: 1000,
            durationSec,
            sizeBytes: file.size,
            folderId: defaultFolder,
            createdAt: Date.now(),
            isFavorite: false,
            isVaulted: false,
            tags: baseTags,
          };
        } else if (classified.type === "photo") {
          const probed = await probeImageDecode(objectUrl);
          const photoTags = [...baseTags];
          if (classified.extension === "gif" || classified.extension === "apng") {
            photoTags.push("animated");
          }
          if (!probed.previewable) {
            photoTags.push("raw");
          }
          item = {
            id,
            title: classified.title,
            type: "photo",
            src: objectUrl,
            mimeType: classified.mimeType,
            fileExtension: classified.extension,
            hasBlob: true,
            isPreviewable: probed.previewable,
            width: probed.width,
            height: probed.height,
            sizeBytes: file.size,
            folderId: defaultFolder,
            createdAt: Date.now(),
            isFavorite: false,
            isVaulted: false,
            tags: Array.from(new Set(photoTags)),
          };
        } else {
          item = {
            id,
            title: classified.title,
            type: "file",
            src: objectUrl,
            mimeType: classified.mimeType,
            fileExtension: classified.extension,
            hasBlob: true,
            isPreviewable: false,
            width: 1000,
            height: 1000,
            sizeBytes: file.size,
            folderId: defaultFolder,
            createdAt: Date.now(),
            isFavorite: false,
            isVaulted: false,
            tags: baseTags,
          };
        }

        await saveMediaItem(item);
        setMedia((prev) => [item, ...prev]);
        importedCount += 1;
      } catch (err) {
        console.error("Failed to import file:", file.name, err);
      }
    }

    if (importedCount > 0) {
      showToast("info", `Imported ${importedCount} media file(s) to offline storage.`);
      setActiveTab("photos");
    } else {
      showToast("error", "Could not read selected file(s).");
    }
  };

  const handleToggleFavorite = async (id: string) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, isFavorite: !target.isFavorite };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
  };

  const handleToggleVault = async (id: string) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, isVaulted: !target.isVaulted };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
    if (viewerItemId === id) setViewerItemId(null);
    showToast(
      "info",
      updated.isVaulted ? "Moved to PIN-protected Private Vault." : "Restored to main gallery."
    );
  };

  const handleMoveFolder = async (id: string, folderId: string) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, folderId };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
  };

  const handleDeleteMedia = async (id: string) => {
    const target = media.find((m) => m.id === id);
    if (target?.src.startsWith("blob:")) {
      URL.revokeObjectURL(target.src);
    }
    await removeMediaItem(id);
    setMedia((prev) => prev.filter((m) => m.id !== id));
    if (viewerItemId === id) setViewerItemId(null);
  };

  const handleBatchMoveFolder = async (ids: string[], folderId: string) => {
    for (const id of ids) {
      await handleMoveFolder(id, folderId);
    }
  };

  const handleBatchVault = async (ids: string[]) => {
    for (const id of ids) {
      const target = media.find((m) => m.id === id);
      if (target && !target.isVaulted) {
        const updated = { ...target, isVaulted: true };
        await saveMediaItem(updated);
      }
    }
    setMedia((prev) =>
      prev.map((m) => (ids.includes(m.id) ? { ...m, isVaulted: true } : m))
    );
    showToast("info", `Moved ${ids.length} item(s) to Private Vault.`);
  };

  const handleBatchDelete = async (ids: string[]) => {
    for (const id of ids) {
      const target = media.find((m) => m.id === id);
      if (target?.src.startsWith("blob:")) {
        URL.revokeObjectURL(target.src);
      }
      await removeMediaItem(id);
    }
    setMedia((prev) => prev.filter((m) => !ids.includes(m.id)));
    showToast("info", `Deleted ${ids.length} item(s).`);
  };

  const handleRenameMedia = async (id: string, newTitle: string) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, title: newTitle };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
    showToast("info", `Renamed to "${newTitle}".`);
  };

  const handleUpdateMediaTags = async (id: string, tags: string[]) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, tags };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
  };

  const handleBatchFavorite = async (ids: string[], favorite: boolean) => {
    for (const id of ids) {
      const target = media.find((m) => m.id === id);
      if (target && target.isFavorite !== favorite) {
        await saveMediaItem({ ...target, isFavorite: favorite });
      }
    }
    setMedia((prev) =>
      prev.map((m) => (ids.includes(m.id) ? { ...m, isFavorite: favorite } : m))
    );
    showToast(
      "info",
      favorite
        ? `Added ${ids.length} item(s) to Favorites.`
        : `Removed ${ids.length} item(s) from Favorites.`
    );
  };

  const handleDuplicateMedia = async (ids: string[]) => {
    const clones: MediaItem[] = [];
    for (const id of ids) {
      const target = media.find((m) => m.id === id);
      if (!target) continue;
      const newId = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let nextSrc = target.src;
      if (target.hasBlob) {
        try {
          const blob = await mediaItemToBlob(target);
          await saveMediaBlob(newId, blob);
          nextSrc = URL.createObjectURL(blob);
        } catch {
          // Fallback to existing src
        }
      }
      const clone: MediaItem = {
        ...target,
        id: newId,
        title: `${target.title} (Copy)`,
        src: nextSrc,
        createdAt: Date.now(),
      };
      await saveMediaItem(clone);
      clones.push(clone);
    }
    if (clones.length > 0) {
      setMedia((prev) => [...clones, ...prev]);
      showToast("info", `Duplicated ${clones.length} file(s).`);
    }
  };

  const handleShareItems = async (items: MediaItem[]) => {
    const res = await shareMediaItems(items);
    if (res.status !== "cancelled" && res.message) {
      showToast("info", res.message);
    }
  };

  const handleDownloadItems = async (items: MediaItem[]) => {
    try {
      const msg = await downloadMediaItems(items);
      showToast("info", msg);
    } catch (err: unknown) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Could not export selected file(s)."
      );
    }
  };

  const handleSaveEditedCopy = async (
    editedDataUrl: string,
    width: number,
    height: number,
    edits: MediaEdits
  ) => {
    if (!editorItem) return;
    const exportsFolder =
      folders.find((f) => f.id === "folder_exports")?.id ?? editorItem.folderId;
    const copy: MediaItem = {
      ...editorItem,
      id: `media_${Date.now()}_edit`,
      title: `${editorItem.title} (Edited)`,
      src: editedDataUrl,
      mimeType: "image/jpeg",
      fileExtension: "jpg",
      hasBlob: false,
      isPreviewable: true,
      width,
      height,
      sizeBytes: Math.round((editedDataUrl.length * 3) / 4),
      folderId: exportsFolder,
      createdAt: Date.now(),
      edits: undefined, // Baked cleanly into copy
      tags: Array.from(new Set([...editorItem.tags, edits.filterPreset])),
    };
    await saveMediaItem(copy);
    setMedia((prev) => [copy, ...prev]);
    showToast("info", "Saved edited copy to Edited Exports.");
  };

  const handleOverwriteEdited = async (
    id: string,
    editedDataUrl: string,
    width: number,
    height: number
  ) => {
    const target = media.find((m) => m.id === id);
    if (!target) return;
    const updated: MediaItem = {
      ...target,
      src: editedDataUrl,
      mimeType: "image/jpeg",
      fileExtension: "jpg",
      hasBlob: false,
      isPreviewable: true,
      width,
      height,
      sizeBytes: Math.round((editedDataUrl.length * 3) / 4),
      edits: undefined,
    };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === id ? updated : m)));
    showToast("info", "Applied edits to image.");
  };

  const handleUpdateMediaFaces = async (
    mediaId: string,
    faces: DetectedFaceMeta[],
    tags?: string[]
  ) => {
    const target = media.find((m) => m.id === mediaId);
    if (!target) return;
    const updated: MediaItem = {
      ...target,
      detectedFaces: faces,
      tags: tags && tags.length > 0 ? Array.from(new Set([...target.tags, ...tags])) : target.tags,
    };
    await saveMediaItem(updated);
    setMedia((prev) => prev.map((m) => (m.id === mediaId ? updated : m)));
  };

  const handleSaveAngleToProfile = async (params: {
    profileId?: string;
    newProfileName?: string;
    descriptorSummary: string;
    angle: Omit<FaceAngleRecord, "id" | "profileId" | "capturedAt">;
  }) => {
    let targetId = params.profileId;
    const now = Date.now();

    if (!targetId) {
      targetId = `profile_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const newProfile: FaceProfile = {
        id: targetId,
        name: params.newProfileName || "Unnamed Person",
        descriptorSummary: params.descriptorSummary,
        coverCutoutUrl: params.angle.cutoutDataUrl,
        createdAt: now,
        updatedAt: now,
      };
      await saveFaceProfile(newProfile);
      setProfiles((prev) => [newProfile, ...prev]);
    } else {
      const existing = profiles.find((p) => p.id === targetId);
      if (existing) {
        const updatedProfile: FaceProfile = {
          ...existing,
          coverCutoutUrl: existing.coverCutoutUrl || params.angle.cutoutDataUrl,
          updatedAt: now,
        };
        await saveFaceProfile(updatedProfile);
        setProfiles((prev) =>
          prev.map((p) => (p.id === targetId ? updatedProfile : p))
        );
      }
    }

    const angleRecord: FaceAngleRecord = {
      ...params.angle,
      id: `angle_${now}_${Math.random().toString(36).slice(2, 6)}`,
      profileId: targetId,
      capturedAt: now,
    };

    await saveFaceAngle(angleRecord);
    setAngles((prev) => [angleRecord, ...prev]);
    showToast(
      "info",
      `Saved ${angleRecord.angleCategory} (${angleRecord.hardnessPercent}% hardness) cutout.`
    );
  };

  const handleScanGalleryWithAi = async () => {
    const photos = media.filter(
      (m) => m.type === "photo" && m.isPreviewable !== false && !m.isVaulted
    );
    if (photos.length === 0) return;

    const candidates = photos.filter((m) => !m.detectedFaces || m.detectedFaces.length === 0);
    const targets = candidates.length > 0 ? candidates : photos.slice(0, 4);

    setScanningAi(true);
    let workingProfiles = [...profiles];
    let addedAngles = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const photo = targets[i];
        setScanProgressLabel(`Scanning ${i + 1} / ${targets.length}...`);
        const res = await analyzeMediaFacesWithAi(photo.src, workingProfiles);
        if (res.faces.length === 0) continue;

        await handleUpdateMediaFaces(photo.id, res.faces, res.sceneTags);

        for (const face of res.faces) {
          const cutout = await generateFeatheredFaceCutout(photo.src, face.boundingBox, {
            hardnessPercent: 65,
            featherRadiusPx: 24,
            paddingRatio: 0.14,
            maskMode: "face_mask",
            headContour: face.headContour,
            faceMaskContour: face.faceMaskContour,
            yawDeg: face.yawDeg,
          });

          let pid = face.profileId;
          if (!pid) {
            pid = `profile_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const created: FaceProfile = {
              id: pid,
              name: face.suggestedName || `Person ${workingProfiles.length + 1}`,
              descriptorSummary: face.descriptorSummary,
              coverCutoutUrl: cutout.cutoutDataUrl,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            await saveFaceProfile(created);
            workingProfiles = [created, ...workingProfiles];
            setProfiles((prev) => [created, ...prev]);
          }

          const angleRec: FaceAngleRecord = {
            id: `angle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            profileId: pid,
            sourceMediaId: photo.id,
            angleCategory: face.angleCategory,
            yawDeg: face.yawDeg,
            pitchDeg: face.pitchDeg,
            rollDeg: face.rollDeg,
            hardnessPercent: 65,
            featherRadiusPx: 24,
            maskMode: "face_mask",
            cutoutDataUrl: cutout.cutoutDataUrl,
            originalCropUrl: cutout.originalCropUrl,
            boundingBox: face.boundingBox,
            capturedAt: Date.now(),
          };
          await saveFaceAngle(angleRec);
          setAngles((prev) => [angleRec, ...prev]);
          addedAngles += 1;
        }
      }

      showToast(
        "info",
        addedAngles > 0
          ? `AI detected & collected ${addedAngles} 65%-hardness face angle(s).`
          : "AI scan complete. No new faces found."
      );
    } catch (err: unknown) {
      showToast(
        "error",
        err instanceof Error ? err.message : "AI face scan encountered an error."
      );
    } finally {
      setScanningAi(false);
      setScanProgressLabel(null);
    }
  };

  const navItems: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "photos", label: "Photos", icon: Images },
    { id: "folders", label: "Folders", icon: FolderOpen },
    { id: "faces", label: "Faces", icon: ScanFace },
    { id: "vault", label: "Vault", icon: Lock },
    { id: "github", label: "GitHub", icon: Github },
  ];

  return (
    <div
      className="relative flex min-h-screen flex-col bg-[#F7F7F5] text-[#111317] dark:bg-[#000000] dark:text-[#F3F4F6]"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragActive(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragActive(false);
        handleImportFiles(e.dataTransfer.files);
      }}
    >
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="rounded-3xl border-2 border-dashed border-[#3B82F6] bg-[#0B0C10]/95 px-8 py-6 text-center text-white shadow-2xl">
            <p className="text-base font-semibold">Drop Any Media Files to Import</p>
            <p className="mt-1 text-xs text-zinc-400">
              Photos, RAW/HEIC, all videos (MP4, MKV, AVI, MOV), audio & more
            </p>
          </div>
        </div>
      )}

      {/* Hidden File Input Accepting All Media Formats */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="*/*"
        className="hidden"
        onChange={(e) => {
          handleImportFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-black/10 bg-[#F7F7F5]/92 backdrop-blur-md dark:border-white/10 dark:bg-[#000000]/92">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 md:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveTab("photos");
              setFilter((f) => ({ ...f, folderId: "all" }));
            }}
            className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Kroma Vault
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "text-zinc-950 dark:text-white"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                  }`}
                >
                  {nav.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[#2563EB]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Import Media</span>
            </button>
          </div>
        </div>
      </header>

      {/* Transient Notification Banner */}
      {bannerMessage && (
        <div className="mx-auto mt-3 w-full max-w-7xl px-4 md:px-6">
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
              bannerMessage.type === "error"
                ? "border-rose-500/35 bg-rose-500/10 text-rose-500"
                : "border-[#2563EB]/35 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]"
            }`}
          >
            {bannerMessage.text}
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 md:px-6 md:pb-12">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
            <p className="mt-3 text-xs font-medium">Loading offline gallery store...</p>
          </div>
        ) : (
          <>
            {activeTab === "photos" && (
              <PhotosView
                media={media}
                folders={folders}
                filter={filter}
                onChangeFilter={(patch) =>
                  setFilter((prev) => ({ ...prev, ...patch }))
                }
                onOpenViewer={(item) => setViewerItemId(item.id)}
                onStartSlideshow={(items) =>
                  setSlideshowState({ items, initialIndex: 0 })
                }
                onToggleFavorite={handleToggleFavorite}
                onBatchMoveFolder={handleBatchMoveFolder}
                onBatchVault={handleBatchVault}
                onBatchDelete={handleBatchDelete}
                onBatchFavorite={handleBatchFavorite}
                onDuplicateItems={handleDuplicateMedia}
                onShareItems={handleShareItems}
                onDownloadItems={handleDownloadItems}
                onOpenDetails={(selected, focusRename) =>
                  setDetailsContext({
                    itemIds: selected.map((i) => i.id),
                    focusRename,
                  })
                }
                onOpenEditor={(item) => setEditorItem(item)}
                onOpenFaceCutout={(item) => setCutoutContext({ item })}
              />
            )}

            {activeTab === "folders" && (
              <FoldersView
                folders={folders}
                media={media}
                onCreateFolder={async (name, description) => {
                  const newFolder: GalleryFolder = {
                    id: `folder_${Date.now()}`,
                    name,
                    description,
                    createdAt: Date.now(),
                  };
                  await saveFolder(newFolder);
                  setFolders((prev) => [...prev, newFolder]);
                }}
                onDeleteFolder={async (id) => {
                  const fallbackId =
                    folders.find((f) => f.id !== id)?.id ?? "folder_portraits";
                  const affected = media.filter((m) => m.folderId === id);
                  for (const item of affected) {
                    await saveMediaItem({ ...item, folderId: fallbackId });
                  }
                  setMedia((prev) =>
                    prev.map((m) =>
                      m.folderId === id ? { ...m, folderId: fallbackId } : m
                    )
                  );
                  await removeFolder(id);
                  setFolders((prev) => prev.filter((f) => f.id !== id));
                }}
                onOpenFolder={(folderId) => {
                  setFilter((prev) => ({ ...prev, folderId }));
                  setActiveTab("photos");
                }}
                onStartFolderSlideshow={(items) =>
                  setSlideshowState({ items, initialIndex: 0 })
                }
              />
            )}

            {activeTab === "faces" && (
              <FacesView
                profiles={profiles}
                angles={angles}
                media={media}
                scanningAi={scanningAi}
                scanProgressLabel={scanProgressLabel}
                focusedProfileId={focusedFaceProfileId}
                onClearFocusedProfile={() => setFocusedFaceProfileId(null)}
                onScanGalleryWithAi={handleScanGalleryWithAi}
                onCreateProfile={async (name, notes) => {
                  const p: FaceProfile = {
                    id: `profile_${Date.now()}`,
                    name,
                    descriptorSummary: notes || "Custom face angle collection",
                    coverCutoutUrl: "",
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  };
                  await saveFaceProfile(p);
                  setProfiles((prev) => [p, ...prev]);
                }}
                onRenameProfile={async (id, name) => {
                  const target = profiles.find((p) => p.id === id);
                  if (!target) return;
                  const updated = { ...target, name, updatedAt: Date.now() };
                  await saveFaceProfile(updated);
                  setProfiles((prev) =>
                    prev.map((p) => (p.id === id ? updated : p))
                  );
                }}
                onDeleteProfile={async (id) => {
                  const profileAngles = angles.filter((a) => a.profileId === id);
                  for (const a of profileAngles) {
                    await removeFaceAngle(a.id);
                  }
                  await removeFaceProfile(id);
                  setAngles((prev) => prev.filter((a) => a.profileId !== id));
                  setProfiles((prev) => prev.filter((p) => p.id !== id));
                }}
                onDeleteAngle={async (angleId) => {
                  await removeFaceAngle(angleId);
                  setAngles((prev) => prev.filter((a) => a.id !== angleId));
                }}
                onOpenCutoutFromPhoto={(item, targetProfileId, targetAngle) => {
                  setCutoutContext({
                    item,
                    profileId: targetProfileId,
                    angle: targetAngle,
                  });
                }}
              />
            )}

            {activeTab === "vault" && (
              <VaultView
                vaultedItems={media.filter((m) => m.isVaulted)}
                onOpenViewer={(item) => setViewerItemId(item.id)}
                onUnvault={handleToggleVault}
                onOpenAndroidExport={() => setShowAndroidModal(true)}
                onOpenDetails={(selected, focusRename) =>
                  setDetailsContext({
                    itemIds: selected.map((i) => i.id),
                    focusRename,
                  })
                }
                onShareItems={handleShareItems}
                onDownloadItems={handleDownloadItems}
                onBatchDelete={handleBatchDelete}
              />
            )}

            {activeTab === "github" && (
              <GitHubSyncView
                auth={githubAuth}
                onChangeAuth={setGithubAuth}
                onNotify={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="hidden md:block border-t border-black/10 py-5 dark:border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            Kroma Vault · Offline IndexedDB Storage · 65% Hardness Face Cutout Studio
          </span>
          <div className="flex items-center gap-4">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setShowAndroidModal(true)}
              className="hover:text-zinc-900 dark:hover:text-white"
            >
              Android 7+ Kotlin Architecture
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-white"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? "Light Mode" : "Dark Mode"}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Ergonomic Thumb-Zone Bottom Tab Bar (<= 15% viewport height combined with header) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 grid h-16 grid-cols-5 border-t border-black/10 bg-[#F7F7F5]/95 backdrop-blur-md dark:border-white/10 dark:bg-[#000000]/95 md:hidden"
        aria-label="Primary Mobile Navigation"
      >
        {navItems.map((nav) => {
          const Icon = nav.icon;
          const active = activeTab === nav.id;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => setActiveTab(nav.id)}
              className={`flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? "text-[#2563EB] dark:text-[#60A5FA]"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-medium tracking-tight">{nav.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {viewerItem && (
        <MediaViewerModal
          item={viewerItem}
          items={viewerList}
          folders={folders}
          profiles={profiles}
          onClose={() => setViewerItemId(null)}
          onSelectItem={(item) => setViewerItemId(item.id)}
          onToggleFavorite={handleToggleFavorite}
          onToggleVault={handleToggleVault}
          onMoveFolder={handleMoveFolder}
          onRenameItem={handleRenameMedia}
          onUpdateTags={handleUpdateMediaTags}
          onDuplicateItem={(id) => handleDuplicateMedia([id])}
          onShareItem={(target) => handleShareItems([target])}
          onDelete={handleDeleteMedia}
          onOpenEditor={(item) => setEditorItem(item)}
          onOpenFaceCutout={(item) => setCutoutContext({ item })}
          onOpenFaceProfile={(profileId) => {
            setViewerItemId(null);
            setFocusedFaceProfileId(profileId);
            setActiveTab("faces");
          }}
          onStartSlideshow={(startItem) => {
            const idx = Math.max(
              0,
              viewerList.findIndex((i) => i.id === startItem.id)
            );
            setSlideshowState({ items: viewerList, initialIndex: idx });
          }}
          onNotify={(msg) => showToast("info", msg)}
        />
      )}

      {detailsItems.length > 0 && detailsContext && (
        <MediaDetailsModal
          items={detailsItems}
          folders={folders}
          focusRename={detailsContext.focusRename}
          onClose={() => setDetailsContext(null)}
          onRenameItem={handleRenameMedia}
          onUpdateTags={handleUpdateMediaTags}
          onMoveFolder={handleMoveFolder}
          onShareItems={handleShareItems}
          onDownloadItems={handleDownloadItems}
          onOpenViewer={(item) => setViewerItemId(item.id)}
          onNotify={(msg) => showToast("info", msg)}
        />
      )}

      {editorItem && (
        <MediaEditorModal
          item={editorItem}
          onClose={() => setEditorItem(null)}
          onSaveCopy={handleSaveEditedCopy}
          onOverwrite={handleOverwriteEdited}
        />
      )}

      {cutoutContext && (
        <FaceCutoutStudioModal
          item={cutoutContext.item}
          profiles={profiles}
          initialProfileId={cutoutContext.profileId}
          initialAngle={cutoutContext.angle}
          onClose={() => setCutoutContext(null)}
          onUpdateMediaFaces={handleUpdateMediaFaces}
          onSaveAngleToProfile={handleSaveAngleToProfile}
        />
      )}

      {slideshowState && (
        <SlideshowModal
          items={slideshowState.items}
          initialIndex={slideshowState.initialIndex}
          onClose={() => setSlideshowState(null)}
        />
      )}

      {showAndroidModal && (
        <AndroidExportModal onClose={() => setShowAndroidModal(false)} />
      )}
    </div>
  );
}
