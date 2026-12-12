import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { CreativeDetailDrawer } from "./components/CreativeDetailDrawer";
import {
  IconBarChart,
  IconCompare,
  IconFlame,
  IconGrid,
  IconMoon,
  IconSettings,
  IconSplit,
  IconSun,
} from "./components/Icons";
import type { GlobalFilters, HealthResponse, PlatformFilter, TaxonomyOptions } from "./types";
import { CompareView } from "./views/CompareView";
import { FatigueView } from "./views/FatigueView";
import { LeaderboardView } from "./views/LeaderboardView";
import { PlatformsView } from "./views/PlatformsView";
import { ReportsView } from "./views/ReportsView";
import { SettingsView } from "./views/SettingsView";

type TabId = "leaderboard" | "reports" | "fatigue" | "platforms" | "compare" | "settings";

function shiftDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("om-theme") || localStorage.getItem("fm-theme");
    return saved ? saved === "dark" : true;
  });
  const [activeTab, setActiveTab] = useState<TabId>("leaderboard");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [options, setOptions] = useState<TaxonomyOptions | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [datePreset, setDatePreset] = useState<"7" | "14" | "30" | "60" | "90" | "custom">("30");
  const [filters, setFilters] = useState<GlobalFilters>({
    start_date: "",
    end_date: "",
    platform: "all",
    angle: "all",
    format: "all",
  });
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [selectedCreativeKey, setSelectedCreativeKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
      localStorage.setItem("om-theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("om-theme", "light");
    }
  }, [darkMode]);

  const loadMeta = useCallback(() => {
    setMetaError(null);
    Promise.all([api.health(), api.taxonomyOptions()])
      .then(([h, opts]) => {
        setHealth(h);
        setOptions(opts);
        const maxD = opts.date_bounds.max_date || h.date_bounds.max_date || "";
        const minD = opts.date_bounds.min_date || h.date_bounds.min_date || "";
        setFilters((prev) => {
          if (prev.start_date && prev.end_date) return prev;
          if (!maxD) return prev;
          const start30 = shiftDate(maxD, -29);
          return {
            ...prev,
            start_date: minD && start30 < minD ? minD : start30,
            end_date: maxD,
          };
        });
      })
      .catch((err) => {
        setMetaError(err instanceof Error ? err.message : "Failed to connect to Open Creative Analytics API");
      });
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, refreshTick]);

  const applyPreset = (preset: "7" | "14" | "30" | "60" | "90") => {
    setDatePreset(preset);
    const maxD = options?.date_bounds.max_date || health?.date_bounds.max_date;
    const minD = options?.date_bounds.min_date || health?.date_bounds.min_date;
    if (!maxD) return;
    const days = Number(preset);
    const start = shiftDate(maxD, -(days - 1));
    setFilters((prev) => ({
      ...prev,
      start_date: minD && start < minD ? minD : start,
      end_date: maxD,
    }));
  };

  const toggleCompare = (key: string) => {
    setCompareIds((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= 4) return prev;
      return [...prev, key];
    });
  };

  const triggerRefresh = () => setRefreshTick((t) => t + 1);

  const navItems: { id: TabId; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: "leaderboard", label: "Leaderboard", icon: <IconGrid className="w-4 h-4" /> },
    { id: "reports", label: "Angles & Reports", icon: <IconBarChart className="w-4 h-4" /> },
    { id: "fatigue", label: "Trends & Fatigue", icon: <IconFlame className="w-4 h-4" /> },
    { id: "platforms", label: "Meta vs TikTok", icon: <IconSplit className="w-4 h-4" /> },
    {
      id: "compare",
      label: "Compare",
      icon: <IconCompare className="w-4 h-4" />,
      badge: compareIds.length > 0 ? `${compareIds.length}` : undefined,
    },
    { id: "settings", label: "Settings & Connect", icon: <IconSettings className="w-4 h-4" /> },
  ];

  const isDemo = (health?.mode ?? "demo") === "demo";

  return (
    <div className="min-h-screen flex bg-zinc-50 dark:bg-transparent text-zinc-900 dark:text-zinc-100">
      {/* Left Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-zinc-200 dark:border-white/[0.07] bg-white dark:bg-[#0a0b12]/80 dark:backdrop-blur-xl px-3.5 py-4">
        <div className="px-2 pb-4 mb-3 border-b border-zinc-200 dark:border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 shrink-0 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white font-bold text-xs shadow-lg shadow-violet-500/25 ring-1 ring-white/15">
              OCA
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-900 dark:text-white leading-none">
                AI COMMERCE
              </div>
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mt-1 truncate max-w-[155px]">
                Open Creative Analytics
              </div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/25">
              $0/MO OPEN SOURCE
            </span>
            {isDemo && (
              <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/30">
                DEMO DATA
              </span>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                  active
                    ? "bg-gradient-to-r from-violet-500/20 to-indigo-500/10 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/30 shadow-sm"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-violet-600 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3.5 border-t border-zinc-200 dark:border-white/[0.07] space-y-2.5 px-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>Data Mode</span>
            <span
              className={`font-semibold tracking-wide ${
                isDemo ? "text-amber-500" : "text-emerald-500"
              }`}
            >
              {isDemo ? "DEMO DATA" : "LIVE"}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>Meta / TikTok</span>
            <span className="font-mono">
              {health?.integrations.meta ? "●" : "○"} / {health?.integrations.tiktok ? "●" : "○"}
            </span>
          </div>
          <a
            href="https://ai-commerce-community.up.railway.app"
            target="_blank"
            rel="noreferrer"
            className="mt-1 flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 hover:border-indigo-500/40 px-2.5 py-2 text-[11px] text-zinc-600 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition"
          >
            <span className="font-medium">AI Commerce Community</span>
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* DEMO DATA Banner */}
        {isDemo && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950 font-bold text-[10px] tracking-wider">
                DEMO DATA
              </span>
              <span className="text-amber-900 dark:text-amber-200">
                Showing 90-day seeded DTC dataset for <strong>{health?.brand_name || "Aurelia Studio"}</strong>. Connect your read-only Meta &amp; TikTok tokens to analyze live spend.
              </span>
            </div>
            <button
              onClick={() => setActiveTab("settings")}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold transition"
            >
              Connect Live Accounts →
            </button>
          </div>
        )}

        {/* Sticky Global Filter Header */}
        <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-white/[0.07] bg-white/90 dark:bg-[#06070c]/80 backdrop-blur-xl px-4 lg:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {/* Mobile Brand + Nav Switcher */}
              <div className="md:hidden flex items-center gap-2 shrink-0">
                <span className="w-6 h-6 rounded-md bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-white font-bold text-[10px] shadow-md shadow-violet-500/25 ring-1 ring-white/15">
                  OCA
                </span>
                <span className="text-xs font-bold uppercase tracking-wider">AI COMMERCE</span>
              </div>
              <select
                aria-label="Navigate view"
                value={activeTab}
                onChange={(e) => setActiveTab(e.target.value as TabId)}
                className="md:hidden rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold max-w-[160px]"
              >
                {navItems.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <h1 className="hidden md:block text-base font-semibold tracking-tight">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
              {isDemo && (
                <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  DEMO DATA
                </span>
              )}
            </div>

            {/* Global Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {activeTab !== "settings" && (
                <>
                  {/* Date Range Presets */}
                  <div className="inline-flex rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 p-0.5 text-[11px]">
                    {(["7", "14", "30", "60", "90"] as const).map((d) => (
                      <button
                        key={d}
                        onClick={() => applyPreset(d)}
                        className={`px-2 py-1 rounded-md font-medium transition ${
                          datePreset === d
                            ? "bg-indigo-600 text-white"
                            : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                        }`}
                      >
                        {d}D
                      </button>
                    ))}
                  </div>

                  {/* Custom Date Pickers */}
                  <div className="hidden xl:flex items-center gap-1 text-xs">
                    <input
                      type="date"
                      aria-label="Start date"
                      value={filters.start_date}
                      onChange={(e) => {
                        setDatePreset("custom");
                        setFilters((p) => ({ ...p, start_date: e.target.value }));
                      }}
                      className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[11px] font-mono"
                    />
                    <span className="text-zinc-500">→</span>
                    <input
                      type="date"
                      aria-label="End date"
                      value={filters.end_date}
                      onChange={(e) => {
                        setDatePreset("custom");
                        setFilters((p) => ({ ...p, end_date: e.target.value }));
                      }}
                      className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-[11px] font-mono"
                    />
                  </div>

                  {/* Platform Filter */}
                  {activeTab !== "platforms" && (
                    <select
                      aria-label="Filter by platform"
                      value={filters.platform}
                      onChange={(e) =>
                        setFilters((p) => ({ ...p, platform: e.target.value as PlatformFilter }))
                      }
                      className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                    >
                      <option value="all">All Platforms</option>
                      <option value="meta">Meta</option>
                      <option value="tiktok">TikTok</option>
                    </select>
                  )}

                  {/* Angle Filter */}
                  <select
                    aria-label="Filter by angle"
                    value={filters.angle}
                    onChange={(e) => setFilters((p) => ({ ...p, angle: e.target.value }))}
                    className="max-w-[150px] sm:max-w-[165px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">All Angles</option>
                    {(options?.angles || []).map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>

                  {/* Format Filter */}
                  <select
                    aria-label="Filter by format"
                    value={filters.format}
                    onChange={(e) => setFilters((p) => ({ ...p, format: e.target.value }))}
                    className="max-w-[135px] sm:max-w-[150px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">All Formats</option>
                    {(options?.formats || []).map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {/* Dark / Light Mode Toggle */}
              <button
                onClick={() => setDarkMode((d) => !d)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-xs font-medium transition"
                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                aria-label="Toggle color theme"
              >
                {darkMode ? <IconSun className="w-3.5 h-3.5" /> : <IconMoon className="w-3.5 h-3.5" />}
                <span className="hidden 2xl:inline">{darkMode ? "Light" : "Dark"}</span>
              </button>
            </div>
          </div>
        </header>

        {metaError && (
          <div className="mx-4 lg:mx-6 mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-3">
            <span>Unable to load workspace metadata: {metaError}</span>
            <button
              onClick={loadMeta}
              className="px-2.5 py-1 rounded-md border border-rose-500/40 hover:bg-rose-500/15 font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Active View */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {activeTab === "leaderboard" && (
            <LeaderboardView
              filters={filters}
              refreshTick={refreshTick}
              compareIds={compareIds}
              onToggleCompare={toggleCompare}
              onSelectCreative={(key) => setSelectedCreativeKey(key)}
              onGoCompare={() => setActiveTab("compare")}
            />
          )}
          {activeTab === "reports" && (
            <ReportsView
              filters={filters}
              refreshTick={refreshTick}
              adNameRegex={options?.ad_name_regex || ""}
              onTaxonomyChanged={triggerRefresh}
            />
          )}
          {activeTab === "fatigue" && (
            <FatigueView
              filters={filters}
              refreshTick={refreshTick}
              onSelectCreative={(key) => setSelectedCreativeKey(key)}
            />
          )}
          {activeTab === "platforms" && (
            <PlatformsView filters={filters} refreshTick={refreshTick} />
          )}
          {activeTab === "compare" && (
            <CompareView
              filters={filters}
              refreshTick={refreshTick}
              compareIds={compareIds}
              onSetCompareIds={setCompareIds}
              onSelectCreative={(key) => setSelectedCreativeKey(key)}
            />
          )}
          {activeTab === "settings" && <SettingsView onSettingsChanged={triggerRefresh} />}
        </main>

        {/* Global Footer CTA */}
        <footer className="border-t border-zinc-200 dark:border-zinc-800/80 px-4 lg:px-6 py-3 text-[11px] text-zinc-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-zinc-700 dark:text-zinc-300">Open Creative Analytics</strong> · Free Self-Hosted Creative Analytics
          </span>
          <a
            href="https://ai-commerce-community.up.railway.app"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Built by AI Commerce Community →
          </a>
        </footer>
      </div>

      {/* Creative Detail & Inline Taxonomy Editor Drawer */}
      <CreativeDetailDrawer
        creativeKey={selectedCreativeKey}
        filters={filters}
        options={options}
        onClose={() => setSelectedCreativeKey(null)}
        onTagsUpdated={triggerRefresh}
      />
    </div>
  );
};
export default App;
