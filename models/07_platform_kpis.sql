-- Platform split KPIs comparing Meta vs TikTok performance.

CREATE OR REPLACE TABLE analytics.platform_kpis AS
WITH base AS (
    SELECT
        platform,
        COUNT(DISTINCT creative_key) AS creative_count,
        SUM(spend) AS spend,
        SUM(impressions) AS impressions,
        SUM(clicks) AS clicks,
        SUM(purchases) AS purchases,
        SUM(purchase_value) AS purchase_value,
        SUM(CASE WHEN media_type = 'video' THEN impressions ELSE 0 END) AS video_impressions,
        SUM(CASE WHEN media_type = 'video' THEN video_3s_views ELSE 0 END) AS video_3s_views,
        SUM(CASE WHEN media_type = 'video' THEN video_thruplays ELSE 0 END) AS video_thruplays
    FROM analytics.creative_daily
    GROUP BY platform
)
SELECT
    platform,
    creative_count,
    spend,
    impressions,
    clicks,
    purchases,
    purchase_value,
    CAST(video_3s_views AS DOUBLE) / NULLIF(video_impressions, 0) AS hook_rate,
    CAST(video_thruplays AS DOUBLE) / NULLIF(video_3s_views, 0) AS hold_rate,
    CAST(clicks AS DOUBLE) / NULLIF(impressions, 0) AS ctr,
    spend / NULLIF(clicks, 0) AS cpc,
    (spend / NULLIF(impressions, 0)) * 1000.0 AS cpm,
    spend / NULLIF(purchases, 0) AS cpa,
    purchase_value / NULLIF(spend, 0) AS roas,
    purchase_value / NULLIF(purchases, 0) AS aov,
    spend / NULLIF(SUM(spend) OVER (), 0) AS spend_share
FROM base
ORDER BY spend DESC;
