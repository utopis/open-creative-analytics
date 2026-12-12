-- Lifetime creative KPIs + fatigue decay metrics (first 7 active days vs last 7 active days).

CREATE OR REPLACE TABLE analytics.creative_kpis AS
WITH agg AS (
    SELECT
        creative_key,
        ANY_VALUE(platform) AS platform,
        ANY_VALUE(ad_id) AS ad_id,
        ANY_VALUE(ad_name) AS ad_name,
        ANY_VALUE(adset_name) AS adset_name,
        ANY_VALUE(campaign_name) AS campaign_name,
        ANY_VALUE(creative_id) AS creative_id,
        ANY_VALUE(status) AS status,
        ANY_VALUE(thumbnail_url) AS thumbnail_url,
        ANY_VALUE(preview_style) AS preview_style,
        ANY_VALUE(video_duration_sec) AS video_duration_sec,
        ANY_VALUE(media_type) AS media_type,
        ANY_VALUE(destination_url) AS destination_url,
        ANY_VALUE(angle) AS angle,
        ANY_VALUE(hook_type) AS hook_type,
        ANY_VALUE(format) AS format,
        ANY_VALUE(creator) AS creator,
        ANY_VALUE(landing_page) AS landing_page,
        ANY_VALUE(notes) AS notes,
        ANY_VALUE(is_manual_override) AS is_manual_override,
        MIN(date) AS first_active_date,
        MAX(date) AS last_active_date,
        COUNT(*) AS active_days,
        SUM(spend) AS spend,
        SUM(impressions) AS impressions,
        SUM(clicks) AS clicks,
        SUM(purchases) AS purchases,
        SUM(purchase_value) AS purchase_value,
        SUM(video_play_actions) AS video_play_actions,
        SUM(video_3s_views) AS video_3s_views,
        SUM(video_thruplays) AS video_thruplays,
        SUM(video_p25_watched) AS video_p25_watched,
        SUM(video_p50_watched) AS video_p50_watched,
        SUM(video_p75_watched) AS video_p75_watched,
        SUM(video_p100_watched) AS video_p100_watched,
        -- First 7 active days metrics
        SUM(CASE WHEN day_number <= 7 THEN clicks ELSE 0 END) AS first_7d_clicks,
        SUM(CASE WHEN day_number <= 7 THEN impressions ELSE 0 END) AS first_7d_impressions,
        SUM(CASE WHEN day_number <= 7 THEN video_3s_views ELSE 0 END) AS first_7d_3s_views,
        SUM(CASE WHEN day_number <= 7 THEN spend ELSE 0.0 END) AS first_7d_spend,
        SUM(CASE WHEN day_number <= 7 THEN purchases ELSE 0 END) AS first_7d_purchases,
        -- Last 7 active days metrics
        SUM(CASE WHEN rev_day_number <= 7 THEN clicks ELSE 0 END) AS last_7d_clicks,
        SUM(CASE WHEN rev_day_number <= 7 THEN impressions ELSE 0 END) AS last_7d_impressions,
        SUM(CASE WHEN rev_day_number <= 7 THEN video_3s_views ELSE 0 END) AS last_7d_3s_views,
        SUM(CASE WHEN rev_day_number <= 7 THEN spend ELSE 0.0 END) AS last_7d_spend,
        SUM(CASE WHEN rev_day_number <= 7 THEN purchases ELSE 0 END) AS last_7d_purchases
    FROM analytics.creative_daily
    GROUP BY creative_key
),
rates AS (
    SELECT
        a.*,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_3s_views AS DOUBLE) / NULLIF(a.impressions, 0)
            ELSE NULL END AS hook_rate,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_thruplays AS DOUBLE) / NULLIF(a.video_3s_views, 0)
            ELSE NULL END AS hold_rate,
        CAST(a.clicks AS DOUBLE) / NULLIF(a.impressions, 0) AS ctr,
        a.spend / NULLIF(a.clicks, 0) AS cpc,
        (a.spend / NULLIF(a.impressions, 0)) * 1000.0 AS cpm,
        a.spend / NULLIF(a.purchases, 0) AS cpa,
        a.purchase_value / NULLIF(a.spend, 0) AS roas,
        a.purchase_value / NULLIF(a.purchases, 0) AS aov,
        a.spend / NULLIF(SUM(a.spend) OVER (), 0) AS spend_share,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_p25_watched AS DOUBLE) / NULLIF(a.video_play_actions, 0)
            ELSE NULL END AS video_p25_rate,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_p50_watched AS DOUBLE) / NULLIF(a.video_play_actions, 0)
            ELSE NULL END AS video_p50_rate,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_p75_watched AS DOUBLE) / NULLIF(a.video_play_actions, 0)
            ELSE NULL END AS video_p75_rate,
        CASE WHEN a.media_type = 'video'
            THEN CAST(a.video_p100_watched AS DOUBLE) / NULLIF(a.video_play_actions, 0)
            ELSE NULL END AS video_p100_rate,
        -- Fatigue comparison windows (valid when active_days >= 14)
        CASE WHEN a.active_days >= 14
            THEN CAST(a.first_7d_clicks AS DOUBLE) / NULLIF(a.first_7d_impressions, 0)
            ELSE NULL END AS first_7d_ctr,
        CASE WHEN a.active_days >= 14
            THEN CAST(a.last_7d_clicks AS DOUBLE) / NULLIF(a.last_7d_impressions, 0)
            ELSE NULL END AS last_7d_ctr,
        CASE WHEN a.active_days >= 14 AND a.media_type = 'video'
            THEN CAST(a.first_7d_3s_views AS DOUBLE) / NULLIF(a.first_7d_impressions, 0)
            ELSE NULL END AS first_7d_hook_rate,
        CASE WHEN a.active_days >= 14 AND a.media_type = 'video'
            THEN CAST(a.last_7d_3s_views AS DOUBLE) / NULLIF(a.last_7d_impressions, 0)
            ELSE NULL END AS last_7d_hook_rate,
        CASE WHEN a.active_days >= 14
            THEN a.first_7d_spend / NULLIF(a.first_7d_purchases, 0)
            ELSE NULL END AS first_7d_cpa,
        CASE WHEN a.active_days >= 14
            THEN a.last_7d_spend / NULLIF(a.last_7d_purchases, 0)
            ELSE NULL END AS last_7d_cpa
    FROM agg a
),
with_decay AS (
    SELECT
        r.*,
        (r.first_7d_ctr - r.last_7d_ctr) / NULLIF(r.first_7d_ctr, 0) AS ctr_decay_pct,
        (r.first_7d_hook_rate - r.last_7d_hook_rate) / NULLIF(r.first_7d_hook_rate, 0) AS hook_decay_pct,
        (r.last_7d_cpa - r.first_7d_cpa) / NULLIF(r.first_7d_cpa, 0) AS cpa_change_pct
    FROM rates r
)
SELECT
    d.*,
    CASE
        WHEN d.active_days < 14 THEN 'insufficient_data'
        WHEN COALESCE(d.ctr_decay_pct, 0) >= 0.25 OR COALESCE(d.hook_decay_pct, 0) >= 0.22 THEN 'fatigued'
        WHEN COALESCE(d.ctr_decay_pct, 0) >= 0.12 OR COALESCE(d.hook_decay_pct, 0) >= 0.12 THEN 'watch'
        ELSE 'healthy'
    END AS fatigue_status
FROM with_decay d;
