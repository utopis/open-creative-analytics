-- Staging model for Meta Marketing API ad-level daily insights.
-- Joins raw.meta_insights with raw.meta_ads metadata into a normalized creative schema.

CREATE OR REPLACE TABLE analytics.stg_meta_insights AS
SELECT
    'meta:' || i.ad_id AS creative_key,
    'meta' AS platform,
    i.ad_id,
    COALESCE(a.ad_name, i.ad_id) AS ad_name,
    COALESCE(a.adset_name, '') AS adset_name,
    COALESCE(a.campaign_name, '') AS campaign_name,
    COALESCE(a.creative_id, i.ad_id) AS creative_id,
    COALESCE(a.status, 'ACTIVE') AS status,
    COALESCE(a.thumbnail_url, '') AS thumbnail_url,
    COALESCE(a.preview_style, '') AS preview_style,
    COALESCE(a.video_duration_sec, 0.0) AS video_duration_sec,
    COALESCE(a.media_type, 'video') AS media_type,
    COALESCE(a.destination_url, '') AS destination_url,
    CAST(i.date AS DATE) AS date,
    CAST(COALESCE(i.spend, 0.0) AS DOUBLE) AS spend,
    CAST(COALESCE(i.impressions, 0) AS BIGINT) AS impressions,
    CAST(COALESCE(i.clicks, 0) AS BIGINT) AS clicks,
    CAST(COALESCE(i.purchases, 0) AS BIGINT) AS purchases,
    CAST(COALESCE(i.purchase_value, 0.0) AS DOUBLE) AS purchase_value,
    CAST(COALESCE(i.video_play_actions, 0) AS BIGINT) AS video_play_actions,
    CAST(COALESCE(i.video_3s_views, 0) AS BIGINT) AS video_3s_views,
    CAST(COALESCE(i.video_thruplays, 0) AS BIGINT) AS video_thruplays,
    CAST(COALESCE(i.video_p25_watched, 0) AS BIGINT) AS video_p25_watched,
    CAST(COALESCE(i.video_p50_watched, 0) AS BIGINT) AS video_p50_watched,
    CAST(COALESCE(i.video_p75_watched, 0) AS BIGINT) AS video_p75_watched,
    CAST(COALESCE(i.video_p100_watched, 0) AS BIGINT) AS video_p100_watched
FROM raw.meta_insights i
LEFT JOIN raw.meta_ads a
    ON i.ad_id = a.ad_id;
