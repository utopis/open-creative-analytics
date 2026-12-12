import type {
  BreakdownRow,
  CompareResponse,
  CreativeDetailResponse,
  CreativeRow,
  FatigueResponse,
  GlobalFilters,
  HealthResponse,
  OverviewResponse,
  PlatformSplitResponse,
  SettingsResponse,
  TaxonomyOptions,
} from "./types";

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === "all") continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const body = await resp.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      } else if (Array.isArray(body?.detail)) {
        detail = body.detail
          .map((item: { msg?: string; loc?: unknown[] }) => {
            const loc = Array.isArray(item?.loc) ? item.loc.slice(1).join(".") : "";
            return loc ? `${loc}: ${item?.msg ?? "invalid"}` : String(item?.msg ?? "invalid");
          })
          .join("; ");
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => fetchJson<HealthResponse>("/api/health"),

  taxonomyOptions: () => fetchJson<TaxonomyOptions>("/api/taxonomy/options"),

  overview: (filters: GlobalFilters) =>
    fetchJson<OverviewResponse>(
      `/api/overview${buildQuery({
        start_date: filters.start_date,
        end_date: filters.end_date,
        platform: filters.platform,
        angle: filters.angle,
        format: filters.format,
      })}`
    ),

  creatives: (
    filters: GlobalFilters,
    opts?: {
      sort_by?: string;
      sort_dir?: "asc" | "desc";
      search?: string;
      fatigue_status?: string;
    }
  ) =>
    fetchJson<{ creatives: CreativeRow[]; count: number; mode: string }>(
      `/api/creatives${buildQuery({
        start_date: filters.start_date,
        end_date: filters.end_date,
        platform: filters.platform,
        angle: filters.angle,
        format: filters.format,
        sort_by: opts?.sort_by,
        sort_dir: opts?.sort_dir,
        search: opts?.search,
        fatigue_status: opts?.fatigue_status,
      })}`
    ),

  creativesCsvUrl: (
    filters: GlobalFilters,
    opts?: { sort_by?: string; sort_dir?: "asc" | "desc"; search?: string; fatigue_status?: string }
  ) =>
    `/api/creatives/export.csv${buildQuery({
      start_date: filters.start_date,
      end_date: filters.end_date,
      platform: filters.platform,
      angle: filters.angle,
      format: filters.format,
      sort_by: opts?.sort_by,
      sort_dir: opts?.sort_dir,
      search: opts?.search,
      fatigue_status: opts?.fatigue_status,
    })}`,

  creativeDetail: (creativeKey: string, filters: Pick<GlobalFilters, "start_date" | "end_date">) =>
    fetchJson<CreativeDetailResponse>(
      `/api/creatives/${encodeURIComponent(creativeKey)}${buildQuery({
        start_date: filters.start_date,
        end_date: filters.end_date,
      })}`
    ),

  updateCreativeTags: (
    creativeKey: string,
    payload: {
      angle?: string;
      hook_type?: string;
      format?: string;
      creator?: string;
      landing_page?: string;
      notes?: string;
    }
  ) =>
    fetchJson<{ status: string; creative: CreativeRow }>(
      `/api/creatives/${encodeURIComponent(creativeKey)}/tags`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),

  breakdown: (dimension: string, filters: GlobalFilters) =>
    fetchJson<{ dimension: string; rows: BreakdownRow[]; count: number }>(
      `/api/breakdown${buildQuery({
        dimension,
        start_date: filters.start_date,
        end_date: filters.end_date,
        platform: filters.platform,
        angle: filters.angle,
        format: filters.format,
      })}`
    ),

  breakdownCsvUrl: (dimension: string, filters: GlobalFilters) =>
    `/api/breakdown/export.csv${buildQuery({
      dimension,
      start_date: filters.start_date,
      end_date: filters.end_date,
      platform: filters.platform,
      angle: filters.angle,
      format: filters.format,
    })}`,

  fatigue: (filters: GlobalFilters, includeAll = false) =>
    fetchJson<FatigueResponse>(
      `/api/fatigue${buildQuery({
        start_date: filters.start_date,
        end_date: filters.end_date,
        platform: filters.platform,
        angle: filters.angle,
        format: filters.format,
        include_all: includeAll ? "true" : undefined,
      })}`
    ),

  fatigueCsvUrl: (filters: GlobalFilters, includeAll = false) =>
    `/api/fatigue/export.csv${buildQuery({
      start_date: filters.start_date,
      end_date: filters.end_date,
      platform: filters.platform,
      angle: filters.angle,
      format: filters.format,
      include_all: includeAll ? "true" : undefined,
    })}`,

  platforms: (filters: GlobalFilters) =>
    fetchJson<PlatformSplitResponse>(
      `/api/platforms${buildQuery({
        start_date: filters.start_date,
        end_date: filters.end_date,
        angle: filters.angle,
        format: filters.format,
      })}`
    ),

  platformsCsvUrl: (filters: GlobalFilters) =>
    `/api/platforms/export.csv${buildQuery({
      start_date: filters.start_date,
      end_date: filters.end_date,
      angle: filters.angle,
      format: filters.format,
    })}`,

  compare: (ids: string[], filters: Pick<GlobalFilters, "start_date" | "end_date">) =>
    fetchJson<CompareResponse>(
      `/api/compare${buildQuery({
        ids: ids.join(","),
        start_date: filters.start_date,
        end_date: filters.end_date,
      })}`
    ),

  compareCsvUrl: (ids: string[], filters: Pick<GlobalFilters, "start_date" | "end_date">) =>
    `/api/compare/export.csv${buildQuery({
      ids: ids.join(","),
      start_date: filters.start_date,
      end_date: filters.end_date,
    })}`,

  previewParse: (pattern: string, sampleNames?: string[]) =>
    fetchJson<{
      pattern: string;
      previews: { ad_name: string; tags: Record<string, string>; matched_fields: number }[];
    }>("/api/taxonomy/parse-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pattern, sample_names: sampleNames }),
    }),

  autoTag: (pattern: string, overwriteManual: boolean) =>
    fetchJson<{ status: string; total_ads: number; tagged: number; skipped_manual: number }>(
      "/api/taxonomy/auto-tag",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pattern, overwrite_manual: overwriteManual }),
      }
    ),

  settings: () => fetchJson<SettingsResponse>("/api/settings"),

  saveSettings: (updates: Record<string, string | number>) =>
    fetchJson<SettingsResponse>("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    }),

  syncLive: () =>
    fetchJson<Record<string, unknown>>("/api/sync", {
      method: "POST",
    }),

  resetDemo: () =>
    fetchJson<Record<string, unknown>>("/api/demo/reset", {
      method: "POST",
    }),
};
