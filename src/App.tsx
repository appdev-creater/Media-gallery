import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  FolderOpen,
  Github,
  Images,
  Loader2,
  Lock,
  Moon,
  Plus,
  ScanFace,
  Smartphone,
  Sun,
} from "lucide-react";
import {
  AndroidMediaAccessInfo,
  fetchAndroidDeviceMedia,
  getAndroidMediaAccessInfo,
  isAndroidNativeApp,
  openAndroidAppSettings,
  requestAndroidMediaPermission,
  setAndroidCanNavigateBack,
} from "./lib/androidBridge";
import {
  dispatchBackHandler,
  hasActiveBackHandlers,
  pushBackHandler,
  subscribeBackHandlers,
} from "./lib/backRegistry";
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
import { BrandIconStudioView } from "./components/BrandIconStudioView";

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<MainTab>(() =>
    isAndroidNativeApp() ? "photos" : "brand"
  );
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
    faceId?: string;
  } | null>(null);
  const [slideshowState, setSlideshowState] = useState<{
    items: MediaItem[];
    initialIndex: number;
  } | null>(null);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const [focusedFaceProfileId, setFocusedFaceProfileId] = useState<string | null>(null);
  const [openedFolderFromFoldersTab, setOpenedFolderFromFoldersTab] = useState(false);
  const [detailsContext, setDetailsContext] = useState<{
    itemIds: string[];
    focusRename?: boolean;
  } | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [githubAuth, setGithubAuth] = useState<GitHubAuthState | null>(null);
  const isAndroidApp = isAndroidNativeApp();
  const [mediaAccessInfo, setMediaAccessInfo] = useState<AndroidMediaAccessInfo>(() =>
    getAndroidMediaAccessInfo()
  );
  const mediaRef = useRef<MediaItem[]>([]);
  const foldersRef = useRef<GalleryFolder[]>([]);
  const autoPromptedRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [tabDirection, setTabDirection] = useState(1);
  const [tabSwipeDx, setTabSwipeDx] = useState(0);
  const tabSwipeRef = useRef<{
    x: number;
    y: number;
    locked: "x" | "y" | null;
  } | null>(null);

  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  useEffect(() => {
    foldersRef.current = folders;
  }, [folders]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [darkMode]);

  const syncAndroidGallery = useCallback(
    async (baseMedia: MediaItem[], baseFolders: GalleryFolder[]) => {
      if (!isAndroidNativeApp()) return;
      const rawHidden = localStorage.getItem("kroma_hidden_device_ids");
      const hiddenIds = new Set<string>(rawHidden ? JSON.parse(rawHidden) : []);
      const deviceItems = await fetchAndroidDeviceMedia(500);
      const nonDeviceItems = baseMedia.filter((m) => !m.id.startsWith("device_"));
      if (deviceItems.length === 0) {
        setMedia(nonDeviceItems);
        return;
      }

        const nextFolders = [...baseFolders];
        const folderIdByName = new Map(
          nextFolders.map((f) => [f.name.toLowerCase(), f.id])
        );

        for (const d of deviceItems) {
          const bucket = d.bucketName || "Phone Gallery";
          if (!folderIdByName.has(bucket.toLowerCase())) {
            const slug = bucket
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "_")
              .replace(/^_+|_+$/g, "");
            const folderId = `folder_device_${slug || "gallery"}`;
            if (!nextFolders.some((f) => f.id === folderId)) {
              const newFolder: GalleryFolder = {
                id: folderId,
                name: bucket,
                description: `Phone album (${bucket})`,
                createdAt: Date.now(),
              };
              await saveFolder(newFolder);
              nextFolders.push(newFolder);
            }
            folderIdByName.set(bucket.toLowerCase(), folderId);
          }
        }

        const existingMap = new Map(baseMedia.map((m) => [m.id, m]));
        const mergedDeviceItems: MediaItem[] = [];

        for (const d of deviceItems) {
          if (hiddenIds.has(d.id)) continue;
          const prev = existingMap.get(d.id);
          const defaultFolderId =
            folderIdByName.get((d.bucketName || "Phone Gallery").toLowerCase()) ??
            nextFolders[0]?.id ??
            "folder_portraits";

          if (prev) {
            mergedDeviceItems.push({
              ...prev,
              src: d.src,
              thumbnailSrc: d.thumbnailSrc,
            });
          } else {
            mergedDeviceItems.push({
              id: d.id,
              title: d.title,
              type: d.type,
              src: d.src,
              thumbnailSrc: d.thumbnailSrc,
              mimeType: d.mimeType,
              fileExtension: d.fileExtension,
              hasBlob: false,
              isPreviewable: true,
              width: d.width,
              height: d.height,
              durationSec: d.durationSec,
              sizeBytes: d.sizeBytes,
              folderId: defaultFolderId,
              createdAt: d.createdAt,
              isFavorite: false,
              isVaulted: false,
              tags: ["phone", d.type, (d.bucketName || "gallery").toLowerCase()],
            });
          }
        }

        const combined = [...mergedDeviceItems, ...nonDeviceItems].sort(
          (a, b) => b.createdAt - a.createdAt
        );
        setFolders(nextFolders);
        setMedia(combined);
    },
    []
  );

  useEffect(() => {
    initializeAndLoadGallery()
      .then(async (data) => {
        setMedia(data.media);
        setFolders(data.folders);
        setProfiles(data.profiles);
        setAngles(data.angles);
        if (isAndroidNativeApp()) {
          const access = getAndroidMediaAccessInfo();
          setMediaAccessInfo(access);
          if (access.hasAnyVisual || access.hasAudio) {
            await syncAndroidGallery(data.media, data.folders);
          }
          if (!access.hasFullVisual && !access.hasLimitedVisual && !autoPromptedRef.current) {
            autoPromptedRef.current = true;
            await requestAndroidMediaPermission();
            const nextAccess = getAndroidMediaAccessInfo();
            setMediaAccessInfo(nextAccess);
            if (nextAccess.hasAnyVisual || nextAccess.hasAudio) {
              await syncAndroidGallery(data.media, data.folders);
            }
          }
        }
      })
      .catch((err) => {
        console.error("Failed to initialize offline store:", err);
        setBannerMessage({
          type: "error",
          text: "Could not access gallery storage.",
        });
      })
      .finally(() => setLoading(false));
  }, [syncAndroidGallery]);

  useEffect(() => {
    if (!isAndroidNativeApp()) return;
    window.__onKromaAppResumed = () => {
      const nextAccess = getAndroidMediaAccessInfo();
      setMediaAccessInfo(nextAccess);
      if (nextAccess.hasAnyVisual || nextAccess.hasAudio) {
        syncAndroidGallery(mediaRef.current, foldersRef.current);
      }
    };
    return () => {
      delete window.__onKromaAppResumed;
    };
  }, [syncAndroidGallery]);

  useEffect(() => {
    if (!isAndroidNativeApp()) return;
    const canHandleBack = Boolean(
      showAndroidModal ||
        detailsContext ||
        cutoutContext ||
        editorItem ||
        slideshowState ||
        viewerItemId ||
        activeTab !== "photos"
    );
    setAndroidCanNavigateBack(canHandleBack);

    window.__kromaHandleAndroidBack = () => {
      if (showAndroidModal) {
        setShowAndroidModal(false);
        return true;
      }
      if (detailsContext) {
        setDetailsContext(null);
        return true;
      }
      if (cutoutContext) {
        setCutoutContext(null);
        return true;
      }
      if (editorItem) {
        setEditorItem(null);
        return true;
      }
      if (slideshowState) {
        setSlideshowState(null);
        return true;
      }
      if (viewerItemId) {
        setViewerItemId(null);
        return true;
      }
      if (activeTab !== "photos") {
        setActiveTab("photos");
        return true;
      }
      return false;
    };

    return () => {
      delete window.__kromaHandleAndroidBack;
    };
  }, [
    activeTab,
    cutoutContext,
    detailsContext,
    editorItem,
    showAndroidModal,
    slideshowState,
    viewerItemId,
  ]);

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

  const markDeviceItemsHidden = (ids: string[]) => {
    const deviceIds = ids.filter((id) => id.startsWith("device_"));
    if (deviceIds.length === 0) return;
    try {
      const raw = localStorage.getItem("kroma_hidden_device_ids");
      const current = new Set<string>(raw ? JSON.parse(raw) : []);
      deviceIds.forEach((id) => current.add(id));
      localStorage.setItem("kroma_hidden_device_ids", JSON.stringify(Array.from(current)));
    } catch {
      // Ignore storage errors
    }
  };

  const handleDeleteMedia = async (id: string) => {
    const target = media.find((m) => m.id === id);
    if (target?.src.startsWith("blob:")) {
      URL.revokeObjectURL(target.src);
    }
    markDeviceItemsHidden([id]);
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
    markDeviceItemsHidden(ids);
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

  const navItems: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = useMemo(
    () => [
      { id: "photos", label: "Photos", icon: Images },
      { id: "folders", label: "Folders", icon: FolderOpen },
      { id: "faces", label: "Faces", icon: ScanFace },
      { id: "vault", label: "Vault", icon: Lock },
      ...(!isAndroidApp ? [{ id: "github" as MainTab, label: "GitHub", icon: Github }] : []),
    ],
    [isAndroidApp]
  );

  const switchTab = useCallback(
    (nextTab: MainTab) => {
      if (nextTab === activeTab) return;
      const curIdx = navItems.findIndex((n) => n.id === activeTab);
      const nextIdx = navItems.findIndex((n) => n.id === nextTab);
      setTabDirection(nextIdx >= curIdx ? 1 : -1);
      setActiveTab(nextTab);
    },
    [activeTab, navItems]
  );

  useEffect(() => {
    if (!editorItem) return;
    return pushBackHandler(() => {
      setEditorItem(null);
      return true;
    });
  }, [editorItem]);

  useEffect(() => {
    if (!cutoutContext) return;
    return pushBackHandler(() => {
      setCutoutContext(null);
      return true;
    });
  }, [cutoutContext]);

  useEffect(() => {
    if (!detailsContext) return;
    return pushBackHandler(() => {
      setDetailsContext(null);
      return true;
    });
  }, [detailsContext]);

  useEffect(() => {
    if (!showAndroidModal) return;
    return pushBackHandler(() => {
      setShowAndroidModal(false);
      return true;
    });
  }, [showAndroidModal]);

  useEffect(() => {
    if (filter.folderId === "all") {
      setOpenedFolderFromFoldersTab(false);
    }
  }, [filter.folderId]);

  useEffect(() => {
    const syncCanGoBack = () => {
      setAndroidCanNavigateBack(
        hasActiveBackHandlers() ||
          activeTab !== "photos" ||
          filter.folderId !== "all"
      );
    };
    syncCanGoBack();
    const unsubscribe = subscribeBackHandlers(syncCanGoBack);

    window.__kromaHandleAndroidBack = () => {
      if (dispatchBackHandler()) {
        return true;
      }
      if (activeTab === "photos" && filter.folderId !== "all") {
        const returnToFolders = openedFolderFromFoldersTab;
        setOpenedFolderFromFoldersTab(false);
        setFilter((prev) => ({ ...prev, folderId: "all" }));
        if (returnToFolders) {
          switchTab("folders");
        }
        return true;
      }
      if (activeTab !== "photos") {
        switchTab("photos");
        return true;
      }
      return false;
    };

    return () => {
      unsubscribe();
      delete window.__kromaHandleAndroidBack;
    };
  }, [activeTab, filter.folderId, openedFolderFromFoldersTab, switchTab]);

  const handleMainTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || hasActiveBackHandlers()) {
      tabSwipeRef.current = null;
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest("[data-no-tab-swipe='true'], input, textarea, select, video, audio")) {
      tabSwipeRef.current = null;
      return;
    }
    tabSwipeRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      locked: null,
    };
  };

  const handleMainTouchMove = (e: React.TouchEvent) => {
    const st = tabSwipeRef.current;
    if (!st || e.touches.length !== 1) return;
    if (hasActiveBackHandlers()) {
      tabSwipeRef.current = null;
      setTabSwipeDx(0);
      return;
    }
    const dx = e.touches[0].clientX - st.x;
    const dy = e.touches[0].clientY - st.y;
    if (!st.locked) {
      if (Math.hypot(dx, dy) < 16) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.45) {
        st.locked = "x";
      } else {
        st.locked = "y";
        return;
      }
    }
    if (st.locked === "x") {
      const curIdx = navItems.findIndex((n) => n.id === activeTab);
      const atStart = curIdx === 0 && dx > 0;
      const atEnd = curIdx === navItems.length - 1 && dx < 0;
      const damped = atStart || atEnd ? dx * 0.22 : Math.max(-96, Math.min(96, dx * 0.45));
      setTabSwipeDx(damped);
    }
  };

  const handleMainTouchEnd = (e: React.TouchEvent) => {
    const st = tabSwipeRef.current;
    tabSwipeRef.current = null;
    if (!st || st.locked !== "x") {
      setTabSwipeDx(0);
      return;
    }
    const touch = e.changedTouches[0];
    const dx = touch ? touch.clientX - st.x : 0;
    setTabSwipeDx(0);

    const curIdx = navItems.findIndex((n) => n.id === activeTab);
    if (dx < -62 && curIdx < navItems.length - 1) {
      switchTab(navItems[curIdx + 1].id);
    } else if (dx > 62 && curIdx > 0) {
      switchTab(navItems[curIdx - 1].id);
    }
  };

  return (
    <div
      className="relative flex min-h-screen flex-col bg-[#F7F7F5] text-[#111317] dark:bg-[#000000] dark:text-[#F3F4F6]"
      onDragEnter={(e) => {
        if (isAndroidApp) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragActive(true);
      }}
      onDragOver={(e) => {
        if (isAndroidApp) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (isAndroidApp) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragActive(false);
      }}
      onDrop={(e) => {
        if (isAndroidApp) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragActive(false);
        handleImportFiles(e.dataTransfer.files);
      }}
    >
      {!isAndroidApp && dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="rounded-3xl border-2 border-dashed border-[#3B82F6] bg-[#0B0C10]/95 px-8 py-6 text-center text-white shadow-2xl">
            <p className="text-base font-semibold">Drop Any Media Files to Import</p>
            <p className="mt-1 text-xs text-zinc-400">
              Photos, RAW/HEIC, all videos (MP4, MKV, AVI, MOV), audio & more
            </p>
          </div>
        </div>
      )}

      {/* Hidden File Input Accepting All Media Formats (Web only) */}
      {!isAndroidApp && (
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
      )}

      {/* Desktop 3-Zone Top Navigation Bar (hidden on mobile native view) */}
      <header className="hidden md:block sticky top-0 z-30 border-b border-black/10 bg-[#F7F7F5]/92 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-white/10 dark:bg-[#000000]/92">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-6 px-3.5 md:h-14 md:gap-8 md:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              switchTab("photos");
              setFilter((f) => ({ ...f, folderId: "all" }));
            }}
            className="text-base font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0 md:text-lg"
          >
            SmritiNilay
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => switchTab(nav.id)}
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

          {/* Zone 3: Single Primary CTA (Web) or Theme Toggle (Android Native) */}
          <div className="shrink-0">
            {isAndroidApp ? (
              <button
                type="button"
                aria-label={darkMode ? "Switch to light theme" : "Switch to dark theme"}
                onClick={() => setDarkMode((prev) => !prev)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.05] text-zinc-700 transition-colors hover:bg-black/[0.08] dark:bg-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.12]"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Import Media</span>
              </button>
            )}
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
      <main
        onTouchStart={handleMainTouchStart}
        onTouchMove={handleMainTouchMove}
        onTouchEnd={handleMainTouchEnd}
        onTouchCancel={handleMainTouchEnd}
        className="mx-auto w-full max-w-7xl flex-1 touch-pan-y overflow-x-clip px-3 pb-24 pt-[calc(env(safe-area-inset-top)+0.65rem)] md:px-6 md:pb-12 md:pt-6"
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
            <p className="mt-3 text-xs font-medium">Loading gallery...</p>
          </div>
        ) : (
          <motion.div
            key={activeTab}
            initial={{ opacity: 0.72, x: tabDirection * 24 }}
            animate={{ opacity: 1, x: tabSwipeDx }}
            transition={
              tabSwipeDx !== 0
                ? { type: "tween", duration: 0 }
                : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
            }
          >
            {activeTab === "photos" && (
              <>
                {isAndroidApp && !mediaAccessInfo.hasFullVisual && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#111216]">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]">
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                          {mediaAccessInfo.hasLimitedVisual
                            ? "Limited Photo Access"
                            : "Photos & Videos Access Needed"}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {mediaAccessInfo.hasLimitedVisual
                            ? "Allow all photos and videos to show every phone album."
                            : "Allow access to view your device photos and videos."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await requestAndroidMediaPermission();
                          const nextAccess = getAndroidMediaAccessInfo();
                          setMediaAccessInfo(nextAccess);
                          if (nextAccess.hasAnyVisual || nextAccess.hasAudio) {
                            await syncAndroidGallery(media, folders);
                          } else {
                            showToast(
                              "error",
                              "Allow Photos and Videos access in Permissions to load your gallery."
                            );
                          }
                        }}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
                      >
                        <span>
                          {mediaAccessInfo.hasLimitedVisual
                            ? "Allow Full Access"
                            : "Allow Photos & Videos"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidAppSettings()}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 bg-black/[0.04] px-3.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-black/[0.08] dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200 whitespace-nowrap"
                      >
                        <span>App Settings</span>
                      </button>
                    </div>
                  </div>
                )}

                <PhotosView
                  media={media}
                  folders={folders}
                  filter={filter}
                  darkMode={darkMode}
                  onToggleDarkMode={() => setDarkMode((d) => !d)}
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
              </>
            )}

            {activeTab === "folders" && (
              <FoldersView
                folders={folders}
                media={media}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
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
                  setOpenedFolderFromFoldersTab(true);
                  setFilter((prev) => ({ ...prev, folderId }));
                  switchTab("photos");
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
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
                focusedProfileId={focusedFaceProfileId}
                onClearFocusedProfile={() => setFocusedFaceProfileId(null)}
                onUpdateMediaFaces={handleUpdateMediaFaces}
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
                onOpenCutoutFromPhoto={(
                  item,
                  targetProfileId,
                  targetAngle,
                  targetFaceId
                ) => {
                  setCutoutContext({
                    item,
                    profileId: targetProfileId,
                    angle: targetAngle,
                    faceId: targetFaceId,
                  });
                }}
              />
            )}

            {activeTab === "vault" && (
              <VaultView
                vaultedItems={media.filter((m) => m.isVaulted)}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((d) => !d)}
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

            {!isAndroidApp && activeTab === "github" && (
              <GitHubSyncView
                auth={githubAuth}
                onChangeAuth={setGithubAuth}
                onNotify={showToast}
              />
            )}

            {!isAndroidApp && activeTab === "brand" && (
              <BrandIconStudioView
                onConfirmSelection={(name, icon) => {
                  showToast("info", `Selected ${name.roman} (${name.devanagari}) with ${icon.title}`);
                }}
                onOpenGallery={() => switchTab("photos")}
              />
            )}
          </motion.div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="hidden md:block border-t border-black/10 py-5 dark:border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            {isAndroidApp
              ? "SmritiNilay · Device Gallery & Face Studio"
              : "SmritiNilay · Offline IndexedDB Storage · 65% Hardness Face Cutout Studio"}
          </span>
          <div className="flex items-center gap-4">
            <PWAInstallButton compact />
            {!isAndroidApp && (
              <button
                type="button"
                onClick={() => switchTab("brand")}
                className="hover:text-zinc-900 dark:hover:text-white"
              >
                Name & Dynamic Icons
              </button>
            )}
            {!isAndroidApp && (
              <button
                type="button"
                onClick={() => setShowAndroidModal(true)}
                className="hover:text-zinc-900 dark:hover:text-white"
              >
                Android 7+ Kotlin Architecture
              </button>
            )}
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

      {/* Mobile Ergonomic Thumb-Zone Bottom Tab Bar */}
      <nav
        className={`fixed bottom-0 left-0 right-0 z-30 grid h-16 ${
          isAndroidApp ? "grid-cols-4" : "grid-cols-5"
        } border-t border-black/10 bg-[#F7F7F5]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-white/10 dark:bg-[#08090C]/95 md:hidden`}
        aria-label="Primary Mobile Navigation"
      >
        {navItems.map((nav) => {
          const Icon = nav.icon;
          const active = activeTab === nav.id;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => switchTab(nav.id)}
              className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? "text-[#2563EB] dark:text-[#60A5FA]"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                  active ? "bg-[#2563EB]/15" : ""
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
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
          initialFaceId={cutoutContext.faceId}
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
