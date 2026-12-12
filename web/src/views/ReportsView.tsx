import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import { IconDownload, IconTag } from "../components/Icons";
import { fmtCurrency, fmtNumber, fmtPct, fmtRoas } from "../format";
import type { BreakdownRow, GlobalFilters } from "../types";

interface Props {
  filters: GlobalFilters;
  refreshTick: number;
  adNameRegex: string;
  onTaxonomyChanged: () => void;
}

const DIMENSIONS = [
  { id: "angle", label: "By Angle" },
  { id: "hook_type", label: "By Hook Type" },
  { id: "format", label: "By Format" },
  { id: "creator", label: "By Creator" },
  { id: "landing_page", label: "By Landing Page" },
] as const;

export const ReportsView: React.FC<Props> = ({
  filters,
  refreshTick,
  adNameRegex,
  onTaxonomyChanged,
}) => {
  const [dimension, setDimension] = useState<string>("angle");
  const [rows, setRows] = useState<BreakdownRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Auto-tagger regex drawer state
  const [regexInput, setRegexInput] = useState(adNameRegex);
  const [previews, setPreviews] = useState<
    { ad_name: string; tags: Record<string, string>; matched_fields: number }[]
  >([]);
  const [regexError, setRegexError] = useState<string | null>(null);
  const [tagMsg, setTagMsg] = useState<string | null>(null);
  const [overwriteManual, setOverwriteManual] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [tagging, setTagging] = useState(false);

  useEffect(() => {
    setRegexInput(adNameRegex);
  }, [adNameRegex]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .breakdown(dimension, filters)
      .then((res) => {
        if (!cancelled) setRows(res.rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load breakdown");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dimension, filters, refreshTick]);

  const handleTestRegex = async () => {
    setRegexError(null);
    setTagMsg(null);
    setParsing(true);
    try {
      const res = await api.previewParse(regexInput);
      setPreviews(res.previews);
    } catch (err) {
      setRegexError(err instanceof Error ? err.message : "Invalid regex");
    } finally {
      setParsing(false);
    }
  };

  const handleApplyAutoTag = async () => {
    setRegexError(null);
    setTagMsg(null);
    setTagging(true);
    try {
      const res = await api.autoTag(regexInput, overwriteManual);
      setTagMsg(`Tagged ${res.tagged} of ${res.total_ads} ads (${res.skipped_manual} manual overrides kept).`);
      onTaxonomyChanged();
    } catch (err) {
      setRegexError(err instanceof Error ? err.message : "Auto-tag failed");
    } finally {
      setTagging(false);
    }
  };

  const chartData = rows.map((r) => ({
    name: r.group_name.length > 22 ? `${r.group_name.slice(0, 20)}…` : r.group_name,
    fullName: r.group_name,
    cpa: r.cpa ? Number(r.cpa.toFixed(2)) : 0,
    roas: r.roas ? Number(r.roas.toFixed(2)) : 0,
    hookPct: r.hook_rate ? Number((r.hook_rate * 100).toFixed(1)) : 0,
    holdPct: r.hold_rate ? Number((r.hold_rate * 100).toFixed(1)) : 0,
    spend: Math.round(r.spend),
  }));

  const currentLabel = DIMENSIONS.find((d) => d.id === dimension)?.label || "Breakdown";

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      {/* Dimension Switcher + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {DIMENSIONS.map((d) => (
            <button
              key={d.id}
              onClick={() => setDimension(d.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                dimension === d.id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <a
          href={api.breakdownCsvUrl(dimension, filters)}
          download
          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
        >
          <IconDownload className="w-3.5 h-3.5" /> Export {currentLabel} CSV
        </a>
      </div>

      {/* Grouped Bar Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <h3 className="text-sm font-semibold mb-1">CPA & Spend Efficiency ({currentLabel})</h3>
          <p className="text-xs text-zinc-500 mb-3">Lower CPA + higher ROAS indicates winning creative pillars</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 14, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#71717a" angle={-15} textAnchor="end" height={45} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `$${v}`} width={46} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}x`} width={38} />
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
                <Bar yAxisId="left" dataKey="cpa" name="CPA ($)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="roas" name="ROAS (x)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4">
          <h3 className="text-sm font-semibold mb-1">Hook Rate vs Hold Rate ({currentLabel})</h3>
          <p className="text-xs text-zinc-500 mb-3">Compare 3s/2s thumbstop against ThruPlay/6s retention</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 14, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#71717a" angle={-15} textAnchor="end" height={45} />
                <YAxis tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}%`} width={42} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#12121a",
                    borderColor: "#272736",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#f4f4f5",
                  }}
                  formatter={(v: number) => `${v}%`}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="hookPct" name="Hook Rate (%)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="holdPct" name="Hold Rate (%)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Breakdown Table */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-x-auto">
        {loading ? (
          <div className="py-12 text-center text-sm text-zinc-500">Computing breakdown...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500">
            No breakdown data matches your current filters.
          </div>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 bg-zinc-50 dark:bg-zinc-950/70">
                <th className="py-2.5 px-3">{currentLabel.replace("By ", "")}</th>
                <th className="py-2.5 px-2.5 text-right">Creatives</th>
                <th className="py-2.5 px-2.5 text-right">Spend</th>
                <th className="py-2.5 px-2.5 text-right">Share</th>
                <th className="py-2.5 px-2.5 text-right">Revenue</th>
                <th className="py-2.5 px-2.5 text-right">ROAS</th>
                <th className="py-2.5 px-2.5 text-right">CPA</th>
                <th className="py-2.5 px-2.5 text-right">Hook</th>
                <th className="py-2.5 px-2.5 text-right">Hold</th>
                <th className="py-2.5 px-2.5 text-right">CTR</th>
                <th className="py-2.5 px-2.5 text-right">CPM</th>
                <th className="py-2.5 px-3 text-right">AOV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
              {rows.map((r) => (
                <tr key={r.group_name} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 px-3 font-medium">{r.group_name}</td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-zinc-500">
                    {r.creative_count}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium">
                    {fmtCurrency(r.spend, 0)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-zinc-500">
                    {fmtPct(r.spend_share, 1)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtCurrency(r.purchase_value, 0)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {fmtRoas(r.roas)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtCurrency(r.cpa, 2)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtPct(r.hook_rate, 1)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtPct(r.hold_rate, 1)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtPct(r.ctr, 2)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">
                    {fmtCurrency(r.cpm, 2)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {fmtNumber(r.aov) !== "—" ? fmtCurrency(r.aov, 0) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Auto-Tag Naming Convention Parser */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <IconTag className="w-4 h-4 text-indigo-500" /> Auto-Tag from Ad Naming Convention (Regex)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Use named capture groups: <code>angle</code>, <code>hook_type</code>, <code>format</code>,{" "}
              <code>creator</code>, <code>landing_page</code>.
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-zinc-500">
            <input
              type="checkbox"
              checked={overwriteManual}
              onChange={(e) => setOverwriteManual(e.target.checked)}
              className="rounded border-zinc-400"
            />
            Overwrite manual tag edits
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={regexInput}
            onChange={(e) => setRegexInput(e.target.value)}
            className="flex-1 min-w-[280px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-mono"
          />
          <button
            onClick={handleTestRegex}
            disabled={parsing}
            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
          >
            {parsing ? "Parsing..." : "Preview Parse"}
          </button>
          <button
            onClick={handleApplyAutoTag}
            disabled={tagging}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {tagging ? "Tagging..." : "Save & Auto-Tag All"}
          </button>
        </div>

        {regexError && <div className="text-xs text-rose-500">{regexError}</div>}
        {tagMsg && <div className="text-xs text-emerald-500">{tagMsg}</div>}

        {previews.length > 0 && (
          <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
            <table className="w-full text-[11px] text-left">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-950 text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                  <th className="py-1.5 px-2.5">Ad Name</th>
                  <th className="py-1.5 px-2">Angle</th>
                  <th className="py-1.5 px-2">Hook Type</th>
                  <th className="py-1.5 px-2">Format</th>
                  <th className="py-1.5 px-2">Creator</th>
                  <th className="py-1.5 px-2">Landing Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {previews.slice(0, 6).map((p) => (
                  <tr key={p.ad_name}>
                    <td className="py-1.5 px-2.5 font-mono max-w-[260px] truncate">{p.ad_name}</td>
                    <td className="py-1.5 px-2">{p.tags.angle}</td>
                    <td className="py-1.5 px-2">{p.tags.hook_type}</td>
                    <td className="py-1.5 px-2">{p.tags.format}</td>
                    <td className="py-1.5 px-2">{p.tags.creator}</td>
                    <td className="py-1.5 px-2 font-mono">{p.tags.landing_page}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
