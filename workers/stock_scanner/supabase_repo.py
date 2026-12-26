from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from postgrest.types import ReturnMethod
from supabase import Client, create_client

from workers.stock_scanner.config import Settings
from workers.stock_scanner.delivery_kind import recovery_on, tag_reason
from workers.stock_scanner.provenance_columns import upsert_with_provenance
from workers.stock_scanner.reader_day import remember_zone
from workers.stock_scanner.models import (
    DEFAULT_MOVE_STEPS,
    Candle,
    IndicatorSnapshot,
    PortfolioOverlay,
    PortfolioPosition,
    SignalResult,
    SignalScoreResult,
    Ticker,
    WatchlistItem,
    WatchlistOverlay,
)
from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE, universe_by_symbol

logger = logging.getLogger("stock_scanner.supabase_repo")

# PostgREST echoes every written row back unless told not to (`Prefer: return=representation` is
# the client default). Nothing here reads those echoes except to pull an id, and the candle echo
# alone was ~40 MB a run - it exhausted the Supabase free-tier egress quota and got the project
# restricted (2026-09-26 to 2026-09-30, every scan 402'd). So: every write whose response is unused
# asks for `return=minimal`, and the two writes that need an id ask for the id column only.
_NO_ECHO = ReturnMethod.minimal


# The API answers at most 1,000 rows per request however many are asked for, and says nothing
# when it cuts a result off. The outcome job once labelled only the oldest 1,000 setups a night.
_PAGE_ROWS = 1000
_WRITE_BATCH = 500
# A stored close stands for today's price this long: past the longest holiday weekend, and no further.
CLOSE_MAX_AGE = timedelta(days=7)


# The most rows this process has seen the server return in one response. The server's max rows is one
# setting for every table, so a page shorter than this cannot be the server's cap: it is the last page.
_server_gave = 0


def _every_row(query: Callable[[], Any], limit: int | None = None, *, fail_if_truncated: bool = False) -> list[dict[str, Any]]:
    """Every row of an ordered select, page by page (PostgREST caps one response at 1000 rows, whatever
    .limit() says). `query` builds a fresh request each time and MUST be ordered, or pages can overlap.
    `limit` stops after that many rows; with `fail_if_truncated` a read that reaches `limit` while more rows
    exist raises instead of returning a silent slice.

    A page shorter than asked is the last page, unless the server's max rows is set under 1000: then every
    page comes back short and the read would end after the first one, silently. So a short page at least
    as long as any response seen so far is checked with a one-row read at the next offset. A new row there
    means the server capped the page: the read carries on at the server's page size, with a warning."""
    global _server_gave
    rows: list[dict[str, Any]] = []
    capped_at: int | None = None  # the server's page size, once a capped page has shown it
    while limit is None or len(rows) < limit:
        start = len(rows)
        end = start + _PAGE_ROWS - 1
        if limit is not None:
            end = min(end, limit - 1)
        page = query().range(start, end).execute().data or []
        if not page:
            break
        rows.extend(page)
        if len(page) >= (capped_at or end - start + 1):
            _server_gave = max(_server_gave, len(page))
            continue  # a full page: read on
        if capped_at is not None or len(page) < _server_gave:
            break  # shorter than the server has shown it can send: the last page
        _server_gave = len(page)
        following = query().range(len(rows), len(rows)).execute().data or []
        if not following or following[0] in page:
            break  # nothing new after it (a backend that ignores the offset hands back a row already read)
        capped_at = len(page)
        logger.warning(
            "A paged read got %d rows when it asked for %d: the server's max rows is set under %d. "
            "Reading on in pages of %d; set it back to at least %d.",
            len(page), end - start + 1, _PAGE_ROWS, capped_at, _PAGE_ROWS,
        )
    if fail_if_truncated and limit is not None and len(rows) >= limit:
        if query().range(len(rows), len(rows)).execute().data:
            raise RuntimeError(f"a read reached its cap of {limit} rows and more exist; raise the cap or narrow the read")
    return rows


every_row = _every_row  # the public name for other workers


# Long enough for a weekend and a holiday; older than this and the baseline is taken again.
BASELINE_DAYS = 7


def watchlist_overlay_record(overlay: WatchlistOverlay, scanned_at: str) -> dict[str, Any]:
    """An overlay as it is stored, with the time of the scan that wrote it.

    One row is kept per watched name per candle, and every scan of that candle rewrites it. created_at
    keeps the first write, so the page dated a rule met at 15:30 by the day's first scan. The scan's own
    time goes in with the row. The overlay the scan goes on to decide alerts from is left as it was.
    """
    record = overlay.to_record()
    record["explanation"] = {**record["explanation"], "scanned_at": scanned_at}
    return record


