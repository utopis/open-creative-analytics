import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import {
  fatigueBadgeStyle,
  fmtCurrency,
  fmtDecay,
  fmtNumber,
  fmtPct,
  fmtRoas,
  platformBadgeStyle,
} from "../format";
import type { CreativeDetailResponse, GlobalFilters, TaxonomyOptions } from "../types";
import { CreativeThumbnail } from "./CreativeThumbnail";
import { IconCheck, IconClose, IconTag } from "./Icons";

interface Props {
  creativeKey: string | null;
  filters: GlobalFilters;
  options: TaxonomyOptions | null;
  onClose: () => void;
  onTagsUpdated: () => void;
}

type TrendMetric = "spend" | "roas" | "cpa" | "hook_rate" | "hold_rate" | "ctr";

const METRIC_META: Record<TrendMetric, { label: string; color: string; fmt: (v: number) => string }> = {
  spend: { label: "Daily Spend", color: "#6366f1", fmt: (v) => fmtCurrency(v, 0) },
  roas: { label: "Daily ROAS", color: "#10b981", fmt: (v) => fmtRoas(v) },
  cpa: { label: "Daily CPA", color: "#f59e0b", fmt: (v) => fmtCurrency(v, 2) },
  hook_rate: { label: "Hook Rate (3s/2s)", color: "#38bdf8", fmt: (v) => fmtPct(v, 1) },
  hold_rate: { label: "Hold Rate", color: "#a855f7", fmt: (v) => fmtPct(v, 1) },
  ctr: { label: "CTR", color: "#ec4899", fmt: (v) => fmtPct(v, 2) },
};

