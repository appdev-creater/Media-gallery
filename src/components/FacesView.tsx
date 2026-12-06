import React, { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ChevronRight,
  Download,
  Edit3,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  ScanFace,
  Trash2,
  UserPlus,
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

interface FacesViewProps {
  profiles: FaceProfile[];
  angles: FaceAngleRecord[];
  media: MediaItem[];
  scanningAi: boolean;
  scanProgressLabel: string | null;
  focusedProfileId?: string | null;
  onClearFocusedProfile?: () => void;
  onScanGalleryWithAi: () => Promise<void>;
  onCreateProfile: (name: string, notes: string) => Promise<void>;
  onRenameProfile: (id: string, name: string) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onDeleteAngle: (angleId: string) => Promise<void>;
  onOpenCutoutFromPhoto: (
    item: MediaItem,
    targetProfileId?: string,
    targetAngle?: FaceAngleCategory
  ) => void;
}

export const FacesView: React.FC<FacesViewProps> = ({
  profiles,
  angles,
  media,
  scanningAi,
  scanProgressLabel,
  focusedProfileId,
  onClearFocusedProfile,
  onScanGalleryWithAi,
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
  const [newName, setNewName] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [exportingZip, setExportingZip] = useState(false);
  const [pickPhotoForSlot, setPickPhotoForSlot] = useState<FaceAngleCategory | null>(null);

  useEffect(() => {
    if (focusedProfileId) {
      setSelectedProfileId(focusedProfileId);
    }
  }, [focusedProfileId]);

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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPickPhotoForSlot("Front")}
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
                        <a
                          href={primaryRecord.cutoutDataUrl}
                          download={`${selectedProfile.name.toLowerCase().replace(/\s+/g, "_")}_${slot.toLowerCase().replace(/\s+/g, "_")}.png`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                          title="Download PNG cutout"
                        >
                          <Download className="h-4 w-4" />
                        </a>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPickPhotoForSlot(slot)}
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

        {/* Photo Picker Drawer for Assigning a Missing Angle Slot */}
        {pickPhotoForSlot && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111216] text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold">
                    Select Photo for {selectedProfile.name} · {pickPhotoForSlot}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Choose any photo to create a 65% hardness feathered cutout
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickPhotoForSlot(null)}
                  className="rounded-lg px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3 overflow-y-auto p-5 sm:grid-cols-4">
                {availablePhotos.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const slot = pickPhotoForSlot;
                      setPickPhotoForSlot(null);
                      onOpenCutoutFromPhoto(m, selectedProfile.id, slot);
                    }}
                    className="group overflow-hidden rounded-xl border border-white/10 bg-black text-left transition-all hover:border-[#2563EB]"
                  >
                    <div className="aspect-[3/4] overflow-hidden">
                      <img
                        src={m.src}
                        alt={m.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    </div>
                    <div className="truncate px-2 py-1.5 text-[11px] text-zinc-300">
                      {m.title}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Main Profiles Directory
  return (
    <div className="space-y-5">
      {/* Workspace Toolbar */}
      <div className="flex flex-col gap-4 border-b border-black/10 pb-4 dark:border-white/10 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white md:text-2xl">
            Face Angle Profiles
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 md:text-sm">
            Organize multi-angle face cutouts with 65% edge hardness and export portable ZIP backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
            disabled={scanningAi}
            onClick={onScanGalleryWithAi}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-60"
          >
            {scanningAi ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ScanFace className="h-4 w-4" />
            )}
            <span>
              {scanningAi ? scanProgressLabel || "Scanning Gallery..." : "AI Scan Gallery Faces"}
            </span>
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
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 py-16 text-center dark:border-white/15">
          <ScanFace className="h-9 w-9 text-zinc-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No face profiles collected yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
            Run AI Scan Gallery Faces or open any photo to generate 65% hardness feathered cutouts.
          </p>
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
    </div>
  );
};
