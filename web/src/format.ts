export function fmtCurrency(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(val);
}

export function fmtCompactCurrency(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 10_000) return `$${(val / 1_000).toFixed(1)}k`;
  return fmtCurrency(val, 0);
}

export function fmtNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("en-US").format(Math.round(val));
}

export function fmtCompactNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  return String(Math.round(val));
}

export function fmtPct(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${(val * 100).toFixed(digits)}%`;
}

export function fmtRoas(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${val.toFixed(2)}x`;
}

export function fmtDecay(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  const pct = val * 100;
  // Positive decay means metric dropped (bad -> show minus sign)
  if (pct >= 0) return `-${pct.toFixed(1)}%`;
  return `+${Math.abs(pct).toFixed(1)}%`;
}

export function fatigueBadgeStyle(status: string): { label: string; className: string } {
  switch (status) {
    case "fatigued":
      return {
        label: "Fatigued",
        className:
          "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30",
      };
    case "watch":
      return {
        label: "Watch",
        className:
          "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
      };
    case "healthy":
      return {
        label: "Healthy",
        className:
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30",
      };
    default:
      return {
        label: "New (<14d)",
        className:
          "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30",
      };
  }
}

export function platformBadgeStyle(platform: string): { label: string; className: string } {
  if (platform === "meta") {
    return {
      label: "Meta",
      className:
        "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30",
    };
  }
  return {
    label: "TikTok",
    className:
      "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/30",
  };
}

export function shortCreativeLabel(adName: string): string {
  const parts = adName.split("|");
  if (parts.length >= 4) {
    return `${parts[0]} · ${parts[2]} (${parts[3]})`;
  }
  return adName.length > 42 ? `${adName.slice(0, 39)}...` : adName;
}
