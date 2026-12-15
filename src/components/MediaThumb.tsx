import React from "react";
import { File as FileIcon, Film, Image as ImageIcon, Music } from "lucide-react";
import { MediaItem } from "../types/gallery";
import { buildCssFilterString } from "../lib/imageProcessor";
import { formatDuration } from "../lib/mediaFileSupport";

interface MediaThumbProps {
  item: MediaItem;
  className?: string;
  compact?: boolean;
  hoverZoom?: boolean;
  showDurationBadge?: boolean;
}

export const MediaThumb: React.FC<MediaThumbProps> = ({
  item,
  className = "h-full w-full",
  compact = false,
  hoverZoom = false,
  showDurationBadge = false,
}) => {
  const extLabel = (
    item.fileExtension ||
    item.mimeType.split("/")[1]?.split(";")[0] ||
    item.type
  ).toUpperCase();

  if (item.type === "video") {
    const durationText = formatDuration(item.durationSec);
    return (
      <div className={`relative overflow-hidden bg-zinc-950 ${className}`}>
        {item.thumbnailSrc ? (
          <img
            src={item.thumbnailSrc}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover ${
              hoverZoom ? "transition-transform duration-300 group-hover:scale-105" : ""
            }`}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#121622] to-[#08090D] p-2 text-zinc-300">
            <Film className={compact ? "h-5 w-5 text-[#60A5FA]" : "h-7 w-7 text-[#60A5FA]"} />
            {!compact && (
              <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-zinc-400">
                {extLabel}
              </span>
            )}
          </div>
        )}
        {showDurationBadge && (
          <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            <Film className="h-2.5 w-2.5" />
            <span className="font-mono-tabular">{durationText || extLabel}</span>
          </div>
        )}
      </div>
    );
  }

  if (item.type === "audio") {
    const durationText = formatDuration(item.durationSec);
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#131C31] via-[#0E1320] to-[#080A10] p-2 text-center ${className}`}
      >
        <Music className={compact ? "h-5 w-5 text-[#60A5FA]" : "h-7 w-7 text-[#60A5FA]"} />
        {!compact && (
          <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-zinc-300">
            {extLabel}
          </span>
        )}
        {showDurationBadge && durationText && (
          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 py-0.5 font-mono-tabular text-[10px] font-medium text-white">
            {durationText}
          </span>
        )}
      </div>
    );
  }

  if (item.type === "file" || item.isPreviewable === false) {
    const Icon = item.type === "photo" ? ImageIcon : FileIcon;
    return (
      <div
        className={`relative flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#191B22] to-[#0B0C10] p-2 text-center ${className}`}
      >
        <Icon className={compact ? "h-5 w-5 text-zinc-400" : "h-7 w-7 text-zinc-300"} />
        {!compact && (
          <span className="font-mono-tabular max-w-full truncate text-[10px] font-semibold tracking-wider text-zinc-400">
            {extLabel}
          </span>
        )}
      </div>
    );
  }

  const isAnimBadge =
    item.type === "photo" &&
    (item.fileExtension?.toLowerCase() === "gif" ||
      item.fileExtension?.toLowerCase() === "apng");

  if (showDurationBadge && isAnimBadge) {
    return (
      <div className={`relative overflow-hidden bg-zinc-950 ${className}`}>
        <img
          src={item.thumbnailSrc || item.src}
          alt={item.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ filter: buildCssFilterString(item.edits) }}
          className={`h-full w-full object-cover ${
            hoverZoom ? "transition-transform duration-300 group-hover:scale-105" : ""
          }`}
        />
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white backdrop-blur-sm">
          {extLabel}
        </span>
      </div>
    );
  }

  return (
    <img
      src={item.thumbnailSrc || item.src}
      alt={item.title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      style={{ filter: buildCssFilterString(item.edits) }}
      className={`h-full w-full object-cover ${
        hoverZoom ? "transition-transform duration-300 group-hover:scale-105" : ""
      }`}
    />
  );
};
