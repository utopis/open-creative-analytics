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
    { id: "leaderboard", label: "Leaderboard", icon: <IconGrid className="w-3.5 h-3.5" /> },
    { id: "reports", label: "Angles & Reports", icon: <IconBarChart className="w-3.5 h-3.5" /> },
    { id: "fatigue", label: "Trends & Fatigue", icon: <IconFlame className="w-3.5 h-3.5" /> },
    { id: "platforms", label: "Meta vs TikTok", icon: <IconSplit className="w-3.5 h-3.5" /> },
    {
      id: "compare",
      label: "Compare",
      icon: <IconCompare className="w-3.5 h-3.5" />,
      badge: compareIds.length > 0 ? `${compareIds.length}` : undefined,
    },
    { id: "settings", label: "Settings", icon: <IconSettings className="w-3.5 h-3.5" /> },
  ];

  const isDemo = (health?.mode ?? "demo") === "demo";

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fb] dark:bg-[#0b0c10] text-zinc-900 dark:text-zinc-100">
      {/* Sleek Sticky Top Horizontal Navigation Bar — Full-Width Studio Layout */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-[#232632] bg-white/95 dark:bg-[#0b0c10]/95 backdrop-blur-md">
        <div className="max-w-[1680px] mx-auto px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: OCA Rose-Cobalt Brand Mark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("leaderboard")}
              className="flex items-center gap-2.5 text-left group"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#f43f5e] to-[#3b82f6] flex items-center justify-center text-white font-bold text-xs tracking-tight ring-1 ring-white/15">
                OCA
              </div>
              <div className="leading-tight">
                <div className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-white group-hover:text-[#f43f5e] transition-colors">
                  Open Creative Analytics
                </div>
                <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                  <span>{health?.integrations.meta ? "● Meta" : "○ Meta"}</span>
                  <span>·</span>
                  <span>{health?.integrations.tiktok ? "● TikTok" : "○ TikTok"}</span>
                </div>
              </div>
            </button>
          </div>

          {/* Center: Horizontal Navigation Tabs */}
          <nav className="hidden lg:flex items-center gap-1 bg-zinc-100 dark:bg-[#13151c] border border-zinc-200 dark:border-[#232632] rounded-lg p-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all ${
                    active
                      ? "bg-[#f43f5e] text-white shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/[0.04]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`px-1.5 py-0.2 text-[10px] font-mono font-semibold rounded-full ${
                        active ? "bg-white/20 text-white" : "bg-[#3b82f6] text-white"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Mode Badge, Community Link, Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-mono font-semibold uppercase tracking-wider border ${
                isDemo
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                  : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${isDemo ? "bg-amber-400" : "bg-emerald-400"}`}
              />
              {isDemo ? "Demo" : "Live"}
            </span>

            <a
              href="https://ai-commerce-community.up.railway.app"
              target="_blank"
              rel="noreferrer"
              className="hidden xl:inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#13151c] hover:border-[#3b82f6]/60 px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-[#3b82f6] transition"
            >
              <span>AI Commerce</span>
              <span aria-hidden="true">→</span>
            </a>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#13151c] hover:border-[#f43f5e]/50 text-zinc-600 dark:text-zinc-300 hover:text-[#f43f5e] transition"
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle color theme"
            >
              {darkMode ? <IconSun className="w-3.5 h-3.5" /> : <IconMoon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Horizontal Nav Strip */}
        <div className="lg:hidden border-t border-zinc-200 dark:border-[#232632] px-4 py-1.5 flex items-center gap-1 overflow-x-auto bg-zinc-50/80 dark:bg-[#13151c]/80">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? "bg-[#f43f5e] text-white"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge && (
                  <span className="px-1.5 text-[10px] font-mono rounded-full bg-[#3b82f6] text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Compact Studio Filter Ribbon */}
      {activeTab !== "settings" && (
        <div className="border-b border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#13151c]">
          <div className="max-w-[1680px] mx-auto px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Active View Title + Demo Connect Pill */}
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
              {isDemo && (
                <button
                  type="button"
                  onClick={() => setActiveTab("settings")}
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#f43f5e]/10 text-[#f43f5e] border border-[#f43f5e]/25 hover:bg-[#f43f5e]/20 transition"
                >
                  <span>Sample: {health?.brand_name || "Aurelle Jewelry"}</span>
                  <span className="font-semibold">Connect Live →</span>
                </button>
              )}
            </div>

            {/* Right: Date Presets & Taxonomy Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-zinc-200 dark:border-[#232632] bg-zinc-50 dark:bg-[#0b0c10] p-0.5 text-[11px]">
                {(["7", "14", "30", "60", "90"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => applyPreset(d)}
                    className={`px-2 py-1 rounded font-medium tabular-nums transition ${
                      datePreset === d
                        ? "bg-[#3b82f6] text-white"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    {d}D
                  </button>
                ))}
              </div>

              <div className="hidden xl:flex items-center gap-1 text-xs">
                <input
                  type="date"
                  aria-label="Start date"
                  value={filters.start_date}
                  onChange={(e) => {
                    setDatePreset("custom");
                    setFilters((p) => ({ ...p, start_date: e.target.value }));
                  }}
                  className="rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#0b0c10] px-2 py-1 text-[11px] font-mono"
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
                  className="rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#0b0c10] px-2 py-1 text-[11px] font-mono"
                />
              </div>

              {activeTab !== "platforms" && (
                <select
                  aria-label="Filter by platform"
                  value={filters.platform}
                  onChange={(e) =>
                    setFilters((p) => ({ ...p, platform: e.target.value as PlatformFilter }))
                  }
                  className="rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#0b0c10] px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All Platforms</option>
                  <option value="meta">Meta</option>
                  <option value="tiktok">TikTok</option>
                </select>
              )}

              <select
                aria-label="Filter by angle"
                value={filters.angle}
                onChange={(e) => setFilters((p) => ({ ...p, angle: e.target.value }))}
                className="max-w-[150px] sm:max-w-[165px] rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#0b0c10] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Angles</option>
                {(options?.angles || []).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by format"
                value={filters.format}
                onChange={(e) => setFilters((p) => ({ ...p, format: e.target.value }))}
                className="max-w-[135px] sm:max-w-[150px] rounded-md border border-zinc-200 dark:border-[#232632] bg-white dark:bg-[#0b0c10] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All Formats</option>
                {(options?.formats || []).map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {metaError && (
        <div className="max-w-[1680px] w-full mx-auto px-4 lg:px-6 mt-4">
          <div className="rounded-lg border border-[#f43f5e]/40 bg-[#f43f5e]/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>Unable to load workspace metadata: {metaError}</span>
            <button
              type="button"
              onClick={loadMeta}
              className="px-2.5 py-1 rounded-md border border-[#f43f5e]/40 hover:bg-[#f43f5e]/20 font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Full-Width Studio Canvas */}
      <main className="flex-1 p-4 lg:p-6 max-w-[1680px] w-full mx-auto">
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

      {/* Studio Footer */}
      <footer className="border-t border-zinc-200 dark:border-[#232632] px-4 lg:px-6 py-3 text-[11px] text-zinc-500">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-zinc-700 dark:text-zinc-300">Open Creative Analytics</strong> · Studio Graphite · $0/mo Self-Hosted
          </span>
          <a
            href="https://ai-commerce-community.up.railway.app"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[#f43f5e] hover:text-[#3b82f6] transition-colors"
          >
            Built by AI Commerce Community →
          </a>
        </div>
      </footer>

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
