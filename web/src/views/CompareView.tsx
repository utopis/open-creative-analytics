import React, { useEffect, useRef, useState } from "react";
import {
  Bar,
  BarChart,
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
import { CreativeThumbnail } from "../components/CreativeThumbnail";
import { IconClose, IconDownload } from "../components/Icons";
import {
  fatigueBadgeStyle,
  fmtCurrency,
  fmtDecay,
  fmtNumber,
  fmtPct,
  fmtRoas,
  shortCreativeLabel,
} from "../format";
import type { CompareResponse, CreativeRow, GlobalFilters } from "../types";

interface Props {
  filters: GlobalFilters;
  refreshTick: number;
  compareIds: string[];
  onSetCompareIds: (ids: string[]) => void;
  onSelectCreative: (key: string) => void;
}

const SLOT_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ec4899"];

type CmpMetric = "roas" | "cpa" | "hook_rate" | "hold_rate" | "ctr" | "spend";

const CMP_METRICS: { id: CmpMetric; label: string; fmt: (v: number) => string }[] = [
  { id: "roas", label: "ROAS", fmt: (v) => fmtRoas(v) },
  { id: "cpa", label: "CPA", fmt: (v) => fmtCurrency(v, 0) },
  { id: "hook_rate", label: "Hook Rate", fmt: (v) => fmtPct(v, 1) },
  { id: "hold_rate", label: "Hold Rate", fmt: (v) => fmtPct(v, 1) },
  { id: "ctr", label: "CTR", fmt: (v) => fmtPct(v, 2) },
  { id: "spend", label: "Spend", fmt: (v) => fmtCurrency(v, 0) },
];

export const CompareView: React.FC<Props> = ({
  filters,
  refreshTick,
  compareIds,
  onSetCompareIds,
  onSelectCreative,
}) => {
  const [allCreatives, setAllCreatives] = useState<CreativeRow[]>([]);
  const [data, setData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<CmpMetric>("roas");
  const [xAxisMode, setXAxisMode] = useState<"date" | "age">("date");
  const [pickerVal, setPickerVal] = useState("");
  const didAutoInit = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .creatives(filters, { sort_by: "spend", sort_dir: "desc" })
      .then((res) => {
        if (cancelled) return;
        setAllCreatives(res.creatives);
        // Pre-populate top 3 creatives once on first visit if nothing is selected
        if (!didAutoInit.current && compareIds.length === 0 && res.creatives.length >= 2) {
          didAutoInit.current = true;
          onSetCompareIds(res.creatives.slice(0, 3).map((c) => c.creative_key));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load creatives list");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filters, refreshTick]);

  useEffect(() => {
    if (compareIds.length === 0) {
      setData(null);
      setLoading(false);
      return;
    }
    didAutoInit.current = true;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .compare(compareIds, { start_date: filters.start_date, end_date: filters.end_date })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load comparison data");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareIds, filters.start_date, filters.end_date, refreshTick]);

  const addCreative = (key: string) => {
    if (!key || compareIds.includes(key) || compareIds.length >= 4) return;
    onSetCompareIds([...compareIds, key]);
    setPickerVal("");
  };

  const removeCreative = (key: string) => {
    onSetCompareIds(compareIds.filter((k) => k !== key));
  };

  const creatives = data?.creatives || [];
  const metricMeta = CMP_METRICS.find((m) => m.id === metric)!;
  const chartRows = xAxisMode === "date" ? data?.daily_series || [] : data?.age_series || [];

  const comparisonMetrics: {
    label: string;
    key: keyof CreativeRow;
    fmt: (v: number | null | undefined) => string;
    higherIsBetter?: boolean;
  }[] = [
    { label: "Spend", key: "spend", fmt: (v) => fmtCurrency(v, 0) },
    { label: "Revenue", key: "purchase_value", fmt: (v) => fmtCurrency(v, 0), higherIsBetter: true },
    { label: "ROAS", key: "roas", fmt: (v) => fmtRoas(v), higherIsBetter: true },
    { label: "CPA", key: "cpa", fmt: (v) => fmtCurrency(v, 2), higherIsBetter: false },
    { label: "Purchases", key: "purchases", fmt: (v) => fmtNumber(v), higherIsBetter: true },
    { label: "Hook Rate (3s/2s)", key: "hook_rate", fmt: (v) => fmtPct(v, 1), higherIsBetter: true },
    { label: "Hold Rate", key: "hold_rate", fmt: (v) => fmtPct(v, 1), higherIsBetter: true },
    { label: "CTR", key: "ctr", fmt: (v) => fmtPct(v, 2), higherIsBetter: true },
    { label: "CPC", key: "cpc", fmt: (v) => fmtCurrency(v, 2), higherIsBetter: false },
    { label: "CPM", key: "cpm", fmt: (v) => fmtCurrency(v, 2), higherIsBetter: false },
    { label: "AOV", key: "aov", fmt: (v) => fmtCurrency(v, 2), higherIsBetter: true },
    { label: "CTR Decay (7d vs 7d)", key: "ctr_decay_pct", fmt: (v) => fmtDecay(v), higherIsBetter: false },
  ];

  const getWinnerIdx = (key: keyof CreativeRow, higherIsBetter?: boolean): number => {
    if (higherIsBetter === undefined || creatives.length < 2) return -1;
    let bestIdx = -1;
    let bestVal: number | null = null;
    creatives.forEach((c, idx) => {
      const raw = c[key];
      if (typeof raw !== "number" || Number.isNaN(raw)) return;
      if (bestVal === null || (higherIsBetter ? raw > bestVal : raw < bestVal)) {
        bestVal = raw;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {/* Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-zinc-500">
            Comparing {creatives.length} / 4 creatives:
          </span>
          <select
            value={pickerVal}
            onChange={(e) => addCreative(e.target.value)}
            disabled={compareIds.length >= 4}
            className="max-w-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-xs disabled:opacity-40"
          >
            <option value="">+ Add creative to compare...</option>
            {allCreatives
              .filter((c) => !compareIds.includes(c.creative_key))
              .map((c) => (
                <option key={c.creative_key} value={c.creative_key}>
                  [{c.platform.toUpperCase()}] {shortCreativeLabel(c.ad_name)} ({fmtRoas(c.roas)})
                </option>
              ))}
          </select>
        </div>

        {compareIds.length > 0 && (
          <a
            href={api.compareCsvUrl(compareIds, { start_date: filters.start_date, end_date: filters.end_date })}
            download
            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <IconDownload className="w-3.5 h-3.5" /> Export Comparison CSV
          </a>
        )}
      </div>

      {loading && creatives.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 py-16 text-center text-sm text-zinc-500">
          Loading creative comparison...
        </div>
      ) : creatives.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 py-16 text-center text-sm text-zinc-500">
          Select up to 4 creatives above or from the Leaderboard to compare side by side.
        </div>
      ) : (
        <>
          {/* Side-by-side Creative Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {creatives.map((c, idx) => {
              const fatigue = fatigueBadgeStyle(c.fatigue_status);
              return (
                <div
                  key={c.creative_key}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: SLOT_COLORS[idx] }}
                      />
                      Creative #{idx + 1}
                    </span>
                    <button
                      onClick={() => removeCreative(c.creative_key)}
                      className="p-1 rounded text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                      title="Remove from comparison"
                    >
                      <IconClose className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="cursor-pointer" onClick={() => onSelectCreative(c.creative_key)}>
                    <CreativeThumbnail creative={c} compact />
                  </div>
                  <div className="text-xs font-semibold line-clamp-1" title={c.ad_name}>
                    {shortCreativeLabel(c.ad_name)}
                  </div>
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    <span className={`px-1.5 py-0.5 rounded-full font-semibold ${fatigue.className}`}>
                      {fatigue.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {c.angle}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {c.hook_type}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Side-by-side Metric Table */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 px-4">Metric</th>
                  {creatives.map((c, idx) => (
                    <th key={c.creative_key} className="py-2.5 px-4 text-right">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: SLOT_COLORS[idx] }}
                        />
                        #{idx + 1} · {c.platform.toUpperCase()}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {comparisonMetrics.map((m) => {
                  const winIdx = getWinnerIdx(m.key, m.higherIsBetter);
                  return (
                    <tr key={m.label} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30">
                      <td className="py-2.5 px-4 font-medium text-zinc-600 dark:text-zinc-300">{m.label}</td>
                      {creatives.map((c, idx) => {
                        const raw = c[m.key];
                        const val = typeof raw === "number" ? raw : null;
                        const isWin = idx === winIdx;
                        return (
                          <td
                            key={c.creative_key}
                            className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                              isWin
                                ? "font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                                : ""
                            }`}
                          >
                            {m.fmt(val)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Multi-Creative Trend + Retention Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold">Head-to-Head Trend</h3>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-md border border-zinc-300 dark:border-zinc-700 p-0.5 text-[11px]">
                    <button
                      onClick={() => setXAxisMode("date")}
                      className={`px-2 py-0.5 rounded ${xAxisMode === "date" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                    >
                      Date
                    </button>
                    <button
                      onClick={() => setXAxisMode("age")}
                      className={`px-2 py-0.5 rounded ${xAxisMode === "age" ? "bg-indigo-600 text-white" : "text-zinc-500"}`}
                    >
                      Ad Age
                    </button>
                  </div>
                  <select
                    value={metric}
                    onChange={(e) => setMetric(e.target.value as CmpMetric)}
                    className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs"
                  >
                    {CMP_METRICS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartRows} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                    <XAxis
                      dataKey={xAxisMode === "date" ? "date" : "day_number"}
                      tick={{ fontSize: 10 }}
                      stroke="#71717a"
                      tickFormatter={(v) => (xAxisMode === "date" ? String(v).slice(5) : `D${v}`)}
                    />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      stroke="#71717a"
                      width={48}
                      tickFormatter={(v) => metricMeta.fmt(Number(v))}
                    />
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
                    {creatives.map((c, idx) => (
                      <Line
                        key={c.creative_key}
                        type="monotone"
                        dataKey={`c${idx}_${metric}`}
                        name={`#${idx + 1} ${c.format}`}
                        stroke={SLOT_COLORS[idx]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
              <h3 className="text-sm font-semibold mb-1">Video Retention Funnel Comparison</h3>
              <p className="text-xs text-zinc-500 mb-3">Side-by-side Hook, p25, p50, p75, Hold & p100</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(data?.retention_comparison || []).map((row) => {
                      const out: Record<string, string | number> = { stage: String(row.stage) };
                      creatives.forEach((_, idx) => {
                        const raw = row[`c${idx}`];
                        out[`c${idx}`] = typeof raw === "number" ? Number((raw * 100).toFixed(1)) : 0;
                      });
                      return out;
                    })}
                    margin={{ top: 5, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                    <XAxis dataKey="stage" tick={{ fontSize: 10 }} stroke="#71717a" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}%`} width={42} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#12121a",
                        borderColor: "#272736",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#f4f4f5",
                      }}
                      formatter={(val: number, name: string) => [`${val}%`, name]}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    {creatives.map((c, idx) => (
                      <Bar
                        key={c.creative_key}
                        dataKey={`c${idx}`}
                        name={`#${idx + 1} ${c.format}`}
                        fill={SLOT_COLORS[idx]}
                        radius={[3, 3, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
