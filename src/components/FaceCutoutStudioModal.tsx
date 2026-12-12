import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Eraser,
  Loader2,
  Paintbrush,
  RotateCcw,
  ScanFace,
  SlidersHorizontal,
  UserPlus,
  X,
} from "lucide-react";
import {
  CutoutMaskMode,
  DetectedFaceMeta,
  FACE_ANGLE_SLOTS,
  FaceAngleCategory,
  FaceAngleRecord,
  FaceProfile,
  MediaItem,
  NormalizedBox,
  Point2D,
} from "../types/gallery";
import {
  CutoutBrushStroke,
  buildFallbackContour,
  buildSmoothSplineSvgPath,
  generateFeatheredFaceCutout,
} from "../lib/faceCutout";
import { analyzeMediaFacesWithAi } from "../lib/faceAnalysisClient";
import { isAndroidNativeApp, saveDataUrlViaAndroidBridge } from "../lib/androidBridge";

interface FaceCutoutStudioModalProps {
  item: MediaItem;
  profiles: FaceProfile[];
  initialAngle?: FaceAngleCategory;
  initialProfileId?: string;
  initialFaceId?: string;
  onClose: () => void;
  onUpdateMediaFaces: (mediaId: string, faces: DetectedFaceMeta[], tags?: string[]) => Promise<void>;
  onSaveAngleToProfile: (params: {
    profileId?: string;
    newProfileName?: string;
    descriptorSummary: string;
    angle: Omit<FaceAngleRecord, "id" | "profileId" | "capturedAt">;
  }) => Promise<void>;
}

