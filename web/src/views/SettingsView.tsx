import React, { useEffect, useState } from "react";
import { api } from "../api";
import { IconCheck, IconRefresh } from "../components/Icons";
import type { SettingsResponse } from "../types";

interface Props {
  onSettingsChanged: () => void;
}

export const SettingsView: React.FC<Props> = ({ onSettingsChanged }) => {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const syncFormFromSettings = (res: SettingsResponse) => {
    setSettings(res);
    const next: Record<string, string> = {
      AD_NAME_REGEX: res.ad_name_regex,
      DATABASE_URL: res.database_url,
    };
    for (const integ of res.integrations) {
      for (const [k, v] of Object.entries(integ.fields)) {
        next[k] = String(v ?? "");
      }
    }
    setFormValues(next);
  };

  const loadSettings = () => {
    setLoading(true);
    api
      .settings()
      .then((res) => {
        syncFormFromSettings(res);
      })
      .catch((err) => {
        setMessage({
          type: "err",
          text: err instanceof Error ? err.message : "Failed to load settings",
        });
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(formValues)) {
        if (k === "META_LOOKBACK_DAYS" || k === "TIKTOK_LOOKBACK_DAYS") {
          const parsed = Number(v);
          if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
            throw new Error(`${k} must be an integer between 1 and 365.`);
          }
          payload[k] = parsed;
        } else if (k === "ALERT_MIN_SPEND") {
          const parsed = Number(v);
          if (Number.isNaN(parsed) || parsed < 0) {
            throw new Error("ALERT_MIN_SPEND must be a non-negative number.");
          }
          payload[k] = parsed;
        } else {
          payload[k] = v;
        }
      }
      const updated = await api.saveSettings(payload);
      syncFormFromSettings(updated);
      setMessage({
        type: "ok",
        text: "Saved credentials & settings to local .env (secrets masked on read).",
      });
      onSettingsChanged();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Failed to save" });
    } finally {
      setSaving(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setMessage(null);
    try {
      await api.syncLive();
      setMessage({ type: "ok", text: "Live Meta/TikTok sync completed and SQL models rebuilt." });
      onSettingsChanged();
      loadSettings();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Sync failed" });
    } finally {
      setSyncing(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setMessage(null);
    try {
      await api.resetDemo();
      setMessage({ type: "ok", text: "Demo dataset reset to clean 90-day Aurelle Jewelry seed." });
      onSettingsChanged();
      loadSettings();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Reset failed" });
    } finally {
      setResetting(false);
    }
  };

  const anyConfigured = settings?.integrations.some((i) => (i.id === "meta" || i.id === "tiktok") && i.configured);

  if (loading && !settings) {
    return <div className="py-16 text-center text-sm text-zinc-500">Loading integration settings...</div>;
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Status Banner */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">Integrations & Data Connections</h2>
            <span
              className={`px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                settings?.mode === "live"
                  ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30"
              }`}
            >
              {settings?.mode === "live" ? "LIVE MODE" : "DEMO DATA MODE"}
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Read-only ad account tokens are saved strictly to your local <code>.env</code> file. Zero data leaves your machine.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing || !anyConfigured}
            title={!anyConfigured ? "Configure Meta or TikTok keys first" : "Pull latest ad insights"}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <IconRefresh className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Live Data"}
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium"
          >
            {resetting ? "Resetting..." : "Reset Demo Seed"}
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-lg px-4 py-3 text-xs font-medium border ${
            message.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {(settings?.integrations || []).map((integ) => (
          <div
            key={integ.id}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{integ.name}</h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                  integ.configured
                    ? "bg-emerald-500/15 text-emerald-500 border border-emerald-500/30"
                    : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500"
                }`}
              >
                {integ.configured && <IconCheck className="w-3 h-3" />}
                {integ.configured ? "Configured" : "Not Connected"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.keys(integ.fields).map((fieldKey) => {
                const isSecret = fieldKey.includes("TOKEN") || fieldKey.includes("WEBHOOK");
                const isNumeric = fieldKey.endsWith("_DAYS") || fieldKey === "ALERT_MIN_SPEND";
                return (
                  <div key={fieldKey}>
                    <label className="block text-[11px] font-mono text-zinc-500 mb-1">{fieldKey}</label>
                    <input
                      type={isNumeric ? "number" : "text"}
                      min={fieldKey.endsWith("_DAYS") ? 1 : fieldKey === "ALERT_MIN_SPEND" ? 0 : undefined}
                      max={fieldKey.endsWith("_DAYS") ? 365 : undefined}
                      value={formValues[fieldKey] ?? ""}
                      onChange={(e) => setFormValues((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                      placeholder={isSecret ? "Paste secret token (masked on read)" : ""}
                      className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                );
              })}
            </div>

            <details className="text-xs text-zinc-500">
              <summary className="cursor-pointer font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
                How to get these credentials
              </summary>
              <ol className="list-decimal list-inside space-y-1 mt-2 pl-1 text-zinc-600 dark:text-zinc-400">
                {integ.guide.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </details>
          </div>
        ))}

        {/* Database & Auto-Tagging Settings */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-3">
          <h3 className="text-sm font-semibold">Storage & Taxonomy Configuration</h3>
          <div>
            <label className="block text-[11px] font-mono text-zinc-500 mb-1">AD_NAME_REGEX</label>
            <input
              type="text"
              value={formValues.AD_NAME_REGEX ?? ""}
              onChange={(e) => setFormValues((prev) => ({ ...prev, AD_NAME_REGEX: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-mono text-zinc-500 mb-1">DATABASE_URL</label>
            <input
              type="text"
              value={formValues.DATABASE_URL ?? ""}
              onChange={(e) => setFormValues((prev) => ({ ...prev, DATABASE_URL: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs font-mono"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Defaults to local DuckDB (<code>duckdb:///./data/app.duckdb</code>). Documented for Postgres migration in <code>.env.example</code>.
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? "Saving to .env..." : "Save Configuration to .env"}
          </button>
        </div>
      </form>
    </div>
  );
};
