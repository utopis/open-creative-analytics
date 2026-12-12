import React from "react";
import { platformBadgeStyle } from "../format";
import type { CreativeRow } from "../types";
import { IconPlay } from "./Icons";

interface Props {
  creative: CreativeRow;
  compact?: boolean;
}

export const CreativeThumbnail: React.FC<Props> = ({ creative, compact = false }) => {
  const from = creative.preview?.accent_from || (creative.platform === "meta" ? "#3b82f6" : "#ec4899");
  const to = creative.preview?.accent_to || (creative.platform === "meta" ? "#1e3a8a" : "#701a75");
  const overlay = creative.preview?.hook_overlay || creative.angle;
  const plat = platformBadgeStyle(creative.platform);
  const isVideo = creative.media_type === "video";
  const dur = creative.video_duration_sec ? `${Math.round(creative.video_duration_sec)}s` : "";

  if (creative.thumbnail_url) {
    return (
      <div
        className={`relative overflow-hidden rounded-lg bg-zinc-900 ${
          compact ? "h-28" : "h-44"
        } w-full`}
      >
        <img
          src={creative.thumbnail_url}
          alt={creative.ad_name}
          className="h-full w-full object-cover"
        />
        <span className={`absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-semibold rounded backdrop-blur ${plat.className}`}>
          {plat.label}
        </span>
        {isVideo && dur && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 text-[10px] font-mono bg-black/75 text-white rounded flex items-center gap-1">
            <IconPlay className="w-2.5 h-2.5" /> {dur}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
      }}
      className={`relative overflow-hidden rounded-lg ${
        compact ? "h-28 p-2.5" : "h-44 p-3.5"
      } w-full flex flex-col justify-between text-white select-none`}
    >
      {/* Subtle grid pattern texture */}
      <div
        className="pointer-events-none absolute inset-0 opacity-15"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.6) 1px, transparent 0)",
          backgroundSize: "14px 14px",
        }}
      />

      {/* Top row: Platform & Format */}
      <div className="relative flex items-center justify-between gap-2">
        <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-black/35 backdrop-blur-sm rounded-full border border-white/15">
          {creative.platform === "meta" ? "Meta" : "TikTok"} · {creative.format}
        </span>
        <span className="px-1.5 py-0.5 text-[10px] font-mono bg-black/35 backdrop-blur-sm rounded border border-white/15">
          {isVideo ? (dur ? `▶ ${dur}` : "▶ Video") : creative.media_type.toUpperCase()}
        </span>
      </div>

      {/* Center hook caption */}
      <div className="relative my-auto py-1">
        <p
          className={`font-semibold leading-snug tracking-tight drop-shadow-sm ${
            compact ? "text-xs line-clamp-2" : "text-sm line-clamp-3"
          }`}
        >
          “{overlay}”
        </p>
      </div>

      {/* Bottom row: Creator & Aspect */}
      <div className="relative flex items-center justify-between text-[10px] text-white/85">
        <span className="truncate max-w-[70%] font-medium">{creative.creator}</span>
        <span className="font-mono opacity-80">{creative.preview?.aspect || "9:16"}</span>
      </div>
    </div>
  );
};
