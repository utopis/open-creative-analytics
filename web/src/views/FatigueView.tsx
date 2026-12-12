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
  fatigueBadgeStyle,
  fmtCurrency,
  fmtDecay,
  fmtPct,
  fmtRoas,
  platformBadgeStyle,
  shortCreativeLabel,
} from "../format";
import type { CreativeDetailResponse, FatigueResponse, GlobalFilters } from "../types";

interface Props {
  filters: GlobalFilters;
  refreshTick: number;
  onSelectCreative: (key: string) => void;
}

export const FatigueView: React.FC<Props> = ({ filters, refreshTick, onSelectCreative }) => {
  const [data, setData] = useState<FatigueResponse | null>(null);
  const [includeAll, setIncludeAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Per-creative trend explorer
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [trendDetail, setTrendDetail] = useState<CreativeDetailResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .fatigue(filters, includeAll)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setSelectedKey((prev) => {
          if (prev && res.alerts.some((a) => a.creative_key === prev)) {
            return prev;
          }
          return res.alerts.length > 0 ? res.alerts[0].creative_key : "";
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load fatigue diagnostics");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, includeAll, refreshTick]);

  useEffect(() => {
    if (!selectedKey) {
      setTrendDetail(null);
      return;
    }
    let cancelled = false;
    api
      .creativeDetail(selectedKey, { start_date: filters.start_date, end_date: filters.end_date })
      .then((res) => {
        if (!cancelled) setTrendDetail(res);
      })
      .catch(() => {
        if (!cancelled) setTrendDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedKey, filters.start_date, filters.end_date]);

  const curveData = (data?.fatigue_curve || []).map((p) => ({
    day: `D${p.day_number}`,
    ctrPct: p.ctr ? Number((p.ctr * 100).toFixed(2)) : null,
    hookPct: p.hook_rate ? Number((p.hook_rate * 100).toFixed(1)) : null,
    cpa: p.cpa ? Number(p.cpa.toFixed(2)) : null,
    active: p.active_creatives,
  }));

  const creativeTrendData = (trendDetail?.daily || []).map((d) => ({
    date: d.date,
    ctrPct: d.ctr ? Number((d.ctr * 100).toFixed(2)) : null,
    hookPct: d.hook_rate ? Number((d.hook_rate * 100).toFixed(1)) : null,
    cpa: d.cpa ? Number(d.cpa.toFixed(2)) : null,
    roas: d.roas ? Number(d.roas.toFixed(2)) : null,
  }));

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {/* Status Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
          <div className="text-xs text-rose-500 font-semibold uppercase tracking-wider">Fatigued</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-rose-500">
            {data?.counts.fatigued ?? 0}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">CTR decay ≥ 25% or Hook ≥ 22%</div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="text-xs text-amber-500 font-semibold uppercase tracking-wider">Watch List</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-amber-500">
            {data?.counts.watch ?? 0}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">12–25% decay (prep iterations)</div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <div className="text-xs text-emerald-500 font-semibold uppercase tracking-wider">Healthy</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-emerald-500">
            {data?.counts.healthy ?? 0}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Holding strong engagement</div>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="text-xs text-zinc-500 font-semibold uppercase tracking-wider">New Launches</div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {data?.counts.insufficient_data ?? 0}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Under 14 active days</div>
        </div>
      </div>

      {/* Charts: Account Fatigue Curve + Per-Creative Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <h3 className="text-sm font-semibold">Account Ad Fatigue Curve (By Creative Age)</h3>
          <p className="text-xs text-zinc-500 mb-3">
            Blended CTR & CPA across active creatives from Day 1 through Day 45
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={curveData} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                <XAxis dataKey="day" tick={{ fontSize: 10 }} stroke="#71717a" interval={4} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}%`} width={42} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `$${v}`} width={44} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#12121a",
                    borderColor: "#272736",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#f4f4f5",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Line yAxisId="left" type="monotone" dataKey="ctrPct" name="CTR (%)" stroke="#ec4899" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="cpa" name="CPA ($)" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold">Creative Trend Over Time</h3>
              <p className="text-xs text-zinc-500">Daily Hook Rate, CTR & CPA trajectory</p>
            </div>
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="max-w-[240px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs"
            >
              {(data?.alerts || []).map((c) => (
                <option key={c.creative_key} value={c.creative_key}>
                  [{c.platform.toUpperCase()}] {shortCreativeLabel(c.ad_name)}
                </option>
              ))}
            </select>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={creativeTrendData} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#71717a" tickFormatter={(v) => String(v).slice(5)} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}%`} width={42} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `$${v}`} width={44} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#12121a",
                    borderColor: "#272736",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#f4f4f5",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Line yAxisId="left" type="monotone" dataKey="hookPct" name="Hook (%)" stroke="#38bdf8" strokeWidth={2} dot={false} connectNulls />
                <Line yAxisId="left" type="monotone" dataKey="ctrPct" name="CTR (%)" stroke="#a855f7" strokeWidth={2} dot={false} connectNulls />
                <Line yAxisId="right" type="monotone" dataKey="cpa" name="CPA ($)" stroke="#f59e0b" strokeWidth={2} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Fatigue Alerts Table */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-semibold">Fatigue Alerts (First 7D vs Last 7D Decay)</h3>
            <p className="text-xs text-zinc-500">Click any row to inspect full retention funnel & edit tags</p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-zinc-500">
              <input
                type="checkbox"
                checked={includeAll}
                onChange={(e) => setIncludeAll(e.target.checked)}
                className="rounded border-zinc-400"
              />
              Show healthy creatives
            </label>
            <a
              href={api.fatigueCsvUrl(filters, includeAll)}
              download
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
            >
              <IconDownload className="w-3.5 h-3.5" /> CSV
            </a>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">Scanning creative fatigue...</div>
          ) : (data?.alerts || []).length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              No fatigue alerts match your current filters. Toggle &ldquo;Show healthy creatives&rdquo; to inspect all ads.
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50 dark:bg-zinc-950/70">
                  <th className="py-2.5 px-3">Creative</th>
                  <th className="py-2.5 px-2">Platform</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 px-2 text-right">Age</th>
                  <th className="py-2.5 px-2.5 text-right">Spend</th>
                  <th className="py-2.5 px-2.5 text-right">CTR (1st→Last 7d)</th>
                  <th className="py-2.5 px-2.5 text-right">CTR Decay</th>
                  <th className="py-2.5 px-2.5 text-right">Hook Decay</th>
                  <th className="py-2.5 px-2.5 text-right">CPA (1st→Last 7d)</th>
                  <th className="py-2.5 px-2.5 text-right">ROAS</th>
                  <th className="py-2.5 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {(data?.alerts || []).map((c) => {
                  const plat = platformBadgeStyle(c.platform);
                  const fatigue = fatigueBadgeStyle(c.fatigue_status);
                  return (
                    <tr
                      key={c.creative_key}
                      onClick={() => onSelectCreative(c.creative_key)}
                      className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-medium line-clamp-1">{shortCreativeLabel(c.ad_name)}</div>
                        <div className="text-[11px] text-zinc-500">{c.angle}</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${plat.className}`}>
                          {plat.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${fatigue.className}`}>
                          {fatigue.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">{c.active_days}d</td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium">
                        {fmtCurrency(c.spend, 0)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-zinc-500">
                        {fmtPct(c.first_7d_ctr, 2)} → {fmtPct(c.last_7d_ctr, 2)}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold ${
                          (c.ctr_decay_pct || 0) >= 0.25
                            ? "text-rose-500"
                            : (c.ctr_decay_pct || 0) >= 0.12
                            ? "text-amber-500"
                            : "text-emerald-500"
                        }`}
                      >
                        {fmtDecay(c.ctr_decay_pct)}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold ${
                          (c.hook_decay_pct || 0) >= 0.22
                            ? "text-rose-500"
                            : (c.hook_decay_pct || 0) >= 0.12
                            ? "text-amber-500"
                            : "text-zinc-500"
                        }`}
                      >
                        {fmtDecay(c.hook_decay_pct)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                        {fmtCurrency(c.first_7d_cpa, 0)} → {fmtCurrency(c.last_7d_cpa, 0)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {fmtRoas(c.roas)}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                        {c.recommendation}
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
