-- Account-wide fatigue curve by ad age (day_number 1..60).
-- Shows how blended CTR, Hook Rate, Hold Rate, CPA, and ROAS evolve as creatives age.

CREATE OR REPLACE TABLE analytics.fatigue_curve AS
SELECT
    day_number,
    COUNT(DISTINCT creative_key) AS active_creatives,
    SUM(spend) AS spend,
    SUM(impressions) AS impressions,
    SUM(clicks) AS clicks,
    SUM(purchases) AS purchases,
    SUM(purchase_value) AS purchase_value,
    CAST(SUM(CASE WHEN media_type = 'video' THEN video_3s_views ELSE 0 END) AS DOUBLE)
        / NULLIF(SUM(CASE WHEN media_type = 'video' THEN impressions ELSE 0 END), 0) AS hook_rate,
    CAST(SUM(CASE WHEN media_type = 'video' THEN video_thruplays ELSE 0 END) AS DOUBLE)
        / NULLIF(SUM(CASE WHEN media_type = 'video' THEN video_3s_views ELSE 0 END), 0) AS hold_rate,
    CAST(SUM(clicks) AS DOUBLE) / NULLIF(SUM(impressions), 0) AS ctr,
    SUM(spend) / NULLIF(SUM(purchases), 0) AS cpa,
    SUM(purchase_value) / NULLIF(SUM(spend), 0) AS roas
FROM analytics.creative_daily
WHERE day_number <= 60
GROUP BY day_number
ORDER BY day_number ASC;