export const CreativeDetailDrawer: React.FC<Props> = ({
  creativeKey,
  filters,
  options,
  onClose,
  onTagsUpdated,
}) => {
  const [detail, setDetail] = useState<CreativeDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [metric, setMetric] = useState<TrendMetric>("roas");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [angle, setAngle] = useState("");
  const [hookType, setHookType] = useState("");
  const [format, setFormat] = useState("");
  const [creator, setCreator] = useState("");
  const [landingPage, setLandingPage] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!creativeKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [creativeKey, onClose]);

  useEffect(() => {
    if (!creativeKey) {
      setDetail(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    api
      .creativeDetail(creativeKey, { start_date: filters.start_date, end_date: filters.end_date })
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setAngle(res.creative.angle);
        setHookType(res.creative.hook_type);
        setFormat(res.creative.format);
        setCreator(res.creative.creator);
        setLandingPage(res.creative.landing_page);
        setNotes(res.creative.notes || "");
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load creative details");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [creativeKey, filters.start_date, filters.end_date]);

  if (!creativeKey) return null;

  const handleSaveTags = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creativeKey) return;
    setSaving(true);
    setSavedNotice(false);
    setSaveError(null);
    try {
      const res = await api.updateCreativeTags(creativeKey, {
        angle,
        hook_type: hookType,
        format,
        creator,
        landing_page: landingPage,
        notes,
      });
      setDetail((prev) => (prev ? { ...prev, creative: res.creative } : prev));
      setSavedNotice(true);
      onTagsUpdated();
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save tags");
    } finally {
      setSaving(false);
    }
  };

  const c = detail?.creative;
  const fatigue = c ? fatigueBadgeStyle(c.fatigue_status) : null;
  const plat = c ? platformBadgeStyle(c.platform) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-zinc-950 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              {plat && (
                <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${plat.className}`}>
                  {plat.label}
                </span>
              )}
              {fatigue && (
                <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${fatigue.className}`}>
                  {fatigue.label}
                </span>
              )}
              {c && (
                <span className="text-xs text-zinc-500 font-mono">
                  {c.active_days}d active · {c.status}
                </span>
              )}
            </div>
            <h2 className="text-base font-semibold truncate">{c ? c.ad_name : "Loading creative..."}</h2>
            {c && (
              <p className="text-xs text-zinc-500 mt-0.5 truncate">
                {c.campaign_name} › {c.adset_name}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close drawer"
          >
            <IconClose className="w-5 h-5" />
          </button>
        </div>

        {loadError ? (
          <div className="py-12 text-center space-y-2">
            <div className="text-sm text-rose-500">{loadError}</div>
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs"
            >
              Close
            </button>
          </div>
        ) : loading || !c || !detail ? (
          <div className="py-16 text-center text-sm text-zinc-500">Loading creative diagnostics...</div>
        ) : (
          <div className="space-y-6 mt-5">
            {/* Top preview + key KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              <div className="sm:col-span-2">
                <CreativeThumbnail creative={c} />
              </div>
              <div className="sm:col-span-3 grid grid-cols-2 gap-2.5">
                {[
                  { label: "Spend", val: fmtCurrency(c.spend, 0), sub: `${fmtPct(c.spend_share, 1)} share` },
                  { label: "ROAS", val: fmtRoas(c.roas), sub: `${fmtCurrency(c.purchase_value, 0)} rev` },
                  { label: "CPA", val: fmtCurrency(c.cpa, 2), sub: `${fmtNumber(c.purchases)} orders` },
                  { label: "Hook Rate", val: fmtPct(c.hook_rate, 1), sub: `Hold: ${fmtPct(c.hold_rate, 1)}` },
                  { label: "CTR / CPC", val: fmtPct(c.ctr, 2), sub: `CPC ${fmtCurrency(c.cpc, 2)}` },
                  { label: "CPM / AOV", val: fmtCurrency(c.cpm, 2), sub: `AOV ${fmtCurrency(c.aov, 0)}` },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2.5"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500">{item.label}</div>
                    <div className="text-lg font-semibold tabular-nums mt-0.5">{item.val}</div>
                    <div className="text-[11px] text-zinc-500 tabular-nums">{item.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Fatigue Diagnostic Bar */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Fatigue Check (First 7D vs Last 7D)
                </span>
                <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  {c.recommendation}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-zinc-500">CTR Decay</div>
                  <div className="font-mono font-semibold text-sm mt-0.5">
                    {fmtPct(c.first_7d_ctr, 2)} → {fmtPct(c.last_7d_ctr, 2)}{" "}
                    <span className={(c.ctr_decay_pct || 0) >= 0.2 ? "text-rose-500" : "text-emerald-500"}>
                      ({fmtDecay(c.ctr_decay_pct)})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Hook Decay</div>
                  <div className="font-mono font-semibold text-sm mt-0.5">
                    {fmtPct(c.first_7d_hook_rate, 1)} → {fmtPct(c.last_7d_hook_rate, 1)}{" "}
                    <span className={(c.hook_decay_pct || 0) >= 0.2 ? "text-rose-500" : "text-emerald-500"}>
                      ({fmtDecay(c.hook_decay_pct)})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">CPA Drift</div>
                  <div className="font-mono font-semibold text-sm mt-0.5">
                    {fmtCurrency(c.first_7d_cpa, 2)} → {fmtCurrency(c.last_7d_cpa, 2)}
                  </div>
                </div>
              </div>
            </div>

            {/* Daily Trend Chart */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-semibold">Performance Trend Over Time</h3>
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(METRIC_META) as TrendMetric[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => setMetric(m)}
                      className={`px-2 py-1 text-xs rounded-md font-medium transition ${
                        metric === m
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      {METRIC_META[m].label.replace("Daily ", "")}
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-52">
                {detail.daily.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                    No daily spend data in the selected date window.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={detail.daily} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => String(v).slice(5)} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        stroke="#71717a"
                        width={52}
                        tickFormatter={(v) => METRIC_META[metric].fmt(Number(v))}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#12121a",
                          borderColor: "#272736",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#f4f4f5",
                        }}
                        formatter={(val: number) => [METRIC_META[metric].fmt(Number(val)), METRIC_META[metric].label]}
                      />
                      <Line
                        type="monotone"
                        dataKey={metric}
                        stroke={METRIC_META[metric].color}
                        strokeWidth={2.2}
                        dot={false}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Video Retention Funnel */}
            {detail.retention_funnel.length > 0 && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4">
                <h3 className="text-sm font-semibold mb-3">Video Retention Funnel</h3>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={detail.retention_funnel.slice(2).map((s) => ({
                        stage: s.stage,
                        pct: Number(((s.pct || 0) * 100).toFixed(1)),
                      }))}
                      margin={{ top: 5, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(113,113,122,0.2)" />
                      <XAxis dataKey="stage" tick={{ fontSize: 11 }} stroke="#71717a" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={(v) => `${v}%`} width={42} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#12121a",
                          borderColor: "#272736",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#f4f4f5",
                        }}
                        formatter={(v: number) => [`${v}%`, "Retention"]}
                      />
                      <Bar dataKey="pct" fill="#818cf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Editable Creative Taxonomy Tags */}
            <form
              onSubmit={handleSaveTags}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <IconTag className="w-4 h-4 text-indigo-500" /> Creative Taxonomy Tags
                </h3>
                {c.is_manual_override && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-500">
                    Manual Override
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-zinc-500 mb-1">Angle</label>
                  <input
                    list="dl-angles"
                    value={angle}
                    onChange={(e) => setAngle(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm"
                  />
                  <datalist id="dl-angles">
                    {options?.angles.map((a) => <option key={a} value={a} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Hook Type</label>
                  <input
                    list="dl-hooks"
                    value={hookType}
                    onChange={(e) => setHookType(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm"
                  />
                  <datalist id="dl-hooks">
                    {options?.hook_types.map((h) => <option key={h} value={h} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Format</label>
                  <input
                    list="dl-formats"
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm"
                  />
                  <datalist id="dl-formats">
                    {options?.formats.map((f) => <option key={f} value={f} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-zinc-500 mb-1">Creator</label>
                  <input
                    list="dl-creators"
                    value={creator}
                    onChange={(e) => setCreator(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm"
                  />
                  <datalist id="dl-creators">
                    {options?.creators.map((cr) => <option key={cr} value={cr} />)}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-zinc-500 mb-1">Landing Page</label>
                  <input
                    list="dl-lps"
                    value={landingPage}
                    onChange={(e) => setLandingPage(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm font-mono"
                  />
                  <datalist id="dl-lps">
                    {options?.landing_pages.map((lp) => <option key={lp} value={lp} />)}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-zinc-500 mb-1">Media Buyer Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Iteration ideas, hook variations to test, winning comments..."
                    className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs flex items-center gap-1">
                  {saveError ? (
                    <span className="text-rose-500">{saveError}</span>
                  ) : savedNotice ? (
                    <span className="text-emerald-500 flex items-center gap-1">
                      <IconCheck className="w-3.5 h-3.5" /> Saved &amp; SQL models updated
                    </span>
                  ) : null}
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Tags"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
