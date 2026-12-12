import React, { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import { CreativeThumbnail } from "../components/CreativeThumbnail";
import { IconCheck, IconDownload, IconGrid, IconTable } from "../components/Icons";
import {
  fatigueBadgeStyle,
  fmtCompactCurrency,
  fmtCurrency,
  fmtNumber,
  fmtPct,
  fmtRoas,
  platformBadgeStyle,
  shortCreativeLabel,
} from "../format";
import type { CreativeRow, GlobalFilters, OverviewResponse } from "../types";

interface Props {
  filters: GlobalFilters;
  refreshTick: number;
  compareIds: string[];
  onToggleCompare: (key: string) => void;
  onSelectCreative: (key: string) => void;
  onGoCompare: () => void;
}

type SortKey =
  | "spend"
  | "roas"
  | "cpa"
  | "hook_rate"
  | "hold_rate"
  | "ctr"
  | "cpm"
  | "purchases"
  | "spend_share";

export const LeaderboardView: React.FC<Props> = ({
  filters,
  refreshTick,
  compareIds,
  onToggleCompare,
  onSelectCreative,
  onGoCompare,
}) => {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [creatives, setCreatives] = useState<CreativeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [sortBy, setSortBy] = useState<SortKey>("spend");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [search, setSearch] = useState("");
  const [fatigueFilter, setFatigueFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.overview(filters),
      api.creatives(filters, {
        sort_by: sortBy,
        sort_dir: sortDir,
        search,
        fatigue_status: fatigueFilter,
      }),
    ])
      .then(([ov, cr]) => {
        if (cancelled) return;
        setOverview(ov);
        setCreatives(cr.creatives);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load creatives");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, sortBy, sortDir, search, fatigueFilter, refreshTick]);

  const handleSort = (col: SortKey) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir(col === "cpa" || col === "cpm" ? "asc" : "desc");
    }
  };

  const s = overview?.summary;
  const csvHref = api.creativesCsvUrl(filters, {
    sort_by: sortBy,
    sort_dir: sortDir,
    search,
    fatigue_status: fatigueFilter,
  });

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        {[
          { label: "Total Spend", val: fmtCompactCurrency(s?.total_spend), sub: `${s?.active_creatives ?? 0} creatives` },
          { label: "Revenue", val: fmtCompactCurrency(s?.total_revenue), sub: `${fmtNumber(s?.purchases)} orders` },
          { label: "Blended ROAS", val: fmtRoas(s?.roas), sub: `AOV ${fmtCurrency(s?.aov, 0)}`, accent: true },
          { label: "Blended CPA", val: fmtCurrency(s?.cpa, 2), sub: `CPC ${fmtCurrency(s?.cpc, 2)}` },
          { label: "Hook Rate (3s)", val: fmtPct(s?.hook_rate, 1), sub: "Video thumbstop" },
          { label: "Hold Rate", val: fmtPct(s?.hold_rate, 1), sub: "ThruPlay / 3s" },
          { label: "Blended CTR", val: fmtPct(s?.ctr, 2), sub: `CPM ${fmtCurrency(s?.cpm, 2)}` },
          {
            label: "Fatigue Alerts",
            val: String(s?.fatigued_count ?? 0),
            sub: `${s?.watch_count ?? 0} on watch`,
            danger: (s?.fatigued_count ?? 0) > 0,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/60 p-3.5"
          >
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              {card.label}
            </div>
            <div
              className={`text-xl font-semibold tabular-nums mt-1 ${
                card.danger
                  ? "text-rose-500"
                  : card.accent
                  ? "text-emerald-600 dark:text-emerald-400"
                  : ""
              }`}
            >
              {card.val}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Account Daily Spend & ROAS Spark Chart */}
      {overview && overview.daily_trend.length > 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold">Daily Creative Spend & Revenue Trend</h2>
              <p className="text-xs text-zinc-500">Blended across selected platforms, angles, and formats</p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Spend
              </span>
              <span className="flex items-center gap-1.5 text-zinc-500">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Revenue
              </span>
            </div>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overview.daily_trend} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradSpend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => String(v).slice(5)} />
                <YAxis tick={{ fontSize: 11 }} stroke="#71717a" width={54} tickFormatter={(v) => fmtCompactCurrency(Number(v))} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#12121a",
                    borderColor: "#272736",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#f4f4f5",
                  }}
                  formatter={(val: number, name: string) => [
                    fmtCurrency(Number(val), 0),
                    name === "purchase_value" ? "Revenue" : "Spend",
                  ]}
                />
                <Area type="monotone" dataKey="purchase_value" stroke="#10b981" fill="url(#gradRev)" strokeWidth={2} />
                <Area type="monotone" dataKey="spend" stroke="#6366f1" fill="url(#gradSpend)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Leaderboard Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search creative, angle, creator..."
            className="w-60 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <select
            value={fatigueFilter}
            onChange={(e) => setFatigueFilter(e.target.value)}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Fatigue States</option>
            <option value="healthy">Healthy</option>
            <option value="watch">Watch</option>
            <option value="fatigued">Fatigued</option>
            <option value="insufficient_data">New (&lt;14d)</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
          >
            <option value="spend">Sort: Spend</option>
            <option value="roas">Sort: ROAS</option>
            <option value="cpa">Sort: CPA</option>
            <option value="hook_rate">Sort: Hook Rate</option>
            <option value="hold_rate">Sort: Hold Rate</option>
            <option value="ctr">Sort: CTR</option>
            <option value="purchases">Sort: Purchases</option>
          </select>
          <button
            onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
            className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            title="Toggle sort direction"
          >
            {sortDir === "desc" ? "↓ High→Low" : "↑ Low→High"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {compareIds.length > 0 && (
            <button
              onClick={onGoCompare}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Compare ({compareIds.length}/4) →
            </button>
          )}

          <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 p-0.5 bg-white dark:bg-zinc-900">
            <button
              onClick={() => setViewMode("cards")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 ${
                viewMode === "cards"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-500"
              }`}
            >
              <IconGrid className="w-3.5 h-3.5" /> Cards
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 ${
                viewMode === "table"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-500"
              }`}
            >
              <IconTable className="w-3.5 h-3.5" /> Table
            </button>
          </div>

          <a
            href={csvHref}
            download
            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <IconDownload className="w-3.5 h-3.5" /> CSV
          </a>
        </div>
      </div>

      {/* Leaderboard Content */}
      {loading ? (
        <div className="py-16 text-center text-sm text-zinc-500">Loading creatives...</div>
      ) : creatives.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 py-14 text-center text-sm text-zinc-500">
          No creatives match your current filters.
        </div>
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {creatives.map((c, idx) => {
            const fatigue = fatigueBadgeStyle(c.fatigue_status);
            const selected = compareIds.includes(c.creative_key);
            return (
              <div
                key={c.creative_key}
                className={`group rounded-xl border transition bg-white dark:bg-zinc-900/70 overflow-hidden flex flex-col ${
                  selected
                    ? "border-indigo-500 ring-1 ring-indigo-500"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                }`}
              >
                <div className="p-3 pb-2 relative">
                  <div className="cursor-pointer" onClick={() => onSelectCreative(c.creative_key)}>
                    <CreativeThumbnail creative={c} />
                  </div>
                  <div className="flex items-center justify-between mt-2.5 gap-2">
                    <span className="text-[11px] font-mono text-zinc-500">#{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${fatigue.className}`}>
                        {fatigue.label}
                      </span>
                      <button
                        onClick={() => onToggleCompare(c.creative_key)}
                        disabled={!selected && compareIds.length >= 4}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1 transition ${
                          selected
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40"
                        }`}
                      >
                        {selected && <IconCheck className="w-2.5 h-2.5" />}
                        {selected ? "Comparing" : "+ Compare"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Metadata & Tags */}
                <div
                  className="px-3 pb-2.5 cursor-pointer flex-1"
                  onClick={() => onSelectCreative(c.creative_key)}
                >
                  <h3 className="text-xs font-semibold leading-snug line-clamp-1" title={c.ad_name}>
                    {shortCreativeLabel(c.ad_name)}
                  </h3>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {c.angle}
                    </span>
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {c.hook_type}
                    </span>
                  </div>
                </div>

                {/* 4-Metric Creative Footer */}
                <div
                  onClick={() => onSelectCreative(c.creative_key)}
                  className="cursor-pointer grid grid-cols-4 border-t border-zinc-200 dark:border-zinc-800 divide-x divide-zinc-200 dark:divide-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 text-center py-2.5"
                >
                  <div>
                    <div className="text-[10px] text-zinc-500">Hook</div>
                    <div className="text-xs font-semibold tabular-nums">{fmtPct(c.hook_rate, 1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">Hold</div>
                    <div className="text-xs font-semibold tabular-nums">{fmtPct(c.hold_rate, 1)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">CPA</div>
                    <div className="text-xs font-semibold tabular-nums">{fmtCurrency(c.cpa, 0)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500">ROAS</div>
                    <div className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {fmtRoas(c.roas)}
                    </div>
                  </div>
                </div>

                {/* Spend strip */}
                <div className="px-3 py-1.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500">
                  <span className="tabular-nums font-medium text-zinc-700 dark:text-zinc-300">
                    {fmtCurrency(c.spend, 0)} spend ({fmtPct(c.spend_share, 1)})
                  </span>
                  <span className="truncate max-w-[130px]" title={c.recommendation}>
                    {c.recommendation}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50 dark:bg-zinc-950/70">
                <th className="py-2.5 px-3 w-8">Cmp</th>
                <th className="py-2.5 px-3 min-w-[230px]">Creative</th>
                <th className="py-2.5 px-2">Platform</th>
                <th className="py-2.5 px-2">Angle / Format</th>
                {(
                  [
                    ["spend", "Spend"],
                    ["spend_share", "Share"],
                    ["roas", "ROAS"],
                    ["cpa", "CPA"],
                    ["hook_rate", "Hook"],
                    ["hold_rate", "Hold"],
                    ["ctr", "CTR"],
                    ["cpm", "CPM"],
                    ["purchases", "Orders"],
                  ] as [SortKey, string][]
                ).map(([key, label]) => (
                  <th
                    key={key}
                    onClick={() => handleSort(key)}
                    className="py-2.5 px-2.5 text-right cursor-pointer hover:text-zinc-900 dark:hover:text-white select-none"
                  >
                    {label} {sortBy === key ? (sortDir === "desc" ? "↓" : "↑") : ""}
                  </th>
                ))}
                <th className="py-2.5 px-3">Fatigue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
              {creatives.map((c) => {
                const plat = platformBadgeStyle(c.platform);
                const fatigue = fatigueBadgeStyle(c.fatigue_status);
                const selected = compareIds.includes(c.creative_key);
                return (
                  <tr
                    key={c.creative_key}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition"
                  >
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={!selected && compareIds.length >= 4}
                        onChange={() => onToggleCompare(c.creative_key)}
                        className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>
                    <td
                      onClick={() => onSelectCreative(c.creative_key)}
                      className="py-2.5 px-3 cursor-pointer"
                    >
                      <div className="font-medium text-zinc-900 dark:text-zinc-100 hover:text-indigo-500 line-clamp-1">
                        {shortCreativeLabel(c.ad_name)}
                      </div>
                      <div className="text-[11px] text-zinc-500">{c.hook_type} · {c.creator}</div>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${plat.className}`}>
                        {plat.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-medium">{c.angle}</div>
                      <div className="text-[11px] text-zinc-500">{c.format}</div>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium">
                      {fmtCurrency(c.spend, 0)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-zinc-500">
                      {fmtPct(c.spend_share, 1)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      {fmtRoas(c.roas)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtCurrency(c.cpa, 2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtPct(c.hook_rate, 1)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtPct(c.hold_rate, 1)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtPct(c.ctr, 2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtCurrency(c.cpm, 2)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                      {fmtNumber(c.purchases)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${fatigue.className}`}>
                        {fatigue.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
