import React, { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  ChevronRight,
  Download,
  Edit3,
  LayoutGrid,
  List,
  Loader2,
  Moon,
  MoreVertical,
  Plus,
  ScanFace,
  Search,
  Sun,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  FACE_ANGLE_SLOTS,
  FaceAngleCategory,
  FaceAngleRecord,
  FaceProfile,
  MediaItem,
  ViewLayoutMode,
} from "../types/gallery";
import { exportAllProfilesZip, exportProfileAnglesZip } from "../lib/zipExporter";
import { analyzeMediaFacesWithAi } from "../lib/faceAnalysisClient";
import { isAndroidNativeApp, saveDataUrlViaAndroidBridge } from "../lib/androidBridge";
import { MobileBottomSheet, MobileMenuPageView } from "./MobileBottomSheet";
import { pushBackHandler } from "../lib/backRegistry";

interface FacesViewProps {
  profiles: FaceProfile[];
  angles: FaceAngleRecord[];
  media: MediaItem[];
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  focusedProfileId?: string | null;
  onClearFocusedProfile?: () => void;
  onUpdateMediaFaces: (
    mediaId: string,
    faces: NonNullable<MediaItem["detectedFaces"]>,
    tags?: string[]
  ) => Promise<void>;
  onCreateProfile: (name: string, notes: string) => Promise<void>;
  onRenameProfile: (id: string, name: string) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onDeleteAngle: (angleId: string) => Promise<void>;
  onOpenCutoutFromPhoto: (
    item: MediaItem,
    targetProfileId?: string,
    targetAngle?: FaceAngleCategory,
    targetFaceId?: string
  ) => void;
}

interface MaskPickerState {
  mode: "general" | "profile_slot";
  profileId?: string;
  profileName?: string;
  angleSlot?: FaceAngleCategory;
}