export const FaceCutoutStudioModal: React.FC<FaceCutoutStudioModalProps> = ({
  item,
  profiles,
  initialAngle,
  initialProfileId,
  initialFaceId,
  onClose,
  onUpdateMediaFaces,
  onSaveAngleToProfile,
}) => {
  const firstFace =
    (initialFaceId
      ? item.detectedFaces?.find((f) => f.id === initialFaceId)
      : undefined) ?? item.detectedFaces?.[0];

  const [boundingBox, setBoundingBox] = useState<NormalizedBox>(
    firstFace?.boundingBox ?? { x: 300, y: 200, width: 380, height: 420 }
  );
  const [angleCategory, setAngleCategory] = useState<FaceAngleCategory>(
    initialAngle ?? firstFace?.angleCategory ?? "Front"
  );
  const [yawDeg, setYawDeg] = useState<number>(firstFace?.yawDeg ?? 0);
  const [pitchDeg, setPitchDeg] = useState<number>(firstFace?.pitchDeg ?? 0);

  // Strictly Face-Only Mask with 65% hardness & high feathered edge
  const [maskMode, setMaskMode] = useState<CutoutMaskMode>("face_mask");
  const [edgeSnap, setEdgeSnap] = useState<boolean>(true);
  const [hardnessPercent, setHardnessPercent] = useState<number>(65);
  const [featherRadiusPx, setFeatherRadiusPx] = useState<number>(24);
  const [paddingRatio, setPaddingRatio] = useState<number>(0.14);

  const [headContour, setHeadContour] = useState<Point2D[] | undefined>(
    firstFace?.headContour
  );
  const [faceMaskContour, setFaceMaskContour] = useState<Point2D[]>(
    () =>
      firstFace?.faceMaskContour && firstFace.faceMaskContour.length >= 6
        ? firstFace.faceMaskContour
        : buildFallbackContour(
            firstFace?.boundingBox ?? { x: 300, y: 200, width: 380, height: 420 },
            "face_mask",
            firstFace?.yawDeg ?? 0
          )
  );

  // Draggable contour handle state on the Source Face preview
  const sourceContainerRef = useRef<HTMLDivElement>(null);
  const draggingVertexRef = useRef<number | null>(null);

  // Touch-up paint brush on the output cutout
  const [brushMode, setBrushMode] = useState<"none" | "keep" | "erase">("none");
  const [brushSize, setBrushSize] = useState<number>(0.055);
  const [brushStrokes, setBrushStrokes] = useState<CutoutBrushStroke[]>([]);
  const isPaintingRef = useRef(false);
  const cutoutImgRef = useRef<HTMLImageElement>(null);

  const [targetProfileId, setTargetProfileId] = useState<string>(
    initialProfileId ?? firstFace?.profileId ?? profiles[0]?.id ?? "__new__"
  );
  const [newProfileName, setNewProfileName] = useState<string>(
    firstFace?.suggestedName && !firstFace?.profileId ? firstFace.suggestedName : ""
  );
  const [descriptorSummary, setDescriptorSummary] = useState<string>(
    firstFace?.descriptorSummary ?? "Feathered face-only mask"
  );

  const [cutoutPreviewUrl, setCutoutPreviewUrl] = useState<string>("");
  const [originalCropUrl, setOriginalCropUrl] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [detectedList, setDetectedList] = useState<DetectedFaceMeta[]>(
    item.detectedFaces ?? []
  );
  const [selectedFaceId, setSelectedFaceId] = useState<string | null>(
    firstFace?.id ?? null
  );
  const [mobileCanvasPane, setMobileCanvasPane] = useState<"result" | "source">("result");
  const [mobileControlTab, setMobileControlTab] = useState<"edge" | "profile" | "nudge">("edge");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await generateFeatheredFaceCutout(item.src, boundingBox, {
          hardnessPercent,
          featherRadiusPx,
          paddingRatio,
          maskMode,
          edgeSnap,
          headContour,
          faceMaskContour,
          yawDeg,
          brushStrokes,
          outputSize: 512,
        });
        if (!cancelled) {
          setCutoutPreviewUrl(res.cutoutDataUrl);
          setOriginalCropUrl(res.originalCropUrl);
        }
      } catch (err) {
        console.error("Cutout render error:", err);
      }
    }, 35);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    item.src,
    boundingBox,
    hardnessPercent,
    featherRadiusPx,
    paddingRatio,
    maskMode,
    edgeSnap,
    headContour,
    faceMaskContour,
    yawDeg,
    brushStrokes,
  ]);

  const handleAiDetect = async () => {
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const result = await analyzeMediaFacesWithAi(item.src, profiles);
      if (result.faces.length === 0) {
        setErrorMsg("No faces detected automatically. Drag the blue points around the face to trace manually.");
        return;
      }
      setDetectedList(result.faces);
      await onUpdateMediaFaces(item.id, result.faces, result.sceneTags);

      const primary = result.faces[0];
      setSelectedFaceId(primary.id);
      setBoundingBox(primary.boundingBox);
      setHeadContour(primary.headContour);
      setFaceMaskContour(
        primary.faceMaskContour && primary.faceMaskContour.length >= 6
          ? primary.faceMaskContour
          : buildFallbackContour(primary.boundingBox, "face_mask", primary.yawDeg)
      );
      setAngleCategory(initialAngle ?? primary.angleCategory);
      setYawDeg(primary.yawDeg);
      setPitchDeg(primary.pitchDeg);
      setDescriptorSummary(primary.descriptorSummary);
      setBrushStrokes([]);
      if (primary.profileId) {
        setTargetProfileId(primary.profileId);
      } else if (primary.suggestedName) {
        setNewProfileName(primary.suggestedName);
        if (profiles.length === 0) setTargetProfileId("__new__");
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "AI detection failed. Drag the blue points around the face."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectDetectedFace = (face: DetectedFaceMeta) => {
    setSelectedFaceId(face.id);
    setBoundingBox(face.boundingBox);
    setHeadContour(face.headContour);
    setFaceMaskContour(
      face.faceMaskContour && face.faceMaskContour.length >= 6
        ? face.faceMaskContour
        : buildFallbackContour(face.boundingBox, "face_mask", face.yawDeg)
    );
    setAngleCategory(face.angleCategory);
    setYawDeg(face.yawDeg);
    setPitchDeg(face.pitchDeg);
    setDescriptorSummary(face.descriptorSummary);
    setBrushStrokes([]);
    if (face.profileId) setTargetProfileId(face.profileId);
  };

  const updateVertexFromPointer = (clientX: number, clientY: number) => {
    const idx = draggingVertexRef.current;
    if (idx === null || !sourceContainerRef.current) return;
    const rect = sourceContainerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(5, Math.min(995, Math.round(((clientX - rect.left) / rect.width) * 1000)));
    const ny = Math.max(5, Math.min(995, Math.round(((clientY - rect.top) / rect.height) * 1000)));

    if (maskMode === "face_mask") {
      setFaceMaskContour((prev) => prev.map((pt, i) => (i === idx ? { x: nx, y: ny } : pt)));
    } else {
      setHeadContour((prev) =>
        (prev ?? buildFallbackContour(boundingBox, "sticker_head", yawDeg)).map((pt, i) =>
          i === idx ? { x: nx, y: ny } : pt
        )
      );
    }
  };

  const addBrushPoint = (clientX: number, clientY: number) => {
    if (brushMode === "none" || !cutoutImgRef.current) return;
    const rect = cutoutImgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;

    setBrushStrokes((prev) => [
      ...prev,
      { mode: brushMode, x: nx, y: ny, radius: brushSize },
    ]);
  };

  const handleDownloadPng = () => {
    if (!cutoutPreviewUrl) return;
    const filename = `${angleCategory.toLowerCase().replace(/\s+/g, "_")}_facemask_h${hardnessPercent}.png`;
    if (isAndroidNativeApp()) {
      saveDataUrlViaAndroidBridge(cutoutPreviewUrl, filename, "image/png");
      return;
    }
    const a = document.createElement("a");
    a.href = cutoutPreviewUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleSaveToProfile = async () => {
    if (!cutoutPreviewUrl) return;
    if (targetProfileId === "__new__" && !newProfileName.trim()) {
      setErrorMsg("Please enter a person name for the new profile.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveAngleToProfile({
        profileId: targetProfileId === "__new__" ? undefined : targetProfileId,
        newProfileName: targetProfileId === "__new__" ? newProfileName.trim() : undefined,
        descriptorSummary,
        angle: {
          sourceMediaId: item.id,
          angleCategory,
          yawDeg,
          pitchDeg,
          rollDeg: 0,
          hardnessPercent,
          featherRadiusPx,
          maskMode,
          cutoutDataUrl: cutoutPreviewUrl,
          originalCropUrl,
          boundingBox,
        },
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save face angle.");
    } finally {
      setSaving(false);
    }
  };

  const activeContour =
    maskMode === "face_mask"
      ? faceMaskContour
      : headContour ?? buildFallbackContour(boundingBox, "sticker_head", yawDeg);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#08090C] text-[#F3F4F6]"
      role="dialog"
      aria-modal="true"
      aria-label="Face Mask Cutout Studio"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 border-b border-white/10 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top)+0.6rem)] sm:px-4 sm:py-3 md:px-6">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close studio"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white md:text-base">
              Face Cutout
            </h2>
            <p className="hidden sm:block font-mono-tabular truncate text-xs text-zinc-400">
              Face Only · {hardnessPercent}% Hardness · {featherRadiusPx}px Feather
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleAiDetect}
            disabled={analyzing}
            className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap disabled:opacity-50 sm:rounded-lg"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ScanFace className="h-3.5 w-3.5 text-[#60A5FA]" />
            )}
            <span className="hidden sm:inline">{analyzing ? "Tracing..." : "AI Trace Face"}</span>
            <span className="sm:hidden">{analyzing ? "..." : "Trace"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!cutoutPreviewUrl}
            className="flex h-10 w-10 sm:w-auto items-center justify-center gap-1.5 rounded-full border border-white/15 sm:rounded-lg sm:px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap disabled:opacity-50"
            title="Save PNG Cutout"
            aria-label="Save PNG Cutout"
          >
            <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>

          <button
            type="button"
            onClick={handleSaveToProfile}
            disabled={saving || !cutoutPreviewUrl}
            className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap disabled:opacity-50 sm:rounded-lg"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Save"}</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Preview Canvas Pair */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto bg-[#050608] p-3 md:gap-6 md:p-8 sm:flex-row">
          {/* Mobile View Switcher (Mask Result vs Editable Points) */}
          <div className="flex items-center gap-1 rounded-full bg-white/[0.07] p-1 sm:hidden">
            <button
              type="button"
              onClick={() => setMobileCanvasPane("result")}
              className={`h-8 rounded-full px-3.5 text-xs font-medium transition-colors ${
                mobileCanvasPane === "result"
                  ? "bg-[#2563EB] text-white"
                  : "text-zinc-300"
              }`}
            >
              Cutout Result
            </button>
            <button
              type="button"
              onClick={() => setMobileCanvasPane("source")}
              className={`h-8 rounded-full px-3.5 text-xs font-medium transition-colors ${
                mobileCanvasPane === "source"
                  ? "bg-[#2563EB] text-white"
                  : "text-zinc-300"
              }`}
            >
              Adjust Points
            </button>
          </div>

          {/* Source Image + Interactive Draggable Face Contour Handles */}
          <div
            className={`flex-col items-center gap-2 ${
              mobileCanvasPane === "source" ? "flex" : "hidden sm:flex"
            }`}
          >
            <span className="text-xs font-medium text-zinc-400">
              Drag points to adjust face boundary
            </span>
            <div
              ref={sourceContainerRef}
              onPointerMove={(e) => updateVertexFromPointer(e.clientX, e.clientY)}
              onPointerUp={() => {
                draggingVertexRef.current = null;
              }}
              onPointerCancel={() => {
                draggingVertexRef.current = null;
              }}
              className="relative overflow-hidden rounded-xl border border-white/10 bg-black select-none touch-none"
            >
              <img
                src={item.src}
                alt={item.title}
                referrerPolicy="no-referrer"
                draggable={false}
                className="max-h-[42vh] lg:max-h-[58vh] w-auto object-contain"
              />
              <svg
                viewBox="0 0 1000 1000"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full"
              >
                <path
                  d={buildSmoothSplineSvgPath(activeContour)}
                  fill="rgba(37, 99, 235, 0.14)"
                  stroke="#60A5FA"
                  strokeWidth="4"
                  strokeDasharray="10 7"
                />
                {activeContour.map((pt, idx) => (
                  <g
                    key={idx}
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      draggingVertexRef.current = idx;
                      sourceContainerRef.current?.setPointerCapture(e.pointerId);
                    }}
                  >
                    <circle cx={pt.x} cy={pt.y} r={30} fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={13}
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      strokeWidth="3.5"
                    />
                  </g>
                ))}
              </svg>
            </div>

            {detectedList.length > 1 && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {detectedList.map((f, idx) => {
                  const isSelected = selectedFaceId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleSelectDetectedFace(f)}
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        isSelected
                          ? "border-[#2563EB] bg-[#2563EB] text-white"
                          : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15"
                      }`}
                    >
                      Face {idx + 1} · {f.angleCategory}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* High-Feathered Face Mask Result + Touch-Up Brush */}
          <div
            className={`flex-col items-center gap-2.5 ${
              mobileCanvasPane === "result" ? "flex" : "hidden sm:flex"
            }`}
          >
            <span className="font-mono-tabular text-xs font-medium text-zinc-300">
              {hardnessPercent}% Hardness · {featherRadiusPx}px Feather
            </span>

            <div
              onPointerDown={(e) => {
                if (brushMode === "none") return;
                isPaintingRef.current = true;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                addBrushPoint(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!isPaintingRef.current || brushMode === "none") return;
                addBrushPoint(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                isPaintingRef.current = false;
              }}
              onPointerCancel={() => {
                isPaintingRef.current = false;
              }}
              className={`alpha-checkerboard relative flex h-64 w-64 items-center justify-center overflow-hidden rounded-2xl border border-white/15 p-3 shadow-2xl sm:h-72 sm:w-72 lg:h-80 lg:w-80 ${
                brushMode !== "none" ? "cursor-crosshair touch-none" : ""
              }`}
            >
              {cutoutPreviewUrl ? (
                <img
                  ref={cutoutImgRef}
                  src={cutoutPreviewUrl}
                  alt="Feathered Face Mask"
                  draggable={false}
                  className="max-h-full max-w-full select-none object-contain"
                />
              ) : (
                <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setBrushMode("none")}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  brushMode === "none"
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                Preview
              </button>
              <button
                type="button"
                onClick={() => setBrushMode("keep")}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  brushMode === "keep"
                    ? "border-emerald-500 bg-emerald-600 text-white"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Paintbrush className="h-3 w-3" />
                Keep
              </button>
              <button
                type="button"
                onClick={() => setBrushMode("erase")}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  brushMode === "erase"
                    ? "border-rose-500 bg-rose-600 text-white"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <Eraser className="h-3 w-3" />
                Erase
              </button>
              {brushStrokes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBrushStrokes([])}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear ({brushStrokes.length})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right / Bottom Controls Panel */}
        <aside className="flex w-full shrink-0 flex-col border-t border-white/10 bg-[#111318] pb-[env(safe-area-inset-bottom)] lg:w-96 lg:border-l lg:border-t-0 lg:pb-0">
          {/* Mobile Tab Bar for Cutout Controls */}
          <div className="grid grid-cols-3 gap-1 border-b border-white/10 p-1.5 lg:hidden">
            {(
              [
                { id: "edge", label: "Edge & Mask" },
                { id: "profile", label: "Person & Angle" },
                { id: "nudge", label: "Region Size" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMobileControlTab(t.id)}
                className={`h-9 rounded-lg text-xs font-medium transition-colors ${
                  mobileControlTab === t.id
                    ? "bg-[#2563EB] text-white"
                    : "text-zinc-400"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="max-h-[34vh] overflow-y-auto p-4 lg:max-h-none lg:flex-1 lg:p-5">
            {errorMsg && (
              <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Face Mask Scope & High Feather Controls */}
            <div
              className={`space-y-4 lg:border-b lg:border-white/10 lg:pb-5 ${
                mobileControlTab === "edge" ? "block" : "hidden lg:block"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#60A5FA]" />
                  <span>Face Mask & Feathering</span>
                </div>
              <button
                type="button"
                onClick={() => {
                  setMaskMode("face_mask");
                  setHardnessPercent(65);
                  setFeatherRadiusPx(24);
                  setPaddingRatio(0.14);
                  setEdgeSnap(true);
                  setBrushStrokes([]);
                }}
                className="text-xs text-[#60A5FA] hover:underline"
              >
                Reset 65% Preset
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMaskMode("face_mask")}
                className={`min-h-[40px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  maskMode === "face_mask"
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/10"
                }`}
              >
                Face Only Mask
              </button>
              <button
                type="button"
                onClick={() => setMaskMode("sticker_head")}
                className={`min-h-[40px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  maskMode === "sticker_head"
                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/10"
                }`}
              >
                Include Hair
              </button>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-300">Edge Hardness</span>
                <span className="font-mono-tabular text-zinc-100">{hardnessPercent}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={95}
                value={hardnessPercent}
                onChange={(e) => setHardnessPercent(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-zinc-300">Feather Edge Radius</span>
                <span className="font-mono-tabular text-zinc-100">{featherRadiusPx} px</span>
              </div>
              <input
                type="range"
                min={6}
                max={54}
                value={featherRadiusPx}
                onChange={(e) => setFeatherRadiusPx(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[#2563EB]"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs">
              <span className="text-zinc-200">Active Jawline Edge-Snap</span>
              <input
                type="checkbox"
                checked={edgeSnap}
                onChange={(e) => setEdgeSnap(e.target.checked)}
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>

            {brushMode !== "none" && (
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-zinc-300">Touch-Up Brush Size</span>
                  <span className="font-mono-tabular text-zinc-100">
                    {Math.round(brushSize * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={14}
                  value={Math.round(brushSize * 100)}
                  onChange={(e) => setBrushSize(Number(e.target.value) / 100)}
                  className="h-2 w-full cursor-pointer accent-[#2563EB]"
                />
              </div>
            )}
          </div>

          {/* Profile & Angle Assignment */}
          <div
            className={`space-y-3 lg:border-b lg:border-white/10 lg:py-5 ${
              mobileControlTab === "profile" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-white">Target Person Profile</label>
              <button
                type="button"
                onClick={() => setTargetProfileId("__new__")}
                className="flex items-center gap-1 text-xs text-[#60A5FA] hover:underline"
              >
                <UserPlus className="h-3.5 w-3.5" />
                New Person
              </button>
            </div>

            <select
              value={targetProfileId}
              onChange={(e) => setTargetProfileId(e.target.value)}
              className="h-11 w-full rounded-lg border border-white/15 bg-[#181B22] px-3 text-sm text-white focus:border-[#2563EB] focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__new__">+ Create New Person Profile</option>
            </select>

            {targetProfileId === "__new__" && (
              <input
                type="text"
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                placeholder="Enter person name (e.g. Elena Rostova)"
                className="h-11 w-full rounded-lg border border-white/15 bg-[#181B22] px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#2563EB] focus:outline-none"
              />
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Face Angle Slot
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {FACE_ANGLE_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setAngleCategory(slot)}
                    className={`flex min-h-[38px] items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors ${
                      angleCategory === slot
                        ? "border-[#2563EB] bg-[#2563EB] text-white"
                        : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Region Shift */}
          <div
            className={`space-y-3 lg:pt-5 ${
              mobileControlTab === "nudge" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-white">
              <span>Quick Contour Nudge</span>
              <span className="font-mono-tabular text-[11px] font-normal text-zinc-400">
                Yaw {yawDeg}° · Pitch {pitchDeg}°
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                const resetContour = buildFallbackContour(boundingBox, "face_mask", yawDeg);
                setFaceMaskContour(resetContour);
                setMaskMode("face_mask");
              }}
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] py-2 text-xs text-zinc-300 hover:bg-white/10"
            >
              Rebuild Contour from Box
            </button>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                <span>Region Size</span>
                <span className="font-mono-tabular">{Math.round(boundingBox.width / 10)}%</span>
              </div>
              <input
                type="range"
                min={120}
                max={750}
                value={boundingBox.width}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  const nextBox = {
                    ...boundingBox,
                    width: val,
                    height: Math.round(val * 1.12),
                  };
                  setBoundingBox(nextBox);
                  setFaceMaskContour(buildFallbackContour(nextBox, "face_mask", yawDeg));
                }}
                className="h-2 w-full cursor-pointer accent-[#2563EB]"
              />
            </div>
          </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
