"""Deterministic 90-day demo dataset generator for Aurelle Jewelry (DTC Jewelry & Beauty).

Run directly with: python -m app.seed
"""

from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from datetime import UTC, date, datetime, timedelta

from app.config import DEFAULT_AD_NAME_REGEX
from app.db import Database, get_db
from app.models_runner import run_sql_models
from app.parser import auto_tag_creatives

DEMO_BRAND_NAME = "Aurelle Jewelry"
DEMO_SEED = 42

# Real ad creative thumbnails from the shared demo pack (served from web/public/creatives).
_THUMB_IDS: list[str] = json.loads((Path(__file__).resolve().parent / "data_creative_ids.json").read_text())


def _thumb_for(index: int) -> str:
    return "/creatives/" + _THUMB_IDS[(index * 5) % len(_THUMB_IDS)] + ".webp"


@dataclass(frozen=True)
class CreativeSpec:
    platform: str  # "meta" | "tiktok"
    ad_id: str
    angle: str
    hook_type: str
    format: str
    creator: str
    landing_page: str
    version: str
    media_type: str  # "video" | "image" | "carousel"
    duration_sec: float
    campaign_name: str
    adset_name: str
    status: str
    start_offset: int  # days after window start (0..84)
    active_length: int  # days active
    base_daily_spend: float
    base_cpm: float
    base_hook_rate: float  # 0 for static
    base_hold_rate: float  # 0 for static
    base_ctr: float
    base_cvr: float  # purchase / click
    base_aov: float
    decay_rate: float  # daily fatigue multiplier (0.001 = healthy, 0.015 = heavy fatigue)
    scale_slope: float  # spend growth trend
    hook_overlay: str
    accent_from: str
    accent_to: str
    aspect: str = "9:16"

    @property
    def ad_name(self) -> str:
        return f"{self.angle}|{self.hook_type}|{self.format}|{self.creator}|{self.landing_page}|{self.version}"


