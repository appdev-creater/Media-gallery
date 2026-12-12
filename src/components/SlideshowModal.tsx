import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  File as FileIcon,
  Film,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  Repeat,
  X,
} from "lucide-react";
import { MediaItem, SlideshowAnimation } from "../types/gallery";
import { buildCssFilterString } from "../lib/imageProcessor";
import { formatDuration } from "../lib/mediaFileSupport";
import { pushBackHandler } from "../lib/backRegistry";

interface SlideshowModalProps {
  items: MediaItem[];
  initialIndex?: number;
  onClose: () => void;
}

const ANIMATION_OPTIONS: Array<{ id: SlideshowAnimation; label: string }> = [
  { id: "kenburns", label: "Ken Burns" },
  { id: "crossfade", label: "Crossfade" },
  { id: "slide", label: "Slide" },
  { id: "flip3d", label: "3D Flip" },
  { id: "iriszoom", label: "Iris Zoom" },
];

export const SlideshowModal: React.FC<SlideshowModalProps> = ({
  items,
  initialIndex = 0,
  onClose,
}) => {
  const [index, setIndex] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1))
  );
  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [intervalSec, setIntervalSec] = useState(4);
  const [animation, setAnimation] = useState<SlideshowAnimation>("kenburns");
  const [direction, setDirection] = useState(1);
  const [videoError, setVideoError] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const currentItem = items[index];

  useEffect(() => {
    setVideoError(false);
  }, [currentItem?.id]);

  useEffect(() => {
    return pushBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  useEffect(() => {
    if (!playing || items.length <= 1) return;
    const timer = setInterval(() => {
      setDirection(1);
      setIndex((prev) => {
        if (prev + 1 < items.length) return prev + 1;
        if (loop) return 0;
        setPlaying(false);
        return prev;
      });
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [playing, intervalSec, items.length, loop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
      if (e.key === "ArrowRight") {
        setDirection(1);
        setIndex((prev) => (prev + 1) % items.length);
      }
      if (e.key === "ArrowLeft") {
        setDirection(-1);
        setIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items.length, onClose]);

  if (!currentItem) return null;

  const getMotionProps = () => {
    switch (animation) {
      case "slide":
        return {
          initial: { opacity: 0, x: direction * 90 },
          animate: { opacity: 1, x: 0 },
          exit: { opacity: 0, x: -direction * 90 },
          transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] as const },
        };
      case "flip3d":
        return {
          initial: { opacity: 0, rotateY: direction * 42, scale: 0.92 },
          animate: { opacity: 1, rotateY: 0, scale: 1 },
          exit: { opacity: 0, rotateY: -direction * 42, scale: 0.92 },
          transition: { duration: 0.65, ease: [0.16, 1, 0.3, 1] as const },
        };
      case "iriszoom":
        return {
          initial: { opacity: 0, scale: 0.78 },
          animate: { opacity: 1, scale: 1 },
          exit: { opacity: 0, scale: 1.12 },
          transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as const },
        };
      case "kenburns":
      case "crossfade":
      default:
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.7, ease: "easeOut" as const },
        };
    }
  };

  const motionProps = getMotionProps();

  const goNext = () => {
    if (items.length <= 1) return;
    setDirection(1);
    setIndex((prev) => (prev + 1) % items.length);
  };

  const goPrev = () => {
    if (items.length <= 1) return;
    setDirection(-1);
    setIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  const handleStageTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    if ((e.target as HTMLElement).closest("button, audio, video, select")) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleStageTouchEnd = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0) goNext();
      else goPrev();
      return;
    }
    if (dy > 95 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      onClose();
      return;
    }
    if (Math.hypot(dx, dy) < 12) {
      setShowControls((v) => !v);
    }
  };

  return (
    <div
      data-no-tab-swipe="true"
      className="fixed inset-0 z-50 flex flex-col bg-[#040507] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Slideshow Player"
    >
      {/* Top Overlay Header (auto-hides on tap) */}
      <header
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/50 to-transparent px-3 pb-4 pt-[calc(env(safe-area-inset-top)+0.6rem)] transition-all duration-200 md:static md:border-b md:border-white/10 md:bg-black/60 md:px-6 md:py-3 md:backdrop-blur-md ${
          showControls
            ? "translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-full opacity-0 md:pointer-events-auto md:translate-y-0 md:opacity-100"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/15 md:hidden"
            aria-label="Close slideshow"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="font-serif-editorial truncate text-sm font-medium text-white md:text-lg">
              {currentItem.title}
            </div>
            <div className="font-mono-tabular text-[11px] text-zinc-300 md:text-xs md:text-zinc-400">
              {index + 1} / {items.length} · {ANIMATION_OPTIONS.find((a) => a.id === animation)?.label}
            </div>
          </div>
        </div>

        {/* Mobile Quick Play/Pause */}
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black md:hidden"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{playing ? "Pause" : "Play"}</span>
        </button>

        {/* Desktop Controls */}
        <div className="hidden md:flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-1">
            {ANIMATION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnimation(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  animation === opt.id
                    ? "bg-[#2563EB] text-white"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={intervalSec}
            onChange={(e) => setIntervalSec(Number(e.target.value))}
            className="h-9 rounded-lg border border-white/10 bg-[#12141A] px-2.5 text-xs text-zinc-200 focus:outline-none"
            aria-label="Slide duration"
          >
            <option value={2}>2s / slide</option>
            <option value={4}>4s / slide</option>
            <option value={6}>6s / slide</option>
            <option value={8}>8s / slide</option>
          </select>

          <button
            type="button"
            onClick={() => setLoop((l) => !l)}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
              loop
                ? "border-[#2563EB] bg-[#2563EB]/20 text-[#60A5FA]"
                : "border-white/10 text-zinc-400 hover:text-white"
            }`}
            title="Toggle Loop"
          >
            <Repeat className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? "Pause" : "Play"}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white"
            aria-label="Close slideshow"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Animated Stage */}
      <div
        onTouchStart={handleStageTouchStart}
        onTouchEnd={handleStageTouchEnd}
        className="relative flex flex-1 items-center justify-center overflow-hidden p-4 md:p-10"
        style={{ perspective: "1200px" }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`${currentItem.id}-${index}`}
            {...motionProps}
            className="flex max-h-full max-w-full items-center justify-center"
          >
            {currentItem.type === "video" ? (
              videoError ? (
                <div className="flex flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-10 text-center shadow-2xl">
                  <Film className="h-12 w-12 text-[#60A5FA]" />
                  <p className="mt-4 text-base font-semibold text-white">{currentItem.title}</p>
                  <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                    {(currentItem.fileExtension || "video").toUpperCase()} · Playback requires external player
                  </p>
                </div>
              ) : (
                <video
                  src={currentItem.src}
                  autoPlay
                  loop
                  muted
                  playsInline
                  onError={() => setVideoError(true)}
                  className="max-h-[78vh] max-w-[90vw] rounded-xl shadow-2xl"
                />
              )
            ) : currentItem.type === "audio" ? (
              <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-white/15 bg-gradient-to-b from-[#131826] to-[#0B0C10] p-8 text-center shadow-2xl">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-[#2563EB]/15 text-[#60A5FA]">
                  <Music className="h-10 w-10" />
                </div>
                <p className="mt-4 max-w-full truncate text-base font-semibold text-white">
                  {currentItem.title}
                </p>
                <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                  {(currentItem.fileExtension || "audio").toUpperCase()}
                  {currentItem.durationSec ? ` · ${formatDuration(currentItem.durationSec)}` : ""}
                </p>
                <audio src={currentItem.src} autoPlay={playing} controls className="mt-5 w-full" />
              </div>
            ) : currentItem.type === "file" || currentItem.isPreviewable === false ? (
              <div className="flex flex-col items-center rounded-3xl border border-white/15 bg-[#101218] p-10 text-center shadow-2xl">
                {currentItem.type === "photo" ? (
                  <ImageIcon className="h-12 w-12 text-[#60A5FA]" />
                ) : (
                  <FileIcon className="h-12 w-12 text-[#60A5FA]" />
                )}
                <p className="mt-4 text-base font-semibold text-white">{currentItem.title}</p>
                <p className="mt-1 font-mono-tabular text-xs text-zinc-400">
                  {(currentItem.fileExtension || currentItem.type).toUpperCase()} · Offline Stored
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl shadow-2xl">
                <img
                  src={currentItem.src}
                  alt={currentItem.title}
                  referrerPolicy="no-referrer"
                  style={{ filter: buildCssFilterString(currentItem.edits) }}
                  className={`max-h-[78vh] max-w-[90vw] object-contain ${
                    animation === "kenburns" && playing ? "animate-ken-burns" : ""
                  }`}
                />
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Left / Right Controls (hidden on mobile in favor of swipe) */}
        {items.length > 1 && showControls && (
          <>
            <button
              type="button"
              onClick={goPrev}
              className="hidden md:flex absolute left-4 top-1/2 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/80"
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="hidden md:flex absolute right-4 top-1/2 h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/80"
              aria-label="Next slide"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {/* Mobile Compact Bottom Control Bar (auto-hides on tap) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 space-y-2.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-6 transition-all duration-200 md:hidden ${
          showControls
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-full opacity-0"
        }`}
      >
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {ANIMATION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAnimation(opt.id)}
              className={`min-h-[34px] shrink-0 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                animation === opt.id
                  ? "bg-[#2563EB] text-white"
                  : "bg-white/10 text-zinc-300"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {[2, 4, 6, 8].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setIntervalSec(sec)}
                className={`h-9 rounded-full px-3 font-mono-tabular text-xs font-medium ${
                  intervalSec === sec
                    ? "bg-white text-black"
                    : "bg-white/10 text-zinc-300"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLoop((l) => !l)}
            className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
              loop
                ? "bg-[#2563EB]/25 text-[#60A5FA]"
                : "bg-white/10 text-zinc-400"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>Loop</span>
          </button>
        </div>
      </div>
    </div>
  );
};
