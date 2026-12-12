-- Unified daily creative performance table across Meta & TikTok, enriched with taxonomy tags
-- and per-creative age numbering (day_number = 1..N active days).

CREATE OR REPLACE TABLE analytics.creative_daily AS
WITH unioned AS (
    SELECT * FROM analytics.stg_meta_insights
    UNION ALL
    SELECT * FROM analytics.stg_tiktok_insights
),
with_age AS (
    SELECT
        u.*,
        ROW_NUMBER() OVER (PARTITION BY u.creative_key ORDER BY u.date ASC) AS day_number,
        ROW_NUMBER() OVER (PARTITION BY u.creative_key ORDER BY u.date DESC) AS rev_day_number,
        MIN(u.date) OVER (PARTITION BY u.creative_key) AS first_active_date,
        MAX(u.date) OVER (PARTITION BY u.creative_key) AS last_active_date,
        COUNT(*) OVER (PARTITION BY u.creative_key) AS total_active_days
    FROM unioned u
)
SELECT
    w.creative_key,
    w.platform,
    w.ad_id,
    w.ad_name,
    w.adset_name,
    w.campaign_name,
    w.creative_id,
    w.status,
    w.thumbnail_url,
    w.preview_style,
    w.video_duration_sec,
    w.media_type,
    w.destination_url,
    COALESCE(NULLIF(t.angle, ''), 'Untagged') AS angle,
    COALESCE(NULLIF(t.hook_type, ''), 'Untagged') AS hook_type,
    COALESCE(NULLIF(t.format, ''), 'Untagged') AS format,
    COALESCE(NULLIF(t.creator, ''), 'Untagged') AS creator,
    COALESCE(NULLIF(t.landing_page, ''), 'Untagged') AS landing_page,
    COALESCE(t.notes, '') AS notes,
    COALESCE(t.is_manual_override, FALSE) AS is_manual_override,
    w.date,
    w.day_number,
    w.rev_day_number,
    w.first_active_date,
    w.last_active_date,
    w.total_active_days,
    w.spend,
    w.impressions,
    w.clicks,
    w.purchases,
    w.purchase_value,
    w.video_play_actions,
    w.video_3s_views,
    w.video_thruplays,
    w.video_p25_watched,
    w.video_p50_watched,
    w.video_p75_watched,
    w.video_p100_watched,
    -- Daily computed KPIs
    CASE
        WHEN w.media_type = 'video' THEN CAST(w.video_3s_views AS DOUBLE) / NULLIF(w.impressions, 0)
        ELSE NULL
    END AS hook_rate,
    CASE
        WHEN w.media_type = 'video' THEN CAST(w.video_thruplays AS DOUBLE) / NULLIF(w.video_3s_views, 0)
        ELSE NULL
    END AS hold_rate,
    CAST(w.clicks AS DOUBLE) / NULLIF(w.impressions, 0) AS ctr,
    w.spend / NULLIF(w.clicks, 0) AS cpc,
    (w.spend / NULLIF(w.impressions, 0)) * 1000.0 AS cpm,
    w.spend / NULLIF(w.purchases, 0) AS cpa,
    w.purchase_value / NULLIF(w.spend, 0) AS roas,
    w.purchase_value / NULLIF(w.purchases, 0) AS aov
FROM with_age w
LEFT JOIN creative_tags t
    ON w.creative_key = t.creative_key;