CREATIVE_SPECS: list[CreativeSpec] = [
    # --- META: Scale Winners (Healthy) ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041201",
        angle="Tarnish-Proof Everyday",
        hook_type="Visual Stop / ASMR",
        format="UGC",
        creator="Maya R.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V3",
        media_type="video",
        duration_sec=28.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Broad_Women_24-48_Jewelry",
        status="ACTIVE",
        start_offset=0,
        active_length=90,
        base_daily_spend=560.0,
        base_cpm=22.5,
        base_hook_rate=0.43,
        base_hold_rate=0.39,
        base_ctr=0.0255,
        base_cvr=0.048,
        base_aov=98.0,
        decay_rate=0.0011,
        scale_slope=0.006,
        hook_overlay="I wore this $68 bracelet in the ocean for 30 days...",
        accent_from="#f59e0b",
        accent_to="#92400e",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041202",
        angle="Dermatologist Glow",
        hook_type="Founder Story",
        format="Founder",
        creator="Founder (Claire)",
        landing_page="/products/luminous-barrier-serum",
        version="V2",
        media_type="video",
        duration_sec=42.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Broad_Skincare_25-54",
        status="ACTIVE",
        start_offset=4,
        active_length=86,
        base_daily_spend=490.0,
        base_cpm=24.8,
        base_hook_rate=0.37,
        base_hold_rate=0.44,
        base_ctr=0.0225,
        base_cvr=0.052,
        base_aov=106.0,
        decay_rate=0.0009,
        scale_slope=0.005,
        hook_overlay="Why I threw out 9 serums to build one barrier formula",
        accent_from="#ec4899",
        accent_to="#831843",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041203",
        angle="Quiet Luxury Dupes",
        hook_type="Us vs Them",
        format="Static",
        creator="In-House Studio",
        landing_page="/collections/bestsellers",
        version="V4",
        media_type="image",
        duration_sec=0.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Static_Winners_Broad",
        status="ACTIVE",
        start_offset=8,
        active_length=82,
        base_daily_spend=410.0,
        base_cpm=18.9,
        base_hook_rate=0.0,
        base_hold_rate=0.0,
        base_ctr=0.021,
        base_cvr=0.044,
        base_aov=112.0,
        decay_rate=0.0012,
        scale_slope=0.004,
        hook_overlay="$1,450 Boutique vs $74 Aurelle 18k PVD",
        accent_from="#10b981",
        accent_to="#065f46",
        aspect="4:5",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041204",
        angle="Gift-Worthy Luxury",
        hook_type="Social Proof / Review",
        format="Mashup",
        creator="Elena K.",
        landing_page="/pages/gift-guide",
        version="V1",
        media_type="video",
        duration_sec=24.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Gifting_Lookalike_2pct",
        status="ACTIVE",
        start_offset=18,
        active_length=72,
        base_daily_spend=340.0,
        base_cpm=21.2,
        base_hook_rate=0.39,
        base_hold_rate=0.35,
        base_ctr=0.023,
        base_cvr=0.046,
        base_aov=118.0,
        decay_rate=0.0014,
        scale_slope=0.003,
        hook_overlay="4,200+ 5-star unboxings can't be wrong",
        accent_from="#8b5cf6",
        accent_to="#4c1d95",
    ),
    # --- META: Fatigued Former Winners ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041205",
        angle="Tarnish-Proof Everyday",
        hook_type="Problem/Agitation",
        format="UGC",
        creator="Sophia M.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V1",
        media_type="video",
        duration_sec=31.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Broad_Women_24-48_Jewelry",
        status="ACTIVE",
        start_offset=0,
        active_length=88,
        base_daily_spend=470.0,
        base_cpm=23.4,
        base_hook_rate=0.44,
        base_hold_rate=0.36,
        base_ctr=0.028,
        base_cvr=0.045,
        base_aov=94.0,
        decay_rate=0.0085,
        scale_slope=-0.002,
        hook_overlay="Stop throwing away green-finger jewelry every summer",
        accent_from="#ef4444",
        accent_to="#7f1d1d",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041206",
        angle="30-Second Routine",
        hook_type="Before & After",
        format="Product Demo",
        creator="Chloe T.",
        landing_page="/products/luminous-barrier-serum",
        version="V2",
        media_type="video",
        duration_sec=26.0,
        campaign_name="META_PROSPECTING_SKINCARE",
        adset_name="AdvantagePlus_Glow",
        status="ACTIVE",
        start_offset=5,
        active_length=80,
        base_daily_spend=390.0,
        base_cpm=25.6,
        base_hook_rate=0.41,
        base_hold_rate=0.33,
        base_ctr=0.026,
        base_cvr=0.041,
        base_aov=96.0,
        decay_rate=0.0092,
        scale_slope=-0.003,
        hook_overlay="Day 1 vs Day 14 glass-skin glow in 30 seconds",
        accent_from="#f97316",
        accent_to="#7c2d12",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041207",
        angle="Sensitive Skin Safe",
        hook_type="Bold Claim",
        format="Static",
        creator="In-House Studio",
        landing_page="/pages/5-reasons-lp",
        version="V1",
        media_type="image",
        duration_sec=0.0,
        campaign_name="META_RETARGETING_TOF",
        adset_name="Static_UsVsThem",
        status="ACTIVE",
        start_offset=10,
        active_length=76,
        base_daily_spend=280.0,
        base_cpm=19.8,
        base_hook_rate=0.0,
        base_hold_rate=0.0,
        base_ctr=0.024,
        base_cvr=0.039,
        base_aov=88.0,
        decay_rate=0.0078,
        scale_slope=-0.001,
        hook_overlay="5 reasons dermatologists switch to hypoallergenic 18k",
        accent_from="#06b6d4",
        accent_to="#164e63",
        aspect="1:1",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041208",
        angle="Quiet Luxury Dupes",
        hook_type="Bold Claim",
        format="Whitelist / Creator",
        creator="Hannah B.",
        landing_page="/collections/bestsellers",
        version="V2",
        media_type="video",
        duration_sec=34.0,
        campaign_name="META_WHITELIST_CREATORS",
        adset_name="HannahB_Handle_Broad",
        status="ACTIVE",
        start_offset=12,
        active_length=72,
        base_daily_spend=320.0,
        base_cpm=26.2,
        base_hook_rate=0.38,
        base_hold_rate=0.31,
        base_ctr=0.0245,
        base_cvr=0.042,
        base_aov=104.0,
        decay_rate=0.0081,
        scale_slope=-0.002,
        hook_overlay="My stylist thought this stack cost $3,200...",
        accent_from="#eab308",
        accent_to="#713f12",
    ),
    # --- META: Watch List / Early Decay ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041209",
        angle="Dermatologist Glow",
        hook_type="Social Proof / Review",
        format="UGC",
        creator="Maya R.",
        landing_page="/products/luminous-barrier-serum",
        version="V5",
        media_type="video",
        duration_sec=29.0,
        campaign_name="META_PROSPECTING_SKINCARE",
        adset_name="Broad_Skincare_25-54",
        status="ACTIVE",
        start_offset=28,
        active_length=60,
        base_daily_spend=275.0,
        base_cpm=24.1,
        base_hook_rate=0.35,
        base_hold_rate=0.32,
        base_ctr=0.0205,
        base_cvr=0.041,
        base_aov=102.0,
        decay_rate=0.0044,
        scale_slope=0.001,
        hook_overlay="Reading the 1-star reviews before trying Aurelle Serum",
        accent_from="#ec4899",
        accent_to="#701a75",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041210",
        angle="Gift-Worthy Luxury",
        hook_type="Visual Stop / ASMR",
        format="Carousel",
        creator="In-House Studio",
        landing_page="/pages/gift-guide",
        version="V2",
        media_type="carousel",
        duration_sec=0.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Carousel_Bestsellers",
        status="ACTIVE",
        start_offset=22,
        active_length=65,
        base_daily_spend=215.0,
        base_cpm=17.4,
        base_hook_rate=0.0,
        base_hold_rate=0.0,
        base_ctr=0.0195,
        base_cvr=0.038,
        base_aov=115.0,
        decay_rate=0.0038,
        scale_slope=0.000,
        hook_overlay="Swipe to build her under-$100 signature stack",
        accent_from="#6366f1",
        accent_to="#312e81",
        aspect="1:1",
    ),
    # --- META: Hook Winners / Weak Hold (Iterate Body) ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041211",
        angle="30-Second Routine",
        hook_type="Visual Stop / ASMR",
        format="UGC",
        creator="Chloe T.",
        landing_page="/products/luminous-barrier-serum",
        version="V4",
        media_type="video",
        duration_sec=35.0,
        campaign_name="META_CREATIVE_TESTING_ABO",
        adset_name="Test_Batch_14_Hooks",
        status="ACTIVE",
        start_offset=35,
        active_length=48,
        base_daily_spend=165.0,
        base_cpm=21.8,
        base_hook_rate=0.46,
        base_hold_rate=0.16,
        base_ctr=0.0145,
        base_cvr=0.031,
        base_aov=92.0,
        decay_rate=0.0022,
        scale_slope=0.000,
        hook_overlay="POV: Golden hour drop shot (watch the texture)",
        accent_from="#14b8a6",
        accent_to="#115e59",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041212",
        angle="Tarnish-Proof Everyday",
        hook_type="Bold Claim",
        format="Product Demo",
        creator="Elena K.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V6",
        media_type="video",
        duration_sec=22.0,
        campaign_name="META_CREATIVE_TESTING_ABO",
        adset_name="Test_Batch_15_Demos",
        status="PAUSED",
        start_offset=20,
        active_length=38,
        base_daily_spend=150.0,
        base_cpm=23.9,
        base_hook_rate=0.42,
        base_hold_rate=0.17,
        base_ctr=0.0138,
        base_cvr=0.029,
        base_aov=89.0,
        decay_rate=0.0031,
        scale_slope=-0.002,
        hook_overlay="Chlorine + perfume stress test on 18k gold PVD",
        accent_from="#f59e0b",
        accent_to="#78350f",
    ),
    # --- META: Hidden Gems (Low Hook / High Hold & ROAS -> Iterate Hook) ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041213",
        angle="Sensitive Skin Safe",
        hook_type="Founder Story",
        format="Founder",
        creator="Founder (Claire)",
        landing_page="/pages/5-reasons-lp",
        version="V3",
        media_type="video",
        duration_sec=48.0,
        campaign_name="META_CREATIVE_TESTING_ABO",
        adset_name="Founder_Longform_Tests",
        status="ACTIVE",
        start_offset=30,
        active_length=55,
        base_daily_spend=195.0,
        base_cpm=23.1,
        base_hook_rate=0.22,
        base_hold_rate=0.45,
        base_ctr=0.019,
        base_cvr=0.056,
        base_aov=108.0,
        decay_rate=0.0010,
        scale_slope=0.003,
        hook_overlay="The nickel allergy story behind every clasp we make",
        accent_from="#3b82f6",
        accent_to="#1e3a8a",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041214",
        angle="Quiet Luxury Dupes",
        hook_type="Problem/Agitation",
        format="Static",
        creator="In-House Studio",
        landing_page="/collections/bestsellers",
        version="V6",
        media_type="image",
        duration_sec=0.0,
        campaign_name="META_PROSPECTING_CBO_SCALE",
        adset_name="Static_Winners_Broad",
        status="ACTIVE",
        start_offset=42,
        active_length=48,
        base_daily_spend=230.0,
        base_cpm=19.2,
        base_hook_rate=0.0,
        base_hold_rate=0.0,
        base_ctr=0.022,
        base_cvr=0.047,
        base_aov=114.0,
        decay_rate=0.0018,
        scale_slope=0.002,
        hook_overlay="Same 18k gold-fill workshop. Zero 10x retail markup.",
        accent_from="#10b981",
        accent_to="#064e3b",
        aspect="4:5",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041215",
        angle="Dermatologist Glow",
        hook_type="Us vs Them",
        format="Static",
        creator="In-House Studio",
        landing_page="/products/luminous-barrier-serum",
        version="V3",
        media_type="image",
        duration_sec=0.0,
        campaign_name="META_PROSPECTING_SKINCARE",
        adset_name="Static_Comparison_Chart",
        status="ACTIVE",
        start_offset=48,
        active_length=42,
        base_daily_spend=185.0,
        base_cpm=20.1,
        base_hook_rate=0.0,
        base_hold_rate=0.0,
        base_ctr=0.0185,
        base_cvr=0.043,
        base_aov=101.0,
        decay_rate=0.0020,
        scale_slope=0.001,
        hook_overlay="Ingredient Breakdown: Aurelle vs $185 Dept Store",
        accent_from="#d946ef",
        accent_to="#701a75",
        aspect="4:5",
    ),
    # --- META: Fresh Launches (<14 days -> insufficient_data) ---
    CreativeSpec(
        platform="meta",
        ad_id="2385910041216",
        angle="Tarnish-Proof Everyday",
        hook_type="Social Proof / Review",
        format="UGC",
        creator="Hannah B.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V8",
        media_type="video",
        duration_sec=25.0,
        campaign_name="META_CREATIVE_TESTING_ABO",
        adset_name="Test_Batch_21_Fresh",
        status="ACTIVE",
        start_offset=80,
        active_length=10,
        base_daily_spend=190.0,
        base_cpm=20.4,
        base_hook_rate=0.45,
        base_hold_rate=0.38,
        base_ctr=0.0265,
        base_cvr=0.049,
        base_aov=99.0,
        decay_rate=0.0010,
        scale_slope=0.015,
        hook_overlay="3 months in the shower, gym & pool — close-up check",
        accent_from="#f59e0b",
        accent_to="#b45309",
    ),
    CreativeSpec(
        platform="meta",
        ad_id="2385910041217",
        angle="Gift-Worthy Luxury",
        hook_type="Before & After",
        format="Whitelist / Creator",
        creator="Sophia M.",
        landing_page="/pages/gift-guide",
        version="V4",
        media_type="video",
        duration_sec=27.0,
        campaign_name="META_WHITELIST_CREATORS",
        adset_name="SophiaM_Fresh_Test",
        status="ACTIVE",
        start_offset=82,
        active_length=8,
        base_daily_spend=160.0,
        base_cpm=22.0,
        base_hook_rate=0.36,
        base_hold_rate=0.34,
        base_ctr=0.021,
        base_cvr=0.042,
        base_aov=116.0,
        decay_rate=0.0010,
        scale_slope=0.010,
        hook_overlay="Upgrading my everyday basics in 10 seconds flat",
        accent_from="#8b5cf6",
        accent_to="#5b21b6",
    ),
    # --- TIKTOK: Scale Winners (Healthy) ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881001",
        angle="Tarnish-Proof Everyday",
        hook_type="Visual Stop / ASMR",
        format="UGC",
        creator="Maya R.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V3",
        media_type="video",
        duration_sec=21.0,
        campaign_name="TT_PROSPECTING_SMART_PLUS",
        adset_name="TT_Broad_Jewelry_US",
        status="ACTIVE",
        start_offset=0,
        active_length=90,
        base_daily_spend=440.0,
        base_cpm=13.6,
        base_hook_rate=0.47,
        base_hold_rate=0.37,
        base_ctr=0.0215,
        base_cvr=0.036,
        base_aov=92.0,
        decay_rate=0.0013,
        scale_slope=0.005,
        hook_overlay="Wait until you hear the clasp snap on this waterproof cuff",
        accent_from="#06b6d4",
        accent_to="#0e7490",
    ),
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881002",
        angle="30-Second Routine",
        hook_type="Before & After",
        format="Product Demo",
        creator="Chloe T.",
        landing_page="/products/luminous-barrier-serum",
        version="V3",
        media_type="video",
        duration_sec=19.0,
        campaign_name="TT_PROSPECTING_SMART_PLUS",
        adset_name="TT_Broad_Beauty_US",
        status="ACTIVE",
        start_offset=6,
        active_length=84,
        base_daily_spend=380.0,
        base_cpm=14.2,
        base_hook_rate=0.45,
        base_hold_rate=0.34,
        base_ctr=0.0195,
        base_cvr=0.039,
        base_aov=95.0,
        decay_rate=0.0014,
        scale_slope=0.004,
        hook_overlay="3 drops before SPF = glass skin all day (no filter)",
        accent_from="#ec4899",
        accent_to="#9d174d",
    ),
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881003",
        angle="Quiet Luxury Dupes",
        hook_type="Us vs Them",
        format="Whitelist / Creator",
        creator="Hannah B.",
        landing_page="/collections/bestsellers",
        version="V5",
        media_type="video",
        duration_sec=24.0,
        campaign_name="TT_SPARK_ADS_SCALE",
        adset_name="Spark_Creators_Broad",
        status="ACTIVE",
        start_offset=14,
        active_length=76,
        base_daily_spend=340.0,
        base_cpm=15.1,
        base_hook_rate=0.42,
        base_hold_rate=0.36,
        base_ctr=0.0205,
        base_cvr=0.038,
        base_aov=102.0,
        decay_rate=0.0015,
        scale_slope=0.003,
        hook_overlay="Side-by-side: $1,800 designer bangle vs $68 dupe",
        accent_from="#10b981",
        accent_to="#047857",
    ),
    # --- TIKTOK: Fatigued Creatives ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881004",
        angle="Tarnish-Proof Everyday",
        hook_type="Problem/Agitation",
        format="UGC",
        creator="Sophia M.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V2",
        media_type="video",
        duration_sec=23.0,
        campaign_name="TT_PROSPECTING_SMART_PLUS",
        adset_name="TT_Broad_Jewelry_US",
        status="ACTIVE",
        start_offset=2,
        active_length=82,
        base_daily_spend=360.0,
        base_cpm=14.8,
        base_hook_rate=0.46,
        base_hold_rate=0.33,
        base_ctr=0.0235,
        base_cvr=0.034,
        base_aov=89.0,
        decay_rate=0.0105,
        scale_slope=-0.004,
        hook_overlay="If your gold rings turn green after 2 washes, watch this",
        accent_from="#ef4444",
        accent_to="#991b1b",
    ),
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881005",
        angle="Gift-Worthy Luxury",
        hook_type="Social Proof / Review",
        format="Mashup",
        creator="Elena K.",
        landing_page="/pages/gift-guide",
        version="V3",
        media_type="video",
        duration_sec=18.0,
        campaign_name="TT_PROSPECTING_GIFTING",
        adset_name="TT_Gifting_18-44",
        status="ACTIVE",
        start_offset=8,
        active_length=74,
        base_daily_spend=295.0,
        base_cpm=13.9,
        base_hook_rate=0.43,
        base_hold_rate=0.29,
        base_ctr=0.022,
        base_cvr=0.033,
        base_aov=108.0,
        decay_rate=0.0098,
        scale_slope=-0.003,
        hook_overlay="TikTok made me buy this jewelry box — honest reaction",
        accent_from="#f97316",
        accent_to="#9a3412",
    ),
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881006",
        angle="Dermatologist Glow",
        hook_type="Bold Claim",
        format="UGC",
        creator="Chloe T.",
        landing_page="/products/luminous-barrier-serum",
        version="V1",
        media_type="video",
        duration_sec=26.0,
        campaign_name="TT_SPARK_ADS_SCALE",
        adset_name="Spark_Beauty_US",
        status="ACTIVE",
        start_offset=15,
        active_length=68,
        base_daily_spend=260.0,
        base_cpm=15.5,
        base_hook_rate=0.44,
        base_hold_rate=0.31,
        base_ctr=0.021,
        base_cvr=0.035,
        base_aov=96.0,
        decay_rate=0.0088,
        scale_slope=-0.002,
        hook_overlay="Esthetician reacts to the viral $58 barrier serum",
        accent_from="#a855f7",
        accent_to="#581c87",
    ),
    # --- TIKTOK: Watch List ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881007",
        angle="Sensitive Skin Safe",
        hook_type="Founder Story",
        format="Founder",
        creator="Founder (Claire)",
        landing_page="/pages/5-reasons-lp",
        version="V2",
        media_type="video",
        duration_sec=32.0,
        campaign_name="TT_SPARK_ADS_SCALE",
        adset_name="Founder_Story_US",
        status="ACTIVE",
        start_offset=25,
        active_length=62,
        base_daily_spend=230.0,
        base_cpm=14.4,
        base_hook_rate=0.34,
        base_hold_rate=0.38,
        base_ctr=0.0175,
        base_cvr=0.039,
        base_aov=100.0,
        decay_rate=0.0042,
        scale_slope=0.001,
        hook_overlay="Packing order #50,000 for sensitive-skin customers",
        accent_from="#3b82f6",
        accent_to="#1d4ed8",
    ),
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881008",
        angle="Quiet Luxury Dupes",
        hook_type="Social Proof / Review",
        format="Mashup",
        creator="Maya R.",
        landing_page="/collections/bestsellers",
        version="V2",
        media_type="video",
        duration_sec=20.0,
        campaign_name="TT_CREATIVE_TESTING",
        adset_name="TT_Test_Mashups",
        status="ACTIVE",
        start_offset=32,
        active_length=54,
        base_daily_spend=195.0,
        base_cpm=13.5,
        base_hook_rate=0.39,
        base_hold_rate=0.28,
        base_ctr=0.0185,
        base_cvr=0.034,
        base_aov=98.0,
        decay_rate=0.0046,
        scale_slope=0.000,
        hook_overlay="3 compliments in one coffee run wearing this chain",
        accent_from="#eab308",
        accent_to="#a16207",
    ),
    # --- TIKTOK: Hook Winner / Weak Hold ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881009",
        angle="30-Second Routine",
        hook_type="Visual Stop / ASMR",
        format="Product Demo",
        creator="Elena K.",
        landing_page="/products/luminous-barrier-serum",
        version="V5",
        media_type="video",
        duration_sec=28.0,
        campaign_name="TT_CREATIVE_TESTING",
        adset_name="TT_Test_Hooks_Batch9",
        status="PAUSED",
        start_offset=38,
        active_length=36,
        base_daily_spend=145.0,
        base_cpm=13.2,
        base_hook_rate=0.49,
        base_hold_rate=0.15,
        base_ctr=0.0122,
        base_cvr=0.025,
        base_aov=90.0,
        decay_rate=0.0028,
        scale_slope=-0.002,
        hook_overlay="ASMR dropper sound + instant glow reveal",
        accent_from="#14b8a6",
        accent_to="#0f766e",
    ),
    # --- TIKTOK: Hidden Gem (Low Hook / High Hold) ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881010",
        angle="Dermatologist Glow",
        hook_type="Founder Story",
        format="Founder",
        creator="Founder (Claire)",
        landing_page="/products/luminous-barrier-serum",
        version="V4",
        media_type="video",
        duration_sec=38.0,
        campaign_name="TT_CREATIVE_TESTING",
        adset_name="TT_Founder_Lab_Clips",
        status="ACTIVE",
        start_offset=44,
        active_length=44,
        base_daily_spend=170.0,
        base_cpm=14.6,
        base_hook_rate=0.23,
        base_hold_rate=0.43,
        base_ctr=0.0182,
        base_cvr=0.044,
        base_aov=105.0,
        decay_rate=0.0012,
        scale_slope=0.002,
        hook_overlay="Inside our formulation lab: 3% ectoin + squalane",
        accent_from="#6366f1",
        accent_to="#4338ca",
    ),
    # --- TIKTOK: Fresh Launch (<14 days) ---
    CreativeSpec(
        platform="tiktok",
        ad_id="1792400881011",
        angle="Tarnish-Proof Everyday",
        hook_type="Us vs Them",
        format="Whitelist / Creator",
        creator="Hannah B.",
        landing_page="/products/waterproof-tennis-bracelet",
        version="V7",
        media_type="video",
        duration_sec=22.0,
        campaign_name="TT_CREATIVE_TESTING",
        adset_name="TT_Fresh_Batch_22",
        status="ACTIVE",
        start_offset=81,
        active_length=9,
        base_daily_spend=180.0,
        base_cpm=13.1,
        base_hook_rate=0.48,
        base_hold_rate=0.39,
        base_ctr=0.0235,
        base_cvr=0.041,
        base_aov=96.0,
        decay_rate=0.0010,
        scale_slope=0.014,
        hook_overlay="Gold-plated vs 18k PVD after 100 hot showers",
        accent_from="#0ea5e9",
        accent_to="#0369a1",
    ),
]