export const FacesView: React.FC<FacesViewProps> = ({
  profiles,
  angles,
  media,
  darkMode,
  onToggleDarkMode,
  focusedProfileId,
  onClearFocusedProfile,
  onUpdateMediaFaces,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  onDeleteAngle,
  onOpenCutoutFromPhoto,
}) => {
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    focusedProfileId ?? null
  );
  const [viewMode, setViewMode] = useState<ViewLayoutMode>("grid");
  const [showNewModal, setShowNewModal] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [mobileMenuPage, setMobileMenuPage] = useState<"root" | "view">("root");
  const [showDetailMobileMenu, setShowDetailMobileMenu] = useState(false);
  const [newName, setNewName] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [exportingZip, setExportingZip] = useState(false);

  // Photo & Selected-Face Picker state
  const [maskPicker, setMaskPicker] = useState<MaskPickerState | null>(null);
  const [photoQuery, setPhotoQuery] = useState("");
  const [pickedPhotoId, setPickedPhotoId] = useState<string | null>(null);
  const [selectedFaceId, setSelectedFaceId] = useState<string | null>(null);
  const [detectingPhotoFaces, setDetectingPhotoFaces] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  useEffect(() => {
    if (focusedProfileId) {
      setSelectedProfileId(focusedProfileId);
    }
  }, [focusedProfileId]);

  useEffect(() => {
    if (!selectedProfileId) return;
    return pushBackHandler(() => {
      setSelectedProfileId(null);
      onClearFocusedProfile?.();
      return true;
    });
  }, [selectedProfileId, onClearFocusedProfile]);

  useEffect(() => {
    if (!editingName) return;
    return pushBackHandler(() => {
      setEditingName(false);
      return true;
    });
  }, [editingName]);

  useEffect(() => {
    if (!showNewModal) return;
    return pushBackHandler(() => {
      setShowNewModal(false);
      return true;
    });
  }, [showNewModal]);

  useEffect(() => {
    if (!maskPicker) return;
    return pushBackHandler(() => {
      setMaskPicker(null);
      setPickedPhotoId(null);
      setSelectedFaceId(null);
      setPickerError(null);
      return true;
    });
  }, [maskPicker]);

  useEffect(() => {
    if (!showMobileMenu || mobileMenuPage === "root") return;
    return pushBackHandler(() => {
      setMobileMenuPage("root");
      return true;
    });
  }, [showMobileMenu, mobileMenuPage]);

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId]
  );

  const selectedAngles = useMemo(
    () =>
      selectedProfile
        ? angles.filter((a) => a.profileId === selectedProfile.id)
        : [],
    [angles, selectedProfile]
  );

  const availablePhotos = useMemo(
    () =>
      media.filter(
        (m) => m.type === "photo" && m.isPreviewable !== false && !m.isVaulted
      ),
    [media]
  );

  const filteredPickerPhotos = useMemo(() => {
    const q = photoQuery.trim().toLowerCase();
    if (!q) return availablePhotos;
    return availablePhotos.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [availablePhotos, photoQuery]);

  const pickedPhoto = useMemo(
    () => availablePhotos.find((m) => m.id === pickedPhotoId) ?? null,
    [availablePhotos, pickedPhotoId]
  );

  const openMaskPicker = (next: MaskPickerState) => {
    setMaskPicker(next);
    setPhotoQuery("");
    setPickedPhotoId(null);
    setSelectedFaceId(null);
    setPickerError(null);
  };

  const closeMaskPicker = () => {
    setMaskPicker(null);
    setPickedPhotoId(null);
    setSelectedFaceId(null);
    setPickerError(null);
  };

  const handleChoosePhotoInPicker = (photo: MediaItem) => {
    setPickedPhotoId(photo.id);
    setSelectedFaceId(photo.detectedFaces?.[0]?.id ?? null);
    setPickerError(null);
  };

  const handleDetectFacesOnSelectedPhoto = async () => {
    if (!pickedPhoto) return;
    setDetectingPhotoFaces(true);
    setPickerError(null);
    try {
      const res = await analyzeMediaFacesWithAi(pickedPhoto.src, profiles);
      if (res.faces.length === 0) {
        setPickerError(
          "No faces were detected automatically in this photo. You can open Studio to trace the face manually."
        );
        return;
      }
      await onUpdateMediaFaces(pickedPhoto.id, res.faces, res.sceneTags);
      setSelectedFaceId(res.faces[0].id);
    } catch (err: unknown) {
      setPickerError(
        err instanceof Error
          ? err.message
          : "Could not detect faces in this photo. You can still trace manually in Studio."
      );
    } finally {
      setDetectingPhotoFaces(false);
    }
  };

  const handleLaunchCutoutForSelectedFace = (faceId?: string | null) => {
    if (!pickedPhoto || !maskPicker) return;
    const targetProfileId = maskPicker.profileId;
    const targetAngle = maskPicker.angleSlot;
    closeMaskPicker();
    onOpenCutoutFromPhoto(
      pickedPhoto,
      targetProfileId,
      targetAngle,
      faceId ?? undefined
    );
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateProfile(newName.trim(), newNotes.trim());
    setNewName("");
    setNewNotes("");
    setShowNewModal(false);
  };

  const handleExportSingleProfile = async (profile: FaceProfile) => {
    setExportingZip(true);
    try {
      const profileAngles = angles.filter((a) => a.profileId === profile.id);
      await exportProfileAnglesZip(profile, profileAngles, true);
    } finally {
      setExportingZip(false);
    }
  };

  const handleExportAll = async () => {
    setExportingZip(true);
    try {
      await exportAllProfilesZip(profiles, angles);
    } finally {
      setExportingZip(false);
    }
  };

  // Detail View for a Specific Person Profile
  if (selectedProfile) {
    const collectedCategories = new Set(selectedAngles.map((a) => a.angleCategory));

    return (
      <div className="space-y-6">
        {/* Profile Detail Header */}
        <div className="flex flex-col gap-4 border-b border-black/10 pb-5 dark:border-white/10 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedProfileId(null);
                setEditingName(false);
                onClearFocusedProfile?.();
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-white text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-200 dark:hover:bg-white/10"
              aria-label="Back to all profiles"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="alpha-checkerboard h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-black/10 p-1 dark:border-white/15">
              <img
                src={selectedProfile.coverCutoutUrl}
                alt={selectedProfile.name}
                className="h-full w-full object-contain"
              />
            </div>

            <div className="min-w-0">
              {editingName ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (renameDraft.trim()) {
                      await onRenameProfile(selectedProfile.id, renameDraft.trim());
                    }
                    setEditingName(false);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    autoFocus
                    className="h-9 rounded-lg border border-[#2563EB] bg-white px-2.5 text-sm font-semibold text-zinc-900 dark:bg-[#181B22] dark:text-white"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-lg bg-[#2563EB] px-3 text-xs font-medium text-white"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                    {selectedProfile.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(selectedProfile.name);
                      setEditingName(true);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                    title="Rename profile"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-mono-tabular">
                  {collectedCategories.size} of {FACE_ANGLE_SLOTS.length} angles collected
                </span>
                {" · "}
                <span className="font-mono-tabular">{selectedAngles.length} cutouts</span>
                {" · "}
                <span>{selectedProfile.descriptorSummary}</span>
              </p>
            </div>
          </div>

          {/* Mobile Profile Detail Actions */}
          <div className="flex items-center justify-end gap-1.5 md:hidden">
            <button
              type="button"
              onClick={() =>
                openMaskPicker({
                  mode: "profile_slot",
                  profileId: selectedProfile.id,
                  profileName: selectedProfile.name,
                  angleSlot: "Front",
                })
              }
              className="flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add Angle</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDetailMobileMenu(true)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-zinc-800 transition-colors active:scale-95 dark:border-white/10 dark:bg-[#14161D] dark:text-zinc-100"
              aria-label="Profile options menu"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
          </div>

          {/* Desktop Profile Detail Actions */}
          <div className="hidden flex-wrap items-center gap-2 shrink-0 md:flex">
            <button
              type="button"
              onClick={() =>
                openMaskPicker({
                  mode: "profile_slot",
                  profileId: selectedProfile.id,
                  profileName: selectedProfile.name,
                  angleSlot: "Front",
                })
              }
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-100 dark:hover:bg-white/10 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add Angle Cutout</span>
            </button>

            <button
              type="button"
              disabled={exportingZip || selectedAngles.length === 0}
              onClick={() => handleExportSingleProfile(selectedProfile)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50"
            >
              <Archive className="h-4 w-4" />
              <span>{exportingZip ? "Packaging ZIP..." : "Export ZIP Archive"}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await onDeleteProfile(selectedProfile.id);
                setSelectedProfileId(null);
                onClearFocusedProfile?.();
              }}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-500/25 px-3 text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/10 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* 7-Angle Coverage Matrix */}
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Face Angle Collection Slots
            </h3>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              65% hardness feathered PNG cutouts
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {FACE_ANGLE_SLOTS.map((slot) => {
              const slotRecords = selectedAngles.filter((a) => a.angleCategory === slot);
              const primaryRecord = slotRecords[0];

              return (
                <div
                  key={slot}
                  className="flex flex-col overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#111216]"
                >
                  {primaryRecord ? (
                    <>
                      <div className="alpha-checkerboard relative flex aspect-square items-center justify-center p-3">
                        <img
                          src={primaryRecord.cutoutDataUrl}
                          alt={`${selectedProfile.name} ${slot}`}
                          className="max-h-full max-w-full object-contain drop-shadow-md"
                        />
                        <button
                          type="button"
                          onClick={() => onDeleteAngle(primaryRecord.id)}
                          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-rose-600 hover:text-white"
                          title="Remove angle cutout"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between border-t border-black/10 px-3 py-2.5 dark:border-white/10">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                            {slot}
                          </div>
                          <div className="font-mono-tabular truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {primaryRecord.hardnessPercent}% hard · {primaryRecord.yawDeg}°
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const fileName = `${selectedProfile.name.toLowerCase().replace(/\s+/g, "_")}_${slot.toLowerCase().replace(/\s+/g, "_")}.png`;
                            if (isAndroidNativeApp()) {
                              saveDataUrlViaAndroidBridge(
                                primaryRecord.cutoutDataUrl,
                                fileName,
                                "image/png"
                              );
                              return;
                            }
                            const a = document.createElement("a");
                            a.href = primaryRecord.cutoutDataUrl;
                            a.download = fileName;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                          }}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                          title="Download PNG cutout"
                          aria-label="Download PNG cutout"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openMaskPicker({
                          mode: "profile_slot",
                          profileId: selectedProfile.id,
                          profileName: selectedProfile.name,
                          angleSlot: slot,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-2 p-4 text-center transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-zinc-400/50 text-zinc-400">
                        <Plus className="h-4 w-4" />
                      </div>
                      <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                        {slot}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Capture angle
                      </div>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Additional Saved Angle Variations */}
        {selectedAngles.length > 0 && (
          <section className="pt-2">
            <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-white">
              All Stored Cutouts ({selectedAngles.length})
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {selectedAngles.map((rec) => (
                <div
                  key={rec.id}
                  className="overflow-hidden rounded-xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#111216]"
                >
                  <div className="alpha-checkerboard flex aspect-square items-center justify-center p-2.5">
                    <img
                      src={rec.cutoutDataUrl}
                      alt={rec.angleCategory}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 text-[11px]">
                    <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {rec.angleCategory}
                    </span>
                    <span className="font-mono-tabular text-zinc-500 dark:text-zinc-400">
                      {rec.hardnessPercent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {renderDetailMobileMenuSheet()}
        {maskPicker && renderMaskPickerModal()}
      </div>
    );
  }

  function renderDetailMobileMenuSheet() {
    if (!selectedProfile) return null;
    return (
      <MobileBottomSheet
        open={showDetailMobileMenu}
        onClose={() => setShowDetailMobileMenu(false)}
        ariaLabel="Profile actions"
      >
        <div className="space-y-3">
          <div className="divide-y divide-black/5 overflow-hidden rounded-2xl bg-white dark:divide-white/10 dark:bg-[#1B1D24]">
            <button
              type="button"
              disabled={exportingZip || selectedAngles.length === 0}
              onClick={() => {
                setShowDetailMobileMenu(false);
                handleExportSingleProfile(selectedProfile);
              }}
              className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 disabled:opacity-45 dark:active:bg-white/5"
            >
              <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                <Archive className="h-[18px] w-[18px] text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{exportingZip ? "Packaging ZIP..." : "Export ZIP Archive"}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowDetailMobileMenu(false);
                setRenameDraft(selectedProfile.name);
                setEditingName(true);
              }}
              className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
            >
              <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                <Edit3 className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                <span>Rename Profile</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>

            <button
              type="button"
              onClick={async () => {
                setShowDetailMobileMenu(false);
                await onDeleteProfile(selectedProfile.id);
                setSelectedProfileId(null);
                onClearFocusedProfile?.();
              }}
              className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
            >
              <span className="flex items-center gap-3.5 text-sm font-medium text-rose-500">
                <Trash2 className="h-[18px] w-[18px]" />
                <span>Delete Profile</span>
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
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
      </MobileBottomSheet>
    );
  }

  function renderMaskPickerModal() {
    if (!maskPicker) return null;
    const pickedFaces = pickedPhoto?.detectedFaces ?? [];
    const activeFace =
      pickedFaces.find((f) => f.id === selectedFaceId) ?? pickedFaces[0] ?? null;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Make Face Mask for Selected Face"
      >
        <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-black/10 bg-white text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#111216] dark:text-white">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-black/10 px-5 py-4 dark:border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              {pickedPhoto && (
                <button
                  type="button"
                  onClick={() => {
                    setPickedPhotoId(null);
                    setSelectedFaceId(null);
                    setPickerError(null);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black/10 text-zinc-700 transition-colors hover:bg-black/5 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/10"
                  aria-label="Back to gallery photos"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold">
                  {pickedPhoto
                    ? `Select Face in "${pickedPhoto.title}"`
                    : maskPicker.mode === "profile_slot"
                      ? `Select Photo for ${maskPicker.profileName} · ${maskPicker.angleSlot}`
                      : "Make Face Mask · Choose Photo & Face"}
                </h3>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {pickedPhoto
                    ? "Click a detected face or trace manually to create a 65% hardness face mask"
                    : "Choose a photo from your gallery to select the face you want to mask"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeMaskPicker}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          {!pickedPhoto ? (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="border-b border-black/10 px-5 py-3 dark:border-white/10">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={photoQuery}
                    onChange={(e) => setPhotoQuery(e.target.value)}
                    placeholder="Search photos by name or tag..."
                    className="h-10 w-full rounded-xl border border-black/10 bg-zinc-50 pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-500 focus:border-[#2563EB] focus:outline-none dark:border-white/10 dark:bg-[#181B22] dark:text-white"
                  />
                </div>
              </div>

              {filteredPickerPhotos.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <ScanFace className="h-8 w-8 text-zinc-400" />
                  <p className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    No matching photos found
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {isAndroidNativeApp()
                      ? "No photos matched your search."
                      : "Import a portrait photo into your gallery or clear the search query."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 overflow-y-auto p-5 sm:grid-cols-3 md:grid-cols-4">
                  {filteredPickerPhotos.map((m) => {
                    const faceCount = m.detectedFaces?.length ?? 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleChoosePhotoInPicker(m)}
                        className="group overflow-hidden rounded-xl border border-black/10 bg-zinc-50 text-left transition-all hover:border-[#2563EB] dark:border-white/10 dark:bg-black"
                      >
                        <div className="aspect-[3/4] overflow-hidden">
                          <img
                            src={m.src}
                            alt={m.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        </div>
                        <div className="px-2.5 py-2">
                          <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                            {m.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {faceCount > 0
                              ? `${faceCount} ${faceCount === 1 ? "face" : "faces"} tagged`
                              : "Tap to select face"}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
              {/* Interactive Photo with Selectable Face Regions */}
              <div className="flex flex-1 items-center justify-center overflow-auto bg-zinc-100 p-5 dark:bg-[#08090C]">
                <div className="relative inline-block overflow-hidden rounded-xl border border-black/15 bg-black dark:border-white/15">
                  <img
                    src={pickedPhoto.src}
                    alt={pickedPhoto.title}
                    referrerPolicy="no-referrer"
                    className="block max-h-[50vh] w-auto max-w-full select-none object-contain"
                  />

                  {pickedFaces.map((face, idx) => {
                    const isSelected = activeFace?.id === face.id;
                    const leftPct = Math.max(0, Math.min(95, face.boundingBox.x / 10));
                    const topPct = Math.max(0, Math.min(95, face.boundingBox.y / 10));
                    const widthPct = Math.max(
                      4,
                      Math.min(100 - leftPct, face.boundingBox.width / 10)
                    );
                    const heightPct = Math.max(
                      4,
                      Math.min(100 - topPct, face.boundingBox.height / 10)
                    );
                    const matchedProfile = face.profileId
                      ? profiles.find((p) => p.id === face.profileId)
                      : undefined;

                    return (
                      <button
                        key={face.id}
                        type="button"
                        onClick={() => setSelectedFaceId(face.id)}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${widthPct}%`,
                          height: `${heightPct}%`,
                        }}
                        className={`absolute rounded-lg border-2 transition-all focus:outline-none ${
                          isSelected
                            ? "border-[#2563EB] bg-[#2563EB]/20 shadow-[0_0_0_2px_rgba(255,255,255,0.6)]"
                            : "border-white/75 bg-black/15 hover:border-[#60A5FA]"
                        }`}
                        aria-label={`Select Face ${idx + 1}`}
                      >
                        <span
                          className={`absolute -top-6 left-0 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                            isSelected
                              ? "bg-[#2563EB] text-white"
                              : "bg-black/80 text-zinc-100"
                          }`}
                        >
                          {matchedProfile?.name || face.suggestedName || `Face ${idx + 1}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Face Selection Sidebar */}
              <div className="flex w-full shrink-0 flex-col justify-between border-t border-black/10 p-5 md:w-80 md:border-l md:border-t-0 dark:border-white/10">
                <div className="space-y-4 overflow-y-auto">
                  {pickerError && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      {pickerError}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Faces in This Photo ({pickedFaces.length})
                    </span>
                    <button
                      type="button"
                      disabled={detectingPhotoFaces}
                      onClick={handleDetectFacesOnSelectedPhoto}
                      className="flex h-9 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-black/5 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/10 whitespace-nowrap disabled:opacity-50"
                    >
                      {detectingPhotoFaces ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ScanFace className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                      <span>
                        {detectingPhotoFaces
                          ? "Detecting..."
                          : pickedFaces.length > 0
                            ? "Re-detect"
                            : "Find Faces"}
                      </span>
                    </button>
                  </div>

                  {pickedFaces.length > 0 ? (
                    <div className="space-y-2">
                      {pickedFaces.map((face, idx) => {
                        const isSelected = activeFace?.id === face.id;
                        const matchedProfile = face.profileId
                          ? profiles.find((p) => p.id === face.profileId)
                          : undefined;

                        return (
                          <button
                            key={face.id}
                            type="button"
                            onClick={() => setSelectedFaceId(face.id)}
                            className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                              isSelected
                                ? "border-[#2563EB] bg-[#2563EB]/10 dark:bg-[#2563EB]/15"
                                : "border-black/10 bg-zinc-50 hover:border-[#2563EB]/50 dark:border-white/10 dark:bg-white/[0.03]"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                                Face {idx + 1} ·{" "}
                                {matchedProfile?.name ||
                                  face.suggestedName ||
                                  face.angleCategory}
                              </div>
                              <div className="mt-0.5 font-mono-tabular text-[11px] text-zinc-500 dark:text-zinc-400">
                                {face.angleCategory} · Yaw {face.yawDeg}°
                              </div>
                              <div className="mt-1 line-clamp-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                                {face.descriptorSummary}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-black/15 p-4 text-center dark:border-white/15">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        No face boxes mapped on this photo yet.
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Tap Find Faces to locate faces in this photo, or trace a face manually in the cutout studio.
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-5 space-y-2 border-t border-black/10 pt-4 dark:border-white/10">
                  {activeFace && (
                    <button
                      type="button"
                      onClick={() => handleLaunchCutoutForSelectedFace(activeFace.id)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
                    >
                      <ScanFace className="h-4 w-4" />
                      <span>Make Face Mask for Selected Face</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleLaunchCutoutForSelectedFace(null)}
                    className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeFace
                        ? "border border-black/10 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/10"
                        : "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    }`}
                  >
                    <Edit3 className="h-4 w-4" />
                    <span>
                      {activeFace
                        ? "Trace Custom Face Manually"
                        : "Open Cutout Studio (Trace Manually)"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Main Profiles Directory
  return (
    <div className="space-y-5">
      {/* Workspace Toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-black/10 pb-3 dark:border-white/10 md:pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
            <span className="md:hidden">Faces</span>
            <span className="hidden md:inline">Face Angle Profiles</span>
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-zinc-600 dark:text-zinc-400 md:text-sm">
            <span className="md:hidden">
              {profiles.length} profiles · {angles.length} masks
            </span>
            <span className="hidden md:inline">
              Organize multi-angle face cutouts with 65% edge hardness and export portable ZIP backups.
            </span>
          </p>
        </div>

        {/* Mobile Actions */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          <button
            type="button"
            disabled={availablePhotos.length === 0}
            onClick={() => openMaskPicker({ mode: "general" })}
            className="flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50"
          >
            <ScanFace className="h-4 w-4" />
            <span>Mask</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuPage("root");
              setShowMobileMenu(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-zinc-800 transition-colors active:scale-95 dark:border-white/10 dark:bg-[#14161D] dark:text-zinc-100"
            aria-label="Face options menu"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden flex-wrap items-center gap-2 shrink-0 md:flex">
          {/* Grid / List View Switcher */}
          <div
            className="flex h-11 items-center rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#111216]"
            role="group"
            aria-label="Face profiles layout mode"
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
              aria-label="Face profiles grid view"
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
              aria-label="Face profiles list view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={availablePhotos.length === 0}
            onClick={() => openMaskPicker({ mode: "general" })}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50"
          >
            <ScanFace className="h-4 w-4" />
            <span>Make Face Mask</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-100 dark:hover:bg-white/10 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            <span>New Profile</span>
          </button>

          <button
            type="button"
            disabled={exportingZip || profiles.length === 0}
            onClick={handleExportAll}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111216] dark:text-zinc-100 dark:hover:bg-white/10 whitespace-nowrap disabled:opacity-50"
          >
            <Archive className="h-4 w-4" />
            <span>{exportingZip ? "Exporting..." : "Backup All (.zip)"}</span>
          </button>
        </div>
      </div>

      {/* Empty State vs List View vs Grid View */}
      {profiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 px-6 py-16 text-center dark:border-white/15">
          <ScanFace className="h-9 w-9 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No face profiles collected yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            Select a photo and pick any face to create a 65% hardness feathered face mask.
          </p>
          {availablePhotos.length > 0 && (
            <button
              type="button"
              onClick={() => openMaskPicker({ mode: "general" })}
              className="mt-4 flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <ScanFace className="h-4 w-4" />
              <span>Make Face Mask</span>
            </button>
          )}
        </div>
      ) : viewMode === "list" ? (
        <div className="divide-y divide-black/10 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111216]">
          {profiles.map((profile) => {
            const profileAngles = angles.filter((a) => a.profileId === profile.id);
            const uniqueAngles = Array.from(
              new Set(profileAngles.map((a) => a.angleCategory))
            );

            return (
              <div
                key={profile.id}
                className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03] sm:px-4"
              >
                <button
                  type="button"
                  onClick={() => setSelectedProfileId(profile.id)}
                  className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus:outline-none"
                >
                  <div className="alpha-checkerboard h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-black/10 p-1 dark:border-white/15">
                    {profile.coverCutoutUrl ? (
                      <img
                        src={profile.coverCutoutUrl}
                        alt={profile.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-400">
                        <ScanFace className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {profile.name}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                      {uniqueAngles.length} of {FACE_ANGLE_SLOTS.length} angles ·{" "}
                      {profileAngles.length} cutouts
                    </div>
                    <div className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
                      {uniqueAngles.length > 0
                        ? uniqueAngles.join(" · ")
                        : profile.descriptorSummary}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={profileAngles.length === 0 || exportingZip}
                    onClick={() => handleExportSingleProfile(profile)}
                    className="flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white disabled:opacity-40"
                    title="Export profile ZIP"
                  >
                    <Download className="h-4 w-4" />
                    <span className="hidden sm:inline">.zip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProfileId(profile.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                    aria-label={`Open ${profile.name}`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {profiles.map((profile) => {
            const profileAngles = angles.filter((a) => a.profileId === profile.id);
            const uniqueAngles = Array.from(
              new Set(profileAngles.map((a) => a.angleCategory))
            );

            return (
              <div
                key={profile.id}
                className="group flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 transition-colors hover:border-[#2563EB]/50 dark:border-white/10 dark:bg-[#111216]"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedProfileId(profile.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setSelectedProfileId(profile.id);
                  }}
                  className="flex cursor-pointer items-start gap-4 text-left focus:outline-none"
                >
                  <div className="alpha-checkerboard h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-black/10 p-1 dark:border-white/15">
                    {profile.coverCutoutUrl ? (
                      <img
                        src={profile.coverCutoutUrl}
                        alt={profile.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-400">
                        <ScanFace className="h-7 w-7" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-semibold text-zinc-900 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-[#60A5FA]">
                      {profile.name}
                    </h3>
                    <p className="mt-1 font-mono-tabular text-xs text-zinc-500 dark:text-zinc-400">
                      {uniqueAngles.length} of {FACE_ANGLE_SLOTS.length} angles ·{" "}
                      {profileAngles.length} cutouts
                    </p>
                    <p className="mt-2 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                      {uniqueAngles.length > 0
                        ? uniqueAngles.join(" · ")
                        : profile.descriptorSummary}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-black/10 pt-3 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setSelectedProfileId(profile.id)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                  >
                    Open Angle Collection
                  </button>
                  <button
                    type="button"
                    disabled={profileAngles.length === 0 || exportingZip}
                    onClick={() => handleExportSingleProfile(profile)}
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export .zip</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create New Profile Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#121318]"
          >
            <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
              Create Face Angle Profile
            </h3>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Collect front, three-quarter, and profile cutouts under one person archive.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Person Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Elena Rostova"
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-3 text-sm text-zinc-900 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#1B1E27] dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Descriptor Notes (Optional)
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="e.g. Studio portraits and travel angles"
                  className="h-11 w-full rounded-xl border border-black/15 bg-white px-3 text-sm text-zinc-900 focus:border-[#2563EB] focus:outline-none dark:border-white/15 dark:bg-[#1B1E27] dark:text-white"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="h-10 rounded-xl px-4 text-xs font-medium text-zinc-600 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-10 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Create Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {maskPicker && renderMaskPickerModal()}

      {/* Native Mobile Overflow List Menu Sheet */}
      <MobileBottomSheet
        open={showMobileMenu}
        onClose={() => {
          setShowMobileMenu(false);
          setMobileMenuPage("root");
        }}
        ariaLabel="Faces menu"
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
                  disabled={availablePhotos.length === 0}
                  onClick={() => {
                    setShowMobileMenu(false);
                    openMaskPicker({ mode: "general" });
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 disabled:opacity-45 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <ScanFace className="h-[18px] w-[18px] text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Make Face Mask</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMenu(false);
                    setShowNewModal(true);
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <UserPlus className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>New Person Profile</span>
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

                <button
                  type="button"
                  disabled={exportingZip || profiles.length === 0}
                  onClick={() => {
                    setShowMobileMenu(false);
                    handleExportAll();
                  }}
                  className="flex min-h-[54px] w-full items-center justify-between px-4 text-left active:bg-black/5 disabled:opacity-45 dark:active:bg-white/5"
                >
                  <span className="flex items-center gap-3.5 text-sm font-medium text-zinc-900 dark:text-white">
                    <Archive className="h-[18px] w-[18px] text-zinc-500 dark:text-zinc-400" />
                    <span>{exportingZip ? "Exporting..." : "Backup All (.zip)"}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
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
                  Profiles Layout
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