class SupabaseRepository:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.client: Client | None = None
        if settings.supabase_enabled:
            self.client = create_client(settings.supabase_url, settings.supabase_service_role_key)

    @property
    def enabled(self) -> bool:
        return self.client is not None

    def seed_ticker_universe_if_empty(self) -> None:
        if not self.client:
            return

        result = self.client.table("stock_tickers").select("id").limit(1).execute()
        if result.data:
            return

        records = [
            {
                "symbol": ticker.symbol,
                "provider_symbol": ticker.provider_symbol or ticker.symbol,
                "company_name": ticker.company_name,
                "sector": ticker.sector,
                "industry": ticker.industry,
                "category": ticker.category,
                "exchange": ticker.exchange,
                "country": ticker.country,
                "currency": ticker.currency,
                "scan_timeframe": ticker.scan_timeframe,
                "is_active": True,
                "scan_enabled": True,
            }
            for ticker in NASDAQ_TECH_UNIVERSE
        ]
        self.client.table("stock_tickers").upsert(records, on_conflict="symbol", returning=_NO_ECHO).execute()

    def create_run(self, job_name: str, timeframe: str) -> str | None:
        if not self.client:
            return None

        result = (
            self.client.table("stock_scanner_runs")
            .insert({"job_name": job_name, "timeframe": timeframe, "status": "running"})
            .select("id")
            .execute()
        )
        if result.data:
            return str(result.data[0]["id"])
        return None

    def finish_run(
        self,
        run_id: str | None,
        status: str,
        tickers_scanned: int = 0,
        candles_saved: int = 0,
        indicators_saved: int = 0,
        signals_created: int = 0,
        portfolio_overlays_created: int = 0,
        watchlist_overlays_created: int = 0,
        alerts_sent: int = 0,
        error_message: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        if not self.client or not run_id:
            return

        self.client.table("stock_scanner_runs").update(
            {
                "status": status,
                "finished_at": datetime.now(timezone.utc).isoformat(),
                "tickers_scanned": tickers_scanned,
                "candles_saved": candles_saved,
                "indicators_saved": indicators_saved,
                "signals_created": signals_created,
                "portfolio_overlays_created": portfolio_overlays_created,
                "watchlist_overlays_created": watchlist_overlays_created,
                "alerts_sent": alerts_sent,
                "error_message": error_message,
                "payload": payload,
            },
            returning=_NO_ECHO,
        ).eq("id", run_id).execute()

    def load_active_tickers(self) -> list[Ticker]:
        universe = universe_by_symbol()
        if self.settings.ticker_symbols:
            return [
                universe.get(symbol, Ticker(symbol=symbol, provider_symbol=symbol, company_name=symbol))
                for symbol in self.settings.ticker_symbols
            ]

        if not self.client:
            return NASDAQ_TECH_UNIVERSE

        self.seed_ticker_universe_if_empty()
        data = _every_row(
            lambda: self.client.table("stock_tickers")
            .select("symbol, provider_symbol, company_name, sector, industry, category, exchange, country, currency, scan_timeframe")
            .eq("is_active", True)
            .eq("scan_enabled", True)
            .order("symbol")
        )

        if not data:
            return NASDAQ_TECH_UNIVERSE

        return [
            Ticker(
                symbol=row["symbol"],
                provider_symbol=row.get("provider_symbol") or row["symbol"],
                company_name=row.get("company_name") or row["symbol"],
                sector=row.get("sector") or "Technology",
                industry=row.get("industry") or "",
                category=row.get("category") or "",
                exchange=row.get("exchange") or "",
                country=row.get("country") or "US",
                currency=row.get("currency") or "USD",
                scan_timeframe=row.get("scan_timeframe") or self.settings.default_timeframe,
            )
            for row in data
        ]

    def load_added_tickers(self, universe: set[str], *, unowned_only: bool) -> list[Ticker]:
        """Held and watched names outside the scanned universe. Reads only."""
        if not self.client:
            return []
        symbols: set[str] = set()
        for table in ("portfolio_positions", "watchlist_items"):
            def query(table=table):
                base = self.client.table(table).select("symbol").eq("is_active", True).order("id")
                return base.is_("user_id", "null") if unowned_only else base.not_.is_("user_id", "null")

            symbols |= {row["symbol"] for row in _every_row(query) if row.get("symbol")}
        wanted = sorted(symbols - universe)
        tickers: list[Ticker] = []
        for start in range(0, len(wanted), 100):
            result = (
                self.client.table("stock_tickers")
                .select("symbol, provider_symbol, company_name, exchange, country, currency, category, scan_timeframe")
                .eq("is_active", True)  # a retired symbol may now be another security
                .in_("symbol", wanted[start : start + 100])
                .execute()
            )
            tickers.extend(
                Ticker(
                    symbol=row["symbol"],
                    provider_symbol=row.get("provider_symbol") or row["symbol"],
                    company_name=row.get("company_name") or row["symbol"],
                    exchange=row.get("exchange") or "",
                    country=row.get("country") or "US",
                    currency=row.get("currency") or "USD",
                    category=row.get("category") or "",
                    scan_timeframe=row.get("scan_timeframe") or self.settings.default_timeframe,
                )
                for row in result.data or []
            )
        return sorted(tickers, key=lambda ticker: ticker.symbol)

    def load_alert_baselines(self, table: str, id_column: str, ids: list[str], unrecorded: list[str] | None = None) -> dict[str, list[str]]:
        """What was already true for each added name, from its latest overlay. An item with no recent
        one is new again, so a pause never ends in a burst. `unrecorded` stands in for an item whose
        latest overlay kept none, as every overlay of a scanned holding did before 23 Dec 2026."""
        if not self.client:
            return {}
        since = (datetime.now(timezone.utc) - timedelta(days=BASELINE_DAYS)).isoformat()
        held: dict[str, list[str]] = {}
        for item_id in ids:
            rows = (
                self.client.table(table)
                .select("explanation")
                .eq(id_column, item_id)
                .gte("candle_time", since)
                .order("candle_time", desc=True)
                .limit(1)
                .execute()
                .data
            )
            already = (rows[0].get("explanation") or {}).get("already", unrecorded) if rows else None
            if already is not None:
                held[item_id] = already
        return held

    def load_untold_rules(self, met: list[WatchlistOverlay], now: datetime | None = None) -> set[str]:
        """Of these met watch rules, the ids whose present run of being met has not been told.

        The run began after the rule's latest bar on which it was NOT met. A rule with no such bar
        in the last week (new, back after a pause, or met all week) has no change on record and is
        left out. A run is told once an accepted "now meets your rule" alert exists from after the
        last scan of that not-met bar: an alert for an earlier run was always sent before it. `now` is
        the scan's moment, which the week is counted back from; the scanner leaves it out.
        """
        if not self.client:
            return set()
        since = ((now or datetime.now(timezone.utc)) - timedelta(days=BASELINE_DAYS)).isoformat()
        untold: set[str] = set()
        for overlay in met:
            if not overlay.watchlist_item_id:
                continue
            rows = (
                self.client.table("watchlist_signal_overlay")
                .select("candle_time,explanation")
                .eq("watchlist_item_id", overlay.watchlist_item_id)
                .neq("watchlist_trigger_state", "triggered")
                .lt("candle_time", overlay.candle_time.isoformat())
                .gte("candle_time", since)
                .order("candle_time", desc=True)
                .limit(1)
                .execute()
                .data
            )
            if not rows:
                continue
            run_began_after = (rows[0].get("explanation") or {}).get("scanned_at") or rows[0]["candle_time"]
            told = (
                self.client.table("stock_alerts")
                .select("id")
                .eq("symbol", overlay.symbol)
                .eq("alert_type", "watchlist_upgrade")
                .in_("sent_status", ["sent", "suppressed"])  # as recently_alerted counts them
                .gt("created_at", run_began_after)
            )
            if overlay.user_id is not None:
                told = told.eq("user_id", overlay.user_id)
            if not told.limit(1).execute().data:
                untold.add(overlay.watchlist_item_id)
        return untold

    def save_candles(self, candles: list[Candle]) -> int:
        if not self.client or not candles:
            return 0
        records = [candle.to_record() for candle in candles]
        self.client.table("stock_candles").upsert(
            records,
            on_conflict="symbol,timeframe,candle_time",
            returning=_NO_ECHO,
        ).execute()
        return len(records)

    def save_indicator(self, indicator: IndicatorSnapshot) -> int:
        if not self.client:
            return 0
        self.client.table("stock_indicators").upsert(
            indicator.to_record(),
            on_conflict="symbol,timeframe,candle_time",
            returning=_NO_ECHO,
        ).execute()
        return 1

    def save_signal_score(self, score: SignalScoreResult) -> str | None:
        if not self.client:
            return None
        result = self.client.table("stock_signal_scores").upsert(
            score.to_record(),
            on_conflict="symbol,timeframe,candle_time",
        ).select("id").execute()
        if result.data:
            return str(result.data[0].get("id"))
        return None

    # Persist only metrics consumed by the dashboard, daily read and signal messages.
    # The full IndicatorSnapshot is already stored in stock_indicators for the same bar.
    _STORED_SIGNAL_METRICS = frozenset({
        "close", "price_change_1h", "price_change_1d",
        "rsi_14", "previous_rsi_14", "rsi_delta", "rsi_score",
        "macd_histogram", "previous_macd_histogram", "hist_delta",
        "macd_histogram_slope", "macd_state", "macd_score",
        "volume_ratio", "volume_score", "distance_from_60_period_low",
        "price_vs_sma_20", "price_vs_sma_50", "price_vs_sma_200",
        "price_location_score", "trend_score",
        # The trend state, so the app reads the engine's own state instead of working one out.
        "trend_state",
    })

    def save_signal(self, signal: SignalResult) -> str | None:
        if not self.client:
            return None
        record = signal.to_record()
        record["raw_payload"] = {
            key: value for key, value in record["raw_payload"].items()
            if key in self._STORED_SIGNAL_METRICS
        }
        result = self.client.table("stock_signals").upsert(
            record,
            on_conflict="symbol,timeframe,candle_time,signal_type",
        ).select("id").execute()
        if result.data:
            return str(result.data[0].get("id"))
        return None

    def get_previous_signal(self, symbol: str, timeframe: str, candle_time: datetime) -> dict[str, Any] | None:
        if not self.client:
            return None

        result = (
            self.client.table("stock_signals")
            .select("signal_score, signal_status, action_state, lifecycle_state, candle_time")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .lt("candle_time", candle_time.isoformat())
            .order("candle_time", desc=True)
            .limit(1)
            .execute()
        )
        if result.data:
            return dict(result.data[0])
        return None

    def get_latest_signal_time(self, symbol: str, timeframe: str, candle_time: datetime) -> dict[str, Any] | None:
        """The newest stored signal at OR BEFORE `candle_time` (candle_time only). Unlike get_previous_signal,
        which is strictly before and feeds the score comparison, this is for deciding what to write: a
        second run on the same latest bar must see the first run's row."""
        if not self.client:
            return None
        result = (
            self.client.table("stock_signals")
            .select("candle_time")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .lte("candle_time", candle_time.isoformat())
            .order("candle_time", desc=True)
            .limit(1)
            .execute()
        )
        return dict(result.data[0]) if result.data else None

    def load_active_user_ids(self) -> list[str]:
        """Distinct account ids with an active position or watchlist row.

        Raises when the read fails. An empty list means "no accounts" and switches the scanner to
        single-operator mode, so a swallowed error here once pooled every account's book into the
        operator's - an outage must look like an outage.
        """
        if not self.client:
            return []

        user_ids: set[str] = set()
        for table in ("portfolio_positions", "watchlist_items"):
            result = (
                self.client.table(table)
                .select("user_id")
                .eq("is_active", True)
                .not_.is_("user_id", "null")
                .execute()
            )
            user_ids |= {row["user_id"] for row in (result.data or []) if row.get("user_id")}
        return sorted(user_ids)

    def load_portfolio_positions(self, user_id: str | None = None, *, unowned_only: bool = False) -> list[PortfolioPosition]:
        if not self.client:
            return []
        query = (
            self.client.table("portfolio_positions")
            .select("*")
            .eq("is_active", True)
        )
        if user_id is not None:
            query = query.eq("user_id", user_id)
        elif unowned_only:
            query = query.is_("user_id", "null")
        result = query.execute()
        return [
            PortfolioPosition(
                id=row.get("id"),
                symbol=row["symbol"],
                quantity=float(row.get("quantity") or 0),
                average_buy_price=float(row["average_buy_price"]) if row.get("average_buy_price") else None,
                brokerage_fee=float(row.get("brokerage_fee") or 0),
                purchase_date=row.get("purchase_date"),
                target_allocation_pct=float(row["target_allocation_pct"]) if row.get("target_allocation_pct") is not None else None,
                stop_loss_price=float(row["stop_loss_price"]) if row.get("stop_loss_price") is not None else None,
                take_profit_price=float(row["take_profit_price"]) if row.get("take_profit_price") is not None else None,
                notes=row.get("notes"),
                user_id=row.get("user_id"),
                created_at=row.get("created_at"),
            )
            for row in result.data or []
        ]

    def load_watchlist_items(self, user_id: str | None = None, *, unowned_only: bool = False) -> list[WatchlistItem]:
        if not self.client:
            return []
        query = (
            self.client.table("watchlist_items")
            .select("*")
            .eq("is_active", True)
        )
        if user_id is not None:
            query = query.eq("user_id", user_id)
        elif unowned_only:
            query = query.is_("user_id", "null")
        result = query.execute()
        return [
            WatchlistItem(
                id=row.get("id"),
                symbol=row["symbol"],
                target_price=float(row["target_price"]) if row.get("target_price") is not None else None,
                target_signal_score=float(row.get("target_signal_score") if row.get("target_signal_score") is not None else 0.0),
                rsi_min=float(row.get("rsi_min") if row.get("rsi_min") is not None else 0.0),
                rsi_max=float(row.get("rsi_max") if row.get("rsi_max") is not None else 100.0),
                require_macd_histogram_rising=bool(row.get("require_macd_histogram_rising") if row.get("require_macd_histogram_rising") is not None else False),
                require_volume_ratio=float(row.get("require_volume_ratio") if row.get("require_volume_ratio") is not None else 0.0),
                reference_price=float(row["reference_price"]) if row.get("reference_price") is not None else None,
                # Without the steps the name was already past when migration 113 widened its list.
                movement_alert_pcts=tuple(
                    int(value)
                    for value in (row.get("movement_alert_pcts") if row.get("movement_alert_pcts") is not None else DEFAULT_MOVE_STEPS)
                    if int(value) not in (row.get("move_steps_already_past") or [])
                ),
                notes=row.get("notes"),
                user_id=row.get("user_id"),
                target_price_set_at=row.get("target_price_set_at"),
                created_at=row.get("created_at"),
                updated_at=row.get("updated_at"),
            )
            for row in result.data or []
        ]

    def save_portfolio_overlays(self, overlays: list[PortfolioOverlay]) -> int:
        if not self.client or not overlays:
            return 0
        self.client.table("portfolio_signal_overlay").upsert(
            [overlay.to_record() for overlay in overlays],
            on_conflict="position_id,candle_time",
            returning=_NO_ECHO,
        ).execute()
        return len(overlays)

    def save_watchlist_overlays(self, overlays: list[WatchlistOverlay]) -> int:
        if not self.client or not overlays:
            return 0
        scanned_at = datetime.now(timezone.utc).isoformat()
        self.client.table("watchlist_signal_overlay").upsert(
            [watchlist_overlay_record(overlay, scanned_at) for overlay in overlays],
            on_conflict="watchlist_item_id,candle_time",
            returning=_NO_ECHO,
        ).execute()
        return len(overlays)

    def recently_alerted(self, symbol: str, alert_type: str, cooldown_hours: int, user_id: str | None = None, not_before: str | None = None) -> bool:
        if not self.client:
            return False

        since = datetime.now(timezone.utc) - timedelta(hours=cooldown_hours)
        if not_before:  # an alert from before the name was (re)added starts no cooldown for it now
            since = max(since, datetime.fromisoformat(not_before.replace("Z", "+00:00")))
        query = (
            self.client.table("stock_alerts")
            .select("id")
            .eq("symbol", symbol)
            .eq("alert_type", alert_type)
            # Only an alert the notification router ACCEPTED starts the cooldown: delivered
            # ("sent") or accepted and then held back by the user's own settings ("suppressed" -
            # without it a muted account would be re-dispatched on every scan). Counting
            # failed/gated/skipped attempts made one failure suppress retries; logging a skipped
            # duplicate also slid the window forward forever.
            .in_("sent_status", ["sent", "suppressed"])
            .gte("created_at", since.isoformat())
        )
        if user_id is not None:
            query = query.eq("user_id", user_id)
        result = query.limit(1).execute()
        return bool(result.data)

    def told_before(self, user_id: str, dedupe_key: str, before: str) -> bool:
        """Whether the router already held an event under this key for this account before that time."""
        if not self.client:
            return False
        result = (
            self.client.table("notification_events")
            .select("id")
            .eq("user_id", user_id)
            .eq("dedupe_key", dedupe_key)
            .lt("created_at", before)
            .limit(1)
            .execute()
        )
        return bool(result.data)

    def save_alert(
        self,
        signal_id: str | None,
        # None for market-wide alerts (digests, weekly reports) that are not about one ticker.
        # stock_alerts.symbol is nullable WITH a foreign key to stock_tickers (migration 009), so a
        # sentinel string like "MARKET" is rejected by the FK - NULL is the correct value.
        symbol: str | None,
        alert_type: str,
        channel: str,
        message: str,
        sent_status: str,
        error_message: str | None = None,
        payload: dict[str, Any] | None = None,
        user_id: str | None = None,
    ) -> None:
        if not self.client:
            return
        if sent_status == "failed" and not error_message and recovery_on():
            # A failure with no reason cannot be acted on. Unknown: it may have reached someone.
            error_message = tag_reason("unknown", "no reason returned by the app")

        self.client.table("stock_alerts").insert(
            {
                "signal_id": signal_id,
                "symbol": symbol,
                "channel": channel,
                "alert_type": alert_type,
                "message": message,
                "sent_status": sent_status,
                "sent_at": datetime.now(timezone.utc).isoformat() if sent_status == "sent" else None,
                "error_message": error_message,
                "payload": payload,
                "user_id": user_id,
            },
            returning=_NO_ECHO,
        ).execute()

    def load_user_alert_preferences(self, user_id: str) -> dict[str, Any]:
        """Load user-level alert preferences (alerts_enabled, alert_mode, quiet_hours, per-type toggles).
        Returns a dict; missing keys indicate defaults should be used. A failed read raises: the
        defaults send, so treating an error as "no preferences" would override someone's opt-out."""
        if not self.client:
            return {}

        result = (
            self.client.table("user_alert_preferences")
            .select("*")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if result.data:
            row = dict(result.data[0])
            remember_zone(user_id, row.get("timezone"))
            return row
        return {}

    def load_ticker_alert_preferences(self, user_id: str, symbol: str) -> dict[str, Any]:
        """Load ticker-level alert preferences for a given user+symbol.
        Returns a dict; missing keys indicate defaults should be used. A failed read raises: the
        defaults send, so treating an error as "no preferences" would override someone's opt-out."""
        if not self.client:
            return {}

        result = (
            self.client.table("ticker_alert_preferences")
            .select("*")
            .eq("user_id", user_id)
            .eq("symbol", symbol)
            .limit(1)
            .execute()
        )
        if result.data:
            return dict(result.data[0])
        return {}

    def _proven_telegram(self, user_id: str, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Only chats the account has confirmed (migration 071). Without the table, none."""
        found = self.client.table("telegram_chat_proofs").select("chat_id").eq("user_id", user_id).execute()
        proven = {str(row.get("chat_id")) for row in found.data or []}
        kept = [row for row in rows if str(row.get("destination")) in proven]
        if len(kept) < len(rows):
            logger.warning("telegram not connected: %d channel row(s) skipped", len(rows) - len(kept))
        return kept

    def load_notification_channel(self, user_id: str, channel_type: str = "telegram") -> dict[str, Any] | None:
        """Load the active notification channel for a user (e.g., Telegram chat_id).
        Returns None if not found."""
        if not self.client:
            return None

        try:
            result = (
                self.client.table("notification_channels")
                .select("*")
                .eq("user_id", user_id)
                .eq("channel_type", channel_type)
                .eq("is_active", True)
                .execute()
            )
            rows = [dict(row) for row in result.data or []]
            if channel_type == "telegram" and rows:
                rows = self._proven_telegram(user_id, rows)
            if rows:
                return rows[0]
        except Exception as exc:
            # A swallowed error here silently drops the user's Telegram/WhatsApp channel -> no alert.
            logger.warning("load_notification_channel(%s) failed: %s", channel_type, type(exc).__name__)
        return None

    def load_company_events_window(self, start: date, end: date) -> list[dict[str, Any]]:
        """Every company_events row (earnings etc.) with event_date inside [start, end]: a read cut short loses the latest dates."""
        if not self.client:
            return []
        return _every_row(
            lambda: self.client.table("company_events")
            .select("event_id, event_date, event_type, ticker, title, importance")
            .gte("event_date", start.isoformat())
            .lte("event_date", end.isoformat())
            .order("event_date", desc=False)
            .order("event_id")
        )

    def load_upcoming_ipos(self, start: date, end: date) -> list[dict[str, Any]]:
        """ipos rows listing inside [start, end]."""
        if not self.client:
            return []
        result = (
            self.client.table("ipos")
            .select("symbol, company_name, ipo_date, exchange, status, provider_status, valuation_usd_m")
            .gte("ipo_date", start.isoformat())
            .lte("ipo_date", end.isoformat())
            .limit(100)
            .execute()
        )
        return list(result.data or [])

    def upsert_market_calendar_events(self, rows: list[dict[str, Any]]) -> int:
        """Idempotent upsert of macro calendar rows on the event_id unique key (a full
        unique constraint - migration 044 doctrine: never target a partial index)."""
        if not self.client or not rows:
            return 0
        # source_name/source_url/read_at (migration 119) are written only once the columns exist.
        upsert_with_provenance(self.client, "market_calendar_events", rows, on_conflict="event_id")
        return len(rows)

    def load_snapshot_value_at_or_after(self, key: str, start: datetime) -> float | None:
        """A numeric payload field from the EARLIEST market-context snapshot at/after
        `start` - the window-open baseline for benchmark and AUD-terms lines. None when
        no snapshot covers the window (history only accrues once captures land) - callers
        omit the line, never guess."""
        if not self.client:
            return None
        result = (
            self.client.table("market_context_snapshots")
            .select("payload")
            .gte("captured_at", start.isoformat())
            .order("captured_at", desc=False)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        payload = rows[0].get("payload") if rows else None
        value = payload.get(key) if isinstance(payload, dict) else None
        return float(value) if value is not None else None

    def load_latest_snapshot_value(self, key: str) -> float | None:
        """Same field from the most recent snapshot."""
        if not self.client:
            return None
        result = (
            self.client.table("market_context_snapshots")
            .select("payload")
            .order("captured_at", desc=True)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        payload = rows[0].get("payload") if rows else None
        value = payload.get(key) if isinstance(payload, dict) else None
        return float(value) if value is not None else None

    def load_latest_audusd(self) -> float | None:
        """AUD/USD from the most recent snapshot. None until the capture ships."""
        return self.load_latest_snapshot_value("audusd_price")

    def save_market_context_snapshot(
        self,
        payload: dict[str, Any],
        regime: str,
        fear_greed: int | None = None,
        vix: float | None = None,
    ) -> int:
        """Persist one market-context snapshot. Requires the market_context_snapshots
        table (sql/002_market_context.sql). No-op if Supabase is not configured."""
        if not self.client:
            return 0

        self.client.table("market_context_snapshots").insert(
            {
                # captured_at is NOT NULL with no column default - omitting it made every
                # insert violate the constraint, and the caller's broad exception guard
                # swallowed the failure, so the hourly macro archive stayed EMPTY while
                # the log said "skipped (non-fatal)". Same failure family as v0.41/v0.42.
                "captured_at": payload.get("captured_at") or datetime.now(timezone.utc).isoformat(),
                "payload": payload,
                "regime": regime,
                "fear_greed": fear_greed,
                "vix": vix,
            },
            returning=_NO_ECHO,
        ).execute()
        return 1

    # ------------------------------------------------------------------
    # Outcome labeling + digest support (nightly maintenance job)

    def load_signals_for_outcomes(
        self,
        since: datetime,
        statuses: tuple[str, ...],
        timeframe: str,
    ) -> list[dict[str, Any]]:
        """Signals worth labeling with forward returns: every setup within the lookback window."""
        if not self.client:
            return []
        rows = _every_row(
            lambda: self.client.table("stock_signals")
            .select("symbol, candle_time, signal_type, signal_status, signal_score")
            .in_("signal_status", list(statuses))
            .eq("timeframe", timeframe)
            .gte("candle_time", since.isoformat())
            .order("candle_time", desc=False)
            .order("symbol", desc=False)
        )
        return [dict(row) for row in rows]

    def load_saved_outcomes(self, since: datetime) -> list[dict[str, Any]]:
        """Every outcome saved for a setup since `since`, with its figures: the nightly job leaves a saved figure
        as it is. Before migration 124 there are no yardstick columns, so it is read again without them."""
        if not self.client:
            return []
        keys = "symbol, signal_candle_time, signal_type, signal_status, sample_horizon_bars"
        returns = ", ".join(f"return_{h}" for h in ("1d", "5d", "20d", "60d"))
        yardsticks = ", ".join(f"{kind}_return_{h}" for kind in ("scan", "index") for h in ("1d", "5d", "20d", "60d"))

        def read(columns: str) -> list[dict[str, Any]]:
            return _every_row(
                lambda: self.client.table("signal_outcomes")
                .select(columns)
                .gte("signal_candle_time", since.isoformat())
                .order("signal_candle_time", desc=False)
                .order("id", desc=False)
            )

        try:
            return [dict(row) for row in read(f"{keys}, {returns}, {yardsticks}")]
        except Exception as exc:  # noqa: BLE001 - only the missing-column case is read again; the rest re-raises
            text = str(exc)
            if not ("does not exist" in text or "schema cache" in text) or "_return_" not in text:
                raise
            return [dict(row) for row in read(f"{keys}, {returns}")]

    def load_existing_outcome_keys(self, since: datetime) -> set[tuple[str, str, str, str]]:
        """Keys already labeled, so the nightly job stays idempotent and cheap."""
        if not self.client:
            return set()
        result = (
            self.client.table("signal_outcomes")
            .select("symbol, signal_candle_time, signal_type, signal_status")
            .gte("signal_candle_time", since.isoformat())
            .execute()
        )
        return {
            (
                str(row["symbol"]),
                str(row["signal_candle_time"]),
                str(row["signal_type"]),
                str(row["signal_status"]),
            )
            for row in (result.data or [])
        }

    def first_close_at_or_after(self, symbol: str, timeframe: str, start: datetime) -> float | None:
        """Close of the earliest stored candle at/after `start` - the period-start baseline
        the review job measures from. Same stored-candle source the scores used, so every
        published performance number is reproducible. None when no candle covers the window."""
        if not self.client:
            return None
        result = (
            self.client.table("stock_candles")
            .select("close")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gte("candle_time", start.isoformat())
            .order("candle_time", desc=False)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        value = rows[0].get("close") if rows else None
        return float(value) if value is not None else None

    def last_close_between(self, symbol: str, timeframe: str, start: datetime, end: datetime) -> tuple[datetime, float] | None:
        """(time, close) of the newest stored candle from `start` up to, and not including, `end`: where a review of a
        name that ended stops. None when no candle covers it."""
        if not self.client:
            return None
        rows = (
            self.client.table("stock_candles")
            .select("candle_time, close")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gt("close", 0)
            .gte("candle_time", start.isoformat())
            .lt("candle_time", end.isoformat())
            .order("candle_time", desc=True)
            .limit(1)
            .execute()
            .data
            or []
        )
        return (datetime.fromisoformat(str(rows[0]["candle_time"]).replace("Z", "+00:00")), float(rows[0]["close"])) if rows else None

    def latest_stored_candle(self, symbol: str, timeframe: str) -> tuple[datetime, float] | None:
        """(time, close) of the newest stored candle with a usable close, or None when none is stored. One
        row: the scan compares the provider's price with it before storing anything (ticker_health)."""
        if not self.client:
            return None
        result = (
            self.client.table("stock_candles")
            .select("candle_time, close")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gt("close", 0)
            .order("candle_time", desc=True)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows or rows[0].get("close") is None:
            return None
        return datetime.fromisoformat(str(rows[0]["candle_time"]).replace("Z", "+00:00")), float(rows[0]["close"])

    def latest_close(self, symbol: str, timeframe: str) -> float | None:
        """Close of the newest stored candle, when it is recent enough to be what the name is worth now. None when
        never scanned, or when the name stopped: a review to 31 December must not end on October's last price."""
        if not self.client:
            return None
        result = (
            self.client.table("stock_candles")
            .select("close")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gte("candle_time", (datetime.now(timezone.utc) - CLOSE_MAX_AGE).isoformat())
            .order("candle_time", desc=True)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        value = rows[0].get("close") if rows else None
        return float(value) if value is not None else None

    def load_candles_from(self, symbol: str, timeframe: str, start: datetime) -> list[Candle]:
        """Stored candles from `start` onward (ascending). Outcomes are computed from the
        SAME stored candles the score used, so every published number is reproducible."""
        if not self.client:
            return []
        rows = _every_row(
            lambda: self.client.table("stock_candles")
            .select("symbol, timeframe, candle_time, open, high, low, close, adjusted_close, volume, source")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gte("candle_time", start.isoformat())
            .order("candle_time", desc=False)
        )
        candles: list[Candle] = []
        for row in rows:
            candles.append(
                Candle(
                    symbol=str(row["symbol"]),
                    timeframe=str(row["timeframe"]),
                    candle_time=datetime.fromisoformat(str(row["candle_time"])),
                    open=float(row["open"]) if row.get("open") is not None else None,
                    high=float(row["high"]) if row.get("high") is not None else None,
                    low=float(row["low"]) if row.get("low") is not None else None,
                    close=float(row["close"]) if row.get("close") is not None else None,
                    adjusted_close=float(row["adjusted_close"]) if row.get("adjusted_close") is not None else None,
                    volume=float(row["volume"]) if row.get("volume") is not None else None,
                    source=str(row.get("source") or "supabase"),
                )
            )
        return candles

    def load_closes_from(self, symbol: str, timeframe: str, start: datetime) -> list[tuple[datetime, float | None]]:
        """(candle time, close) from `start` onward: only what the yardsticks need, a fraction of a full candle read."""
        if not self.client:
            return []
        rows = _every_row(
            lambda: self.client.table("stock_candles")
            .select("candle_time, close")
            .eq("symbol", symbol)
            .eq("timeframe", timeframe)
            .gte("candle_time", start.isoformat())
            .order("candle_time", desc=False)
        )
        return [
            (datetime.fromisoformat(str(row["candle_time"])), float(row["close"]) if row.get("close") is not None else None)
            for row in rows
        ]

    def load_outcomes_without_yardsticks(self) -> list[dict[str, Any]]:
        """Stored outcomes that carry no scan average yet: their keys, the score the table requires, and their
        figures as saved, so a yardstick is only ever added, never changed."""
        if not self.client:
            return []
        rows = _every_row(
            lambda: self.client.table("signal_outcomes")
            .select(
                "symbol, signal_candle_time, signal_type, signal_status, signal_score, sample_horizon_bars, "
                + ", ".join(f"{kind}_{h}" for kind in ("return", "scan_return", "index_return") for h in ("1d", "5d", "20d", "60d"))
            )
            .is_("scan_return_1d", "null")
            .order("signal_candle_time", desc=False)
            .order("id", desc=False)
        )
        return [dict(row) for row in rows]

    def save_signal_outcomes(self, records: list[dict[str, Any]]) -> int:
        if not self.client or not records:
            return 0
        # Columns a later migration adds: until it is applied the batch is written without them (logged once), so a
        # deploy that lands first costs only those columns, never the night's labels.
        optional = {"entry_price": 121, "scan_return_": 124, "index_return_": 124}
        dropped: set[str] = set()
        for start in range(0, len(records), _WRITE_BATCH):
            batch = records[start : start + _WRITE_BATCH]
            while True:
                rows = [{k: v for k, v in row.items() if not k.startswith(tuple(dropped))} for row in batch]
                try:
                    self.client.table("signal_outcomes").upsert(
                        rows,
                        on_conflict="symbol,signal_candle_time,signal_type,signal_status",
                        returning=_NO_ECHO,
                    ).execute()
                    break
                except Exception as exc:  # noqa: BLE001 - only the missing-column case is handled; the rest re-raises
                    text = str(exc)
                    missing = str(getattr(exc, "code", "") or "") in ("PGRST204", "42703") or "does not exist" in text or "schema cache" in text
                    named = [column for column in optional if column in text and column not in dropped]
                    if not (missing and named):
                        raise
                    # One migration adds its columns together, so they are left out together.
                    migration = optional[named[0]]
                    dropped |= {column for column, number in optional.items() if number == migration}
                    logger.warning("signal_outcomes columns from migration %s are not there yet: writing without them.", migration)
        return len(records)

    def followup_already_sent(self, symbol: str, signal_candle_time_iso: str) -> bool:
        """One follow-up per signal, forever - deduped against the alert log by the
        exact signal candle time carried in the alert payload."""
        if not self.client:
            return False
        result = (
            self.client.table("stock_alerts")
            .select("id")
            .eq("symbol", symbol)
            .eq("alert_type", "signal_followup")
            .eq("payload->>signal_candle_time", signal_candle_time_iso)
            .limit(1)
            .execute()
        )
        return bool(result.data)

    def load_alerts_since(self, since: datetime, user_id: str | None = None) -> list[dict[str, Any]]:
        """Alerts recorded since `since` - the digest's raw material."""
        if not self.client:
            return []
        query = (
            self.client.table("stock_alerts")
            .select("symbol, alert_type, sent_status, created_at, user_id")
            .gte("created_at", since.isoformat())
        )
        if user_id is not None:
            query = query.eq("user_id", user_id)
        result = query.order("created_at", desc=False).limit(500).execute()
        return [dict(row) for row in (result.data or [])]

    def load_latest_signals_snapshot(self, timeframe: str, since: datetime) -> list[dict[str, Any]]:
        """Most recent signal row per symbol within the window (client-side dedupe). `statuses` is every status
        the symbol had at any reading in the window, so a week can be told from its last hour."""
        if not self.client:
            return []
        rows = _every_row(
            lambda: self.client.table("stock_signals")
            .select("symbol, candle_time, signal_status, signal_score, signal_score_delta")
            .eq("timeframe", timeframe)
            .gte("candle_time", since.isoformat())
            .order("candle_time", desc=True)
            .order("symbol")
        )
        latest_by_symbol: dict[str, dict[str, Any]] = {}
        for row in rows:
            symbol = str(row["symbol"])
            if symbol not in latest_by_symbol:
                latest_by_symbol[symbol] = {**row, "statuses": []}
            seen = latest_by_symbol[symbol]["statuses"]
            if row["signal_status"] not in seen:
                seen.append(row["signal_status"])
        return list(latest_by_symbol.values())
