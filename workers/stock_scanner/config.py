from __future__ import annotations

import os
from dataclasses import dataclass


def _bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "y", "on"}


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name)
    if not raw:
        return default
    return int(raw)


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_service_role_key: str
    telegram_bot_token: str
    telegram_chat_id: str
    market_data_provider: str
    ticker_symbols: tuple[str, ...]
    default_timeframe: str
    lookback_period_days: int
    alert_score_threshold: int
    watchlist_score_threshold: int
    signal_change_threshold: int
    enable_telegram_alerts: bool
    enable_watchlist_alerts: bool
    enable_hourly_digest: bool
    enable_market_hours_guard: bool
    force_scan: bool
    notification_dispatch_url: str = ""
    notification_dispatch_secret: str = ""
    # Multi-user: in single-operator mode this stamps every overlay with one operator
    # id so the data fits the multi-user schema. The full per-user overlay loop (one set
    # of overlays per active user) is the next worker iteration. Empty = legacy mode.
    default_user_id: str = ""
    # The daily read (workers/stock_scanner/daily_read.py): one AI-written, engine-grounded message
    # on the last completed US session, at the reader's hour. Off unless the workflow turns it on.
    enable_daily_read: bool = False
    enable_ai_briefing: bool = False
    # The briefing's subscribe-by-link audience (workers/stock_scanner/briefing_subscribers.py):
    # email through Resend, signed unsubscribe links built on the app's public URL. The link secret
    # falls back to the dispatch secret, which the API routes share, so no new secret is required.
    app_base_url: str = ""
    resend_api_key: str = ""
    briefing_from_email: str = ""
    subscribe_link_secret: str = ""
    added_names_scoring_enabled: bool = False

    @property
    def supabase_enabled(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def telegram_enabled(self) -> bool:
        return bool(self.enable_telegram_alerts and self.telegram_bot_token and self.telegram_chat_id)

    @property
    def notification_dispatch_enabled(self) -> bool:
        return bool(self.notification_dispatch_url and self.notification_dispatch_secret)


def load_settings() -> Settings:
    app_base_url = os.getenv("APP_BASE_URL", "").rstrip("/")
    dispatch_url = os.getenv("NOTIFICATION_DISPATCH_URL", "")
    if not dispatch_url and app_base_url:
        dispatch_url = f"{app_base_url}/api/notifications/dispatch"

    return Settings(
        supabase_url=os.getenv("SUPABASE_URL", ""),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", ""),
        telegram_bot_token=os.getenv("TELEGRAM_BOT_TOKEN", ""),
        telegram_chat_id=os.getenv("TELEGRAM_CHAT_ID", ""),
        market_data_provider=os.getenv("MARKET_DATA_PROVIDER", "yfinance"),
        ticker_symbols=tuple(
            symbol.strip().upper()
            for symbol in os.getenv("TICKER_SYMBOLS", "").split(",")
            if symbol.strip()
        ),
        default_timeframe=os.getenv("DEFAULT_TIMEFRAME", "1h"),
        lookback_period_days=_int_env("LOOKBACK_PERIOD_DAYS", 180),
        alert_score_threshold=_int_env("ALERT_SCORE_THRESHOLD", 75),
        watchlist_score_threshold=_int_env("WATCHLIST_SCORE_THRESHOLD", 60),
        signal_change_threshold=_int_env("SIGNAL_CHANGE_THRESHOLD", 8),
        enable_telegram_alerts=_bool_env("ENABLE_TELEGRAM_ALERTS", True),
        enable_watchlist_alerts=_bool_env("ENABLE_WATCHLIST_ALERTS", False),
        added_names_scoring_enabled=_bool_env("ADDED_NAMES_SCORING_ENABLED", False),
        enable_hourly_digest=_bool_env("ENABLE_HOURLY_DIGEST", False),
        enable_market_hours_guard=_bool_env("ENABLE_MARKET_HOURS_GUARD", True),
        force_scan=_bool_env("FORCE_SCAN", False),
        notification_dispatch_url=dispatch_url,
        notification_dispatch_secret=os.getenv("NOTIFICATION_DISPATCH_SECRET", ""),
        default_user_id=os.getenv("DEFAULT_USER_ID", ""),
        enable_daily_read=_bool_env("ENABLE_DAILY_READ", False),
        enable_ai_briefing=_bool_env("ENABLE_AI_BRIEFING", False),
        app_base_url=app_base_url,
        resend_api_key=os.getenv("RESEND_API_KEY", ""),
        briefing_from_email=os.getenv("BRIEFING_FROM_EMAIL", ""),
        subscribe_link_secret=os.getenv("SUBSCRIBE_LINK_SECRET", ""),
    )
