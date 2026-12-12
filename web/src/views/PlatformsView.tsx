import React, { useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import { IconDownload } from "../components/Icons";
import {
  fmtCompactCurrency,
  fmtCurrency,
  fmtNumber,
  fmtPct,
  fmtRoas,
  platformBadgeStyle,
} from "../format";
import type { GlobalFilters, PlatformSplitResponse } from "../types";

interface Props {
  filters: GlobalFilters;
  refreshTick: number;
}

type PlatMetric = "spend" | "roas" | "cpa" | "hook_rate" | "ctr";

const METRICS: { id: PlatMetric; label: string; fmt: (v: number) => string }[] = [
  { id: "spend", label: "Daily Spend", fmt: (v) => fmtCompactCurrency(v) },
  { id: "roas", label: "Daily ROAS", fmt: (v) => fmtRoas(v) },
  { id: "cpa", label: "Daily CPA", fmt: (v) => fmtCurrency(v, 0) },
  { id: "hook_rate", label: "Hook Rate", fmt: (v) => fmtPct(v, 1) },
  { id: "ctr", label: "CTR", fmt: (v) => fmtPct(v, 2) },
];

export const PlatformsView: React.FC<Props> = ({ filters, refreshTick }) => {
  const [data, setData] = useState<PlatformSplitResponse | null>(null);
  const [metric, setMetric] = useState<PlatMetric>("spend");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .platforms(filters)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load platform comparison");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, refreshTick]);

  const metricMeta = METRICS.find((m) => m.id === metric)!;
  const metaKey = `meta_${metric}`;
  const tiktokKey = `tiktok_${metric}`;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {/* Side-by-side Platform Scorecards */}
      {!loading && (data?.platforms || []).length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 py-12 text-center text-sm text-zinc-500">
          No platform performance data matches your current filters.
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(data?.platforms || []).map((p) => {
          const isMeta = p.group_name === "meta";
          return (
            <div
              key={p.group_name}
              className={`rounded-xl border p-5 bg-white dark:bg-zinc-900/70 ${
                isMeta
                  ? "border-blue-500/30"
                  : "border-fuchsia-500/30"
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      isMeta ? "bg-blue-500" : "bg-fuchsia-500"
                    }`}
                  />
                  <h2 className="text-base font-semibold">
                    {isMeta ? "Meta Ads (Facebook & Instagram)" : "TikTok Ads"}
                  </h2>
                </div>
                <span className="text-xs font-mono text-zinc-500">
                  {p.creative_count} creatives · {fmtPct(p.spend_share, 1)} spend share
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Spend", val: fmtCompactCurrency(p.spend) },
                  { label: "Revenue", val: fmtCompactCurrency(p.purchase_value) },
                  { label: "ROAS", val: fmtRoas(p.roas), highlight: true },
                  { label: "CPA", val: fmtCurrency(p.cpa, 2) },
                  { label: "Hook Rate", val: fmtPct(p.hook_rate, 1) },
                  { label: "Hold Rate", val: fmtPct(p.hold_rate, 1) },
                  { label: "CTR", val: fmtPct(p.ctr, 2) },
                  { label: "CPM", val: fmtCurrency(p.cpm, 2) },
                  { label: "Orders", val: fmtNumber(p.purchases) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800/80 p-2.5"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-zinc-500">{stat.label}</div>
                    <div
                      className={`text-base font-semibold tabular-nums mt-0.5 ${
                        stat.highlight ? "text-emerald-600 dark:text-emerald-400" : ""
                      }`}
                    >
                      {stat.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Comparative Daily Trend Chart */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold">Meta vs TikTok Daily Comparison</h3>
            <p className="text-xs text-zinc-500">
              Note: Meta Hook uses 3s views / impressions; TikTok Hook uses 2s views / impressions.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {METRICS.map((m) => (
              <button
                key={m.id}
                onClick={() => setMetric(m.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                  metric === m.id
                    ? "bg-indigo-600 text-white"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data?.daily_comparison || []} margin={{ top: 5, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => String(v).slice(5)} />
              <YAxis tick={{ fontSize: 11 }} stroke="#71717a" width={54} tickFormatter={(v) => metricMeta.fmt(Number(v))} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#12121a",
                  borderColor: "#272736",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#f4f4f5",
                }}
                formatter={(val: number, name: string) => [metricMeta.fmt(Number(val)), name]}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey={metaKey} name="Meta" stroke="#3b82f6" strokeWidth={2.2} dot={false} connectNulls />
              <Line type="monotone" dataKey={tiktokKey} name="TikTok" stroke="#d946ef" strokeWidth={2.2} dot={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Platform x Format Matrix */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-semibold">Format Performance by Platform</h3>
            <p className="text-xs text-zinc-500">Which creative formats scale best on Meta vs TikTok</p>
          </div>
          <a
            href={api.platformsCsvUrl(filters)}
            download
            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <IconDownload className="w-3.5 h-3.5" /> CSV
          </a>
        </div>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">Loading platform matrix...</div>
          ) : (data?.format_matrix || []).length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              No format breakdown rows match your current filters.
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50 dark:bg-zinc-950/70">
                  <th className="py-2.5 px-3">Platform</th>
                  <th className="py-2.5 px-3">Format</th>
                  <th className="py-2.5 px-2.5 text-right">Creatives</th>
                  <th className="py-2.5 px-2.5 text-right">Spend</th>
                  <th className="py-2.5 px-2.5 text-right">Revenue</th>
                  <th className="py-2.5 px-2.5 text-right">ROAS</th>
                  <th className="py-2.5 px-2.5 text-right">CPA</th>
                  <th className="py-2.5 px-2.5 text-right">Hook</th>
                  <th className="py-2.5 px-2.5 text-right">Hold</th>
                  <th className="py-2.5 px-3 text-right">CTR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {(data?.format_matrix || []).map((row) => {
                  const plat = platformBadgeStyle(row.platform);
                  return (
                    <tr key={`${row.platform}-${row.format}`} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${plat.className}`}>
                          {plat.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium">{row.format}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-zinc-500">
                        {row.creative_count}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium">
                        {fmtCurrency(row.spend, 0)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {fmtCurrency(row.purchase_value, 0)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {fmtRoas(row.roas)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {fmtCurrency(row.cpa, 2)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {fmtPct(row.hook_rate, 1)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {fmtPct(row.hold_rate, 1)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {fmtPct(row.ctr, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
