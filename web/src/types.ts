export type PlatformFilter = "all" | "meta" | "tiktok";

export interface GlobalFilters {
  start_date: string;
  end_date: string;
  platform: PlatformFilter;
  angle: string;
  format: string;
}

export interface HealthResponse {
  status: string;
  mode: "demo" | "live";
  brand_name: string;
  last_synced_at: string | null;
  creatives_count: number;
  date_bounds: {
    min_date: string | null;
    max_date: string | null;
  };
  integrations: {
    meta: boolean;
    tiktok: boolean;
    slack: boolean;
  };
}

export interface OverviewSummary {
  total_spend: number;
  total_revenue: number;
  purchases: number;
  impressions: number;
  clicks: number;
  active_creatives: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
  aov: number | null;
  fatigued_count: number;
  watch_count: number;
  healthy_count: number;
  insufficient_data_count: number;
}

export interface DailyPoint {
  date: string;
  day_number?: number;
  spend: number;
  purchase_value: number;
  purchases: number;
  impressions: number;
  clicks: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpc?: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
  aov?: number | null;
}

export interface OverviewResponse {
  mode: "demo" | "live";
  summary: OverviewSummary;
  daily_trend: DailyPoint[];
  date_bounds: {
    min_date: string | null;
    max_date: string | null;
  };
}

export interface CreativePreview {
  hook_overlay?: string;
  accent_from?: string;
  accent_to?: string;
  aspect?: string;
  media_type?: string;
  duration_sec?: number;
}

export interface CreativeRow {
  creative_key: string;
  platform: "meta" | "tiktok";
  ad_id: string;
  ad_name: string;
  adset_name: string;
  campaign_name: string;
  creative_id: string;
  status: string;
  thumbnail_url: string;
  preview_style: string;
  preview: CreativePreview;
  video_duration_sec: number;
  media_type: "video" | "image" | "carousel";
  destination_url: string;
  angle: string;
  hook_type: string;
  format: string;
  creator: string;
  landing_page: string;
  notes: string;
  is_manual_override: boolean;
  active_days: number;
  first_active_date: string;
  last_active_date: string;
  spend: number;
  spend_share: number | null;
  impressions: number;
  clicks: number;
  purchases: number;
  purchase_value: number;
  video_play_actions: number;
  video_3s_views: number;
  video_thruplays: number;
  video_p25_watched: number;
  video_p50_watched: number;
  video_p75_watched: number;
  video_p100_watched: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
  aov: number | null;
  video_p25_rate: number | null;
  video_p50_rate: number | null;
  video_p75_rate: number | null;
  video_p100_rate: number | null;
  first_7d_ctr: number | null;
  last_7d_ctr: number | null;
  ctr_decay_pct: number | null;
  first_7d_hook_rate: number | null;
  last_7d_hook_rate: number | null;
  hook_decay_pct: number | null;
  first_7d_cpa: number | null;
  last_7d_cpa: number | null;
  cpa_change_pct: number | null;
  fatigue_status: "healthy" | "watch" | "fatigued" | "insufficient_data";
  recommendation: string;
}

export interface CreativeDetailResponse {
  creative: CreativeRow;
  daily: DailyPoint[];
  retention_funnel: {
    stage: string;
    count: number;
    pct: number;
  }[];
}

export interface BreakdownRow {
  group_name: string;
  creative_count: number;
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  purchase_value: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
  aov: number | null;
  spend_share: number | null;
}

export interface FatigueCurvePoint {
  day_number: number;
  active_creatives: number;
  spend: number;
  hook_rate: number | null;
  hold_rate: number | null;
  ctr: number | null;
  cpa: number | null;
  roas: number | null;
}

export interface FatigueResponse {
  alerts: CreativeRow[];
  fatigue_curve: FatigueCurvePoint[];
  counts: {
    fatigued: number;
    watch: number;
    healthy: number;
    insufficient_data: number;
  };
}

export interface PlatformSplitResponse {
  platforms: BreakdownRow[];
  daily_comparison: {
    date: string;
    meta_spend: number;
    tiktok_spend: number;
    meta_roas: number | null;
    tiktok_roas: number | null;
    meta_cpa: number | null;
    tiktok_cpa: number | null;
    meta_hook_rate: number | null;
    tiktok_hook_rate: number | null;
    meta_ctr: number | null;
    tiktok_ctr: number | null;
  }[];
  format_matrix: {
    platform: string;
    format: string;
    creative_count: number;
    spend: number;
    purchase_value: number;
    purchases: number;
    cpa: number | null;
    roas: number | null;
    hook_rate: number | null;
    hold_rate: number | null;
    ctr: number | null;
  }[];
}

export interface CompareResponse {
  creatives: CreativeRow[];
  daily_series: Record<string, string | number | null>[];
  age_series: Record<string, string | number | null>[];
  retention_comparison: Record<string, string | number | null>[];
}

export interface TaxonomyOptions {
  platforms: string[];
  angles: string[];
  hook_types: string[];
  formats: string[];
  creators: string[];
  landing_pages: string[];
  statuses: string[];
  ad_name_regex: string;
  date_bounds: {
    min_date: string | null;
    max_date: string | null;
  };
}

export interface IntegrationInfo {
  id: string;
  name: string;
  configured: boolean;
  fields: Record<string, string | number>;
  guide: string[];
}

export interface SettingsResponse {
  mode: "demo" | "live";
  last_synced_at: string | null;
  integrations: IntegrationInfo[];
  database_url: string;
  ad_name_regex: string;
}