def seed_demo_data(
    db: Database | None = None,
    reference_date: date | None = None,
    seed: int = DEMO_SEED,
) -> dict[str, int | str]:
    """Reset the database to a deterministic 90-day DTC demo dataset and build all SQL models."""
    target_db = db or get_db()
    target_db.init_schema()

    rng = random.Random(seed)
    end_date = (reference_date or date.today()) - timedelta(days=1)
    window_start = end_date - timedelta(days=89)  # 90 inclusive days

    # Clear existing raw & tag data cleanly
    with target_db.connect() as conn:
        conn.execute("DELETE FROM raw.meta_insights")
        conn.execute("DELETE FROM raw.meta_ads")
        conn.execute("DELETE FROM raw.tiktok_insights")
        conn.execute("DELETE FROM raw.tiktok_ads")
        conn.execute("DELETE FROM creative_tags")

    meta_ads_rows: list[tuple] = []
    meta_insights_rows: list[tuple] = []
    tiktok_ads_rows: list[tuple] = []
    tiktok_insights_rows: list[tuple] = []

    for spec_idx, spec in enumerate(CREATIVE_SPECS):
        ad_start = window_start + timedelta(days=spec.start_offset)
        preview_style = json.dumps(
            {
                "hook_overlay": spec.hook_overlay,
                "accent_from": spec.accent_from,
                "accent_to": spec.accent_to,
                "aspect": spec.aspect,
                "media_type": spec.media_type,
                "duration_sec": spec.duration_sec,
            }
        )
        created_ts = datetime.combine(ad_start, datetime.min.time())

        if spec.platform == "meta":
            meta_ads_rows.append(
                (
                    spec.ad_id,
                    spec.ad_name,
                    f"adset_{spec.ad_id[-4:]}",
                    spec.adset_name,
                    f"cmp_{spec.campaign_name[:12]}",
                    spec.campaign_name,
                    f"cr_{spec.ad_id}",
                    spec.status,
                    _thumb_for(spec_idx),
                    preview_style,
                    spec.duration_sec,
                    spec.media_type,
                    spec.landing_page,
                    created_ts,
                )
            )
        else:
            tiktok_ads_rows.append(
                (
                    spec.ad_id,
                    spec.ad_name,
                    f"ag_{spec.ad_id[-4:]}",
                    spec.adset_name,
                    f"cmp_{spec.campaign_name[:12]}",
                    spec.campaign_name,
                    f"cr_{spec.ad_id}",
                    spec.status,
                    _thumb_for(spec_idx),
                    preview_style,
                    spec.duration_sec,
                    spec.media_type,
                    spec.landing_page,
                    created_ts,
                )
            )

        for age_idx in range(spec.active_length):
            day = ad_start + timedelta(days=age_idx)
            if day > end_date:
                break

            # Realistic day-of-week effect (Fri-Sun slightly higher spend & CVR)
            dow = day.weekday()
            dow_spend = 1.12 if dow in (4, 5, 6) else (0.93 if dow == 1 else 1.0)
            dow_cvr = 1.08 if dow in (4, 5, 6) else 0.97

            # Smooth fatigue decay over creative age
            fatigue_factor = max(0.38, math.exp(-spec.decay_rate * age_idx))
            cpm_fatigue = 1.0 + (1.0 - fatigue_factor) * 0.35

            # Daily spend with ramp-up in first 3 days + gentle slope + noise
            ramp = 0.65 + 0.12 * age_idx if age_idx < 3 else 1.0
            scale_mult = max(0.45, 1.0 + spec.scale_slope * age_idx)
            daily_spend = max(
                18.0,
                spec.base_daily_spend * ramp * scale_mult * dow_spend * rng.uniform(0.86, 1.15),
            )
            daily_cpm = spec.base_cpm * cpm_fatigue * rng.uniform(0.92, 1.09)
            impressions = max(500, int(round((daily_spend / daily_cpm) * 1000.0)))

            # CTR & clicks
            daily_ctr = max(0.003, spec.base_ctr * fatigue_factor * rng.uniform(0.90, 1.10))
            clicks = max(1, int(round(impressions * daily_ctr)))

            # Conversions & Revenue (Poisson-like variance via normal/jitter around expected)
            daily_cvr = max(0.005, spec.base_cvr * (0.55 + 0.45 * fatigue_factor) * dow_cvr * rng.uniform(0.82, 1.20))
            expected_purchases = clicks * daily_cvr
            purchases = max(0, int(round(expected_purchases + rng.gauss(0, max(0.4, math.sqrt(expected_purchases) * 0.55)))))
            aov = spec.base_aov * rng.uniform(0.91, 1.12)
            purchase_value = round(purchases * aov, 2)

            # Video funnel metrics (0 for non-video static/carousel ads)
            if spec.media_type == "video":
                hook_rate = min(0.75, max(0.08, spec.base_hook_rate * fatigue_factor * rng.uniform(0.93, 1.07)))
                hold_rate = min(0.70, max(0.06, spec.base_hold_rate * (0.75 + 0.25 * fatigue_factor) * rng.uniform(0.92, 1.08)))

                video_plays = min(impressions, int(round(impressions * min(0.92, hook_rate * rng.uniform(1.38, 1.55)))))
                views_3s = min(video_plays, int(round(impressions * hook_rate)))
                thruplays = min(views_3s, int(round(views_3s * hold_rate)))

                # Monotonic retention curve anchored to plays & thruplays
                p25 = min(video_plays, max(thruplays, int(round(views_3s * rng.uniform(0.74, 0.86)))))
                p50 = min(p25, max(thruplays, int(round(p25 * rng.uniform(0.58, 0.72)))))
                p75 = min(p50, int(round(p50 * rng.uniform(0.55, 0.70))))
                p100 = min(p75, int(round(p75 * rng.uniform(0.42, 0.62))))
            else:
                video_plays = views_3s = thruplays = p25 = p50 = p75 = p100 = 0

            if spec.platform == "meta":
                meta_insights_rows.append(
                    (
                        spec.ad_id,
                        day,
                        round(daily_spend, 2),
                        impressions,
                        clicks,
                        purchases,
                        purchase_value,
                        video_plays,
                        views_3s,
                        thruplays,
                        p25,
                        p50,
                        p75,
                        p100,
                    )
                )
            else:
                tiktok_insights_rows.append(
                    (
                        spec.ad_id,
                        day,
                        round(daily_spend, 2),
                        impressions,
                        clicks,
                        purchases,
                        purchase_value,
                        video_plays,
                        views_3s,
                        thruplays,
                        p25,
                        p50,
                        p75,
                        p100,
                    )
                )

    target_db.executemany(
        """
        INSERT INTO raw.meta_ads (
            ad_id, ad_name, adset_id, adset_name, campaign_id, campaign_name,
            creative_id, status, thumbnail_url, preview_style, video_duration_sec,
            media_type, destination_url, created_time
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        meta_ads_rows,
    )
    target_db.executemany(
        """
        INSERT INTO raw.meta_insights (
            ad_id, date, spend, impressions, clicks, purchases, purchase_value,
            video_play_actions, video_3s_views, video_thruplays,
            video_p25_watched, video_p50_watched, video_p75_watched, video_p100_watched
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        meta_insights_rows,
    )
    target_db.executemany(
        """
        INSERT INTO raw.tiktok_ads (
            ad_id, ad_name, adgroup_id, adgroup_name, campaign_id, campaign_name,
            creative_id, status, thumbnail_url, preview_style, video_duration_sec,
            media_type, destination_url, created_time
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        tiktok_ads_rows,
    )
    target_db.executemany(
        """
        INSERT INTO raw.tiktok_insights (
            ad_id, date, spend, impressions, clicks, conversions, conversion_value,
            video_play_actions, video_watched_2s, video_watched_6s,
            video_views_p25, video_views_p50, video_views_p75, video_views_p100
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        tiktok_insights_rows,
    )

    # Auto-tag all creatives from their naming convention using the canonical demo pattern
    auto_tag_creatives(target_db, pattern=DEFAULT_AD_NAME_REGEX, overwrite_manual=True)

    # Record demo metadata
    target_db.set_meta("data_mode", "demo")
    target_db.set_meta("brand_name", DEMO_BRAND_NAME)
    target_db.set_meta("last_synced_at", datetime.now(UTC).isoformat())

    # Run dbt-style SQL models
    models = run_sql_models(target_db)

    return {
        "brand_name": DEMO_BRAND_NAME,
        "meta_ads": len(meta_ads_rows),
        "meta_insight_rows": len(meta_insights_rows),
        "tiktok_ads": len(tiktok_ads_rows),
        "tiktok_insight_rows": len(tiktok_insights_rows),
        "models_executed": len(models),
    }


def main() -> None:
    summary = seed_demo_data()
    print(f"Seeded demo data for {summary['brand_name']}: {summary}")


if __name__ == "__main__":
    main()
