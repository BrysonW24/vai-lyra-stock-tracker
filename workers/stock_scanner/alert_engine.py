from __future__ import annotations

from dataclasses import dataclass
import re
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from workers.stock_scanner.config import Settings
from workers.stock_scanner.market_hours import follows
from workers.stock_scanner.models import DEFAULT_MOVE_STEPS, PortfolioOverlay, SignalResult, WatchlistOverlay


@dataclass(frozen=True)
class AlertDecision:
    should_send: bool
    symbol: str
    alert_type: str
    channel: str
    reason: str
    cooldown_hours: int
    payload: dict[str, Any]
    user_id: str | None = None  # Multi-user: which user to send to


def signal_alert_decision(signal: SignalResult, previous_signal: dict[str, Any] | None, settings: Settings) -> AlertDecision:
    previous_status = previous_signal.get("signal_status") if previous_signal else None
    previous_score_raw = previous_signal.get("signal_score") if previous_signal else None
    previous_score = float(previous_score_raw) if previous_score_raw is not None else None
    score_delta = signal.signal_score_delta

    if signal.signal_status == "invalidated":
        return AlertDecision(True, signal.symbol, "signal_invalidated", "telegram", "Signal invalidated after prior setup.", 6, signal.raw_payload, user_id=None)

    if signal.signal_status == "strong_setup" and previous_status != "strong_setup":
        return AlertDecision(True, signal.symbol, "strong_setup", "telegram", "New strong setup.", 6, signal.raw_payload, user_id=None)

    if previous_score is not None and score_delta is not None and score_delta >= settings.signal_change_threshold:
        return AlertDecision(True, signal.symbol, "score_jump", "telegram", "Score jumped above configured threshold.", 6, signal.raw_payload, user_id=None)

    if settings.enable_watchlist_alerts and signal.signal_status == "watchlist_setup" and previous_status != "watchlist_setup":
        return AlertDecision(True, signal.symbol, "watchlist_upgrade", "telegram", "Ticker entered watchlist setup.", 12, signal.raw_payload, user_id=None)

    return AlertDecision(False, signal.symbol, "none", "telegram", "No meaningful alert state change.", 6, signal.raw_payload, user_id=None)


def _set_on(overlay: WatchlistOverlay) -> str:
    """" on 3 December" (Sydney date, with the year once it is not this one), or "" when no date is held."""
    try:
        stamped = datetime.fromisoformat(str(overlay.explanation.get("target_price_set_at")).replace("Z", "+00:00"))
    except ValueError:
        return ""
    zone = ZoneInfo("Australia/Sydney")
    day = stamped.astimezone(zone)
    year = "" if day.year == overlay.candle_time.astimezone(zone).year else f" {day.year}"
    return f" on {day.day} {day:%B}{year}"


_US_SYMBOL = re.compile(r"^[A-Z][A-Z0-9-]*$")


def _price(value: float, symbol: str) -> str:
    """A price with its currency where the symbol says it for certain: A$ on the ASX (.AX), US$ for a plain
    US symbol. Any other listing keeps the bare $ it had, since its currency is not known here."""
    upper = symbol.upper()
    prefix = "A$" if upper.endswith(".AX") else "US$" if _US_SYMBOL.match(upper) else "$"
    return f"{prefix}{value:,.2f}"


def reader_level_decisions(
    overlays: list[WatchlistOverlay],
    previous_close: dict[str, float | None],
    previous_time: dict[str, datetime | None] | None = None,
) -> list[AlertDecision]:
    """A level the reader set on a watched name, crossed between the last two hourly closes. The words report
    their own rule and what the price did: never what to do about it.

    `previous_time` is when the bar behind each previous close began. The scanner always gives it, and a
    crossing is then called only when that bar is the completed hour just before this one
    (market_hours.follows): with an hour missing in between, the pair says nothing and the next clean
    pair decides. Without it the two closes are taken as given."""
    decisions: list[AlertDecision] = []
    for overlay in overlays:
        level = overlay.explanation.get("target_price")
        now, before = overlay.current_price, previous_close.get(overlay.symbol)
        if not level or now is None or before is None:
            continue
        if previous_time is not None and not follows(overlay.symbol, previous_time.get(overlay.symbol), overlay.candle_time):
            continue
        side = "below" if before >= level > now else "above" if before <= level < now else None
        if not side:
            continue
        decisions.append(
            AlertDecision(
                should_send=True,
                symbol=overlay.symbol,
                alert_type=f"reader_level_{side}",
                channel="multi_channel",
                reason=f"{overlay.symbol} closed the hour at {_price(now, overlay.symbol)}, {side} the {_price(level, overlay.symbol)} level you set{_set_on(overlay)}{overlay.explanation.get('level_note', '')}.",
                cooldown_hours=12,
                payload={
                    "target_price": level,
                    "current_price": now,
                    # Kept as figures of their own, so the short message is drawn from them and not from the sentence.
                    "target_price_set_at": overlay.explanation.get("target_price_set_at"),
                    "level_note": str(overlay.explanation.get("level_note", "")).strip(),
                    # The hour read. A message held overnight says this day, not the day it arrives.
                    "candle_time": overlay.candle_time.isoformat(),
                    "dedupe_key": f"reader_level:{overlay.symbol}:{side}:{level:.2f}:{overlay.candle_time:%Y-%m-%d}",
                },
                user_id=overlay.user_id,
            )
        )
    return decisions


# The loudest first: what a holding is told when its lots read differently.
_RISKS = ("invalidated", "elevated_risk", "overextended")


def _whole_move(lots: list[PortfolioOverlay]) -> float | None:
    """The move of all of a holding's lots on what was paid for them. A lot with no cost saved is not in it."""
    costed = [lot for lot in lots if lot.unrealised_pl is not None and lot.unrealised_pl_pct is not None]
    if len(costed) < 2:
        return costed[0].unrealised_pl_pct if costed else None
    gain = sum(lot.unrealised_pl for lot in costed)
    cost = sum(lot.market_value for lot in costed) - gain
    return gain / cost * 100 if cost > 0 else None


def portfolio_alert_decisions(overlays: list[PortfolioOverlay]) -> list[AlertDecision]:
    """One reading a holding. Bought on several days it is several lots, and a lot's own gain is not the holding's."""
    decisions: list[AlertDecision] = []
    holdings: dict[tuple[str | None, str], list[PortfolioOverlay]] = {}
    for overlay in overlays:
        holdings.setdefault((overlay.user_id, overlay.symbol), []).append(overlay)
    for lots in holdings.values():
        overlay = min(lots, key=lambda lot: _RISKS.index(lot.risk_state) if lot.risk_state in _RISKS else len(_RISKS))
        move = _whole_move(lots)
        uncosted = any(lot.unrealised_pl_pct is None for lot in lots)
        if overlay.risk_state in _RISKS:
            decisions.append(
                AlertDecision(
                    should_send=True,
                    symbol=overlay.symbol,
                    alert_type="portfolio_risk",
                    channel="telegram",
                    reason=f"Portfolio holding {overlay.symbol} entered {overlay.risk_state}.",
                    cooldown_hours=6,
                    payload=overlay.explanation,
                    user_id=overlay.user_id,
                )
            )
        for threshold in crossed_thresholds_from_current(move):
            direction = "up" if threshold > 0 else "down"
            decisions.append(
                AlertDecision(
                    should_send=True,
                    symbol=overlay.symbol,
                    alert_type=f"portfolio_price_move_{direction}_{abs(threshold)}",
                    channel="multi_channel",
                    reason=f"Portfolio holding {overlay.symbol} moved {move:.1f}% from cost basis, crossing {threshold:+d}%."
                    + (" Lots with no cost saved are not in this figure." if uncosted else ""),
                    cooldown_hours=24 * 30,
                    payload={
                        **overlay.explanation,
                        "threshold_pct": threshold,
                        "current_move_pct": move,
                        "current_price": overlay.current_price,
                        "candle_time": overlay.candle_time.isoformat(),
                        "uncosted_lots": uncosted,
                        "dedupe_key": f"portfolio_price_move:{overlay.symbol}:{direction}:{abs(threshold)}",
                    },
                    user_id=overlay.user_id,
                )
            )
    return decisions


RULE_MET_COOLDOWN_HOURS = 12


def rule_met_is_news(overlay: WatchlistOverlay, untold: set[str] | None) -> bool:
    """Whether a met rule is put forward to be told. `untold` holds the watch ids whose present run
    of being met began with a change on record and has not been told yet (load_untold_rules). The
    twelve hour cooldown still stands in front of the send, so a change that lands inside it waits:
    it is put forward again on every scan, and goes once when the cooldown ends, if the rule is still
    met then. Once told, the run leaves `untold` and nothing more is sent until the rule stops being
    met and is met again. With no set at all the caller compares against its own baseline (added
    names), and every met rule is put to it."""
    if overlay.watchlist_trigger_state != "triggered":
        return False
    return untold is None or (overlay.watchlist_item_id or "") in untold


def watchlist_alert_decisions(
    overlays: list[WatchlistOverlay],
    settings: Settings,
    untold: set[str] | None = None,
) -> list[AlertDecision]:
    if not settings.enable_watchlist_alerts:
        return []

    decisions: list[AlertDecision] = []
    for overlay in overlays:
        if rule_met_is_news(overlay, untold):
            decisions.append(
                AlertDecision(
                    should_send=True,
                    symbol=overlay.symbol,
                    alert_type="watchlist_upgrade",
                    channel="telegram",
                    reason=f"Watchlist item {overlay.symbol} triggered.",
                    cooldown_hours=RULE_MET_COOLDOWN_HOURS,
                    payload={
                        **overlay.explanation,
                        # One key per rule, alert type and bar: the router tells a key once, for ever.
                        "dedupe_key": f"watchlist_upgrade:{overlay.symbol}:{overlay.watchlist_item_id or 'none'}:{int(overlay.candle_time.timestamp())}",
                    },
                    user_id=overlay.user_id,
                )
            )
        reference_price = overlay.explanation.get("reference_price")
        current_price = overlay.current_price
        move_pct = pct_move_from_reference(current_price, reference_price)
        for threshold in crossed_thresholds_from_current(move_pct, overlay.explanation.get("movement_alert_pcts")):
            direction = "up" if threshold > 0 else "down"
            decisions.append(
                AlertDecision(
                    should_send=True,
                    symbol=overlay.symbol,
                    alert_type=f"watchlist_price_move_{direction}_{abs(threshold)}",
                    channel="multi_channel",
                    reason=f"Watchlist item {overlay.symbol} moved {move_pct:.1f}% from its add-time price, crossing {threshold:+d}%.",
                    cooldown_hours=24 * 30,
                    payload={
                        **overlay.explanation,
                        "threshold_pct": threshold,
                        "current_move_pct": move_pct,
                        "current_price": current_price,
                        "candle_time": overlay.candle_time.isoformat(),
                        "dedupe_key": f"watchlist_price_move:{overlay.symbol}:{direction}:{abs(threshold)}",
                    },
                    user_id=overlay.user_id,
                )
            )
    return decisions


def pct_move_from_reference(current_price: float | None, reference_price: Any) -> float | None:
    try:
        reference = float(reference_price)
    except (TypeError, ValueError):
        return None
    if current_price is None or reference <= 0:
        return None
    return ((float(current_price) - reference) / reference) * 100


def normalise_thresholds(thresholds: Any = None) -> list[int]:
    if not thresholds:
        thresholds = DEFAULT_MOVE_STEPS
    out: set[int] = set()
    for raw in thresholds:
        try:
            value = int(raw)
        except (TypeError, ValueError):
            continue
        if value != 0:
            out.add(value)
    return sorted(out)


def crossed_thresholds_from_current(current_pct: float | None, thresholds: Any = None) -> list[int]:
    if current_pct is None:
        return []
    return [
        threshold
        for threshold in normalise_thresholds(thresholds)
        if (threshold > 0 and current_pct >= threshold) or (threshold < 0 and current_pct <= threshold)
    ]


_MOVE_STEP = re.compile(r"^(portfolio|watchlist)_price_move_(up|down)_(\d+)$")


def one_alert_per_reading(decisions: list[AlertDecision]) -> list[AlertDecision]:
    """One reading sends one alert. A move that passes several steps between two scans (a gap from 3%
    down to 10.4% down passes both -5 and -10) keeps only the deepest of them. Every other decision is
    kept as it is, in the order it came."""
    deepest: dict[tuple, tuple[int, AlertDecision]] = {}
    for decision in decisions:
        step = _MOVE_STEP.match(decision.alert_type)
        if not step:
            continue
        key = (decision.user_id, decision.symbol, step[1], step[2])
        if key not in deepest or int(step[3]) > deepest[key][0]:
            deepest[key] = (int(step[3]), decision)
    kept = {id(decision) for _, decision in deepest.values()}
    return [decision for decision in decisions if id(decision) in kept or not _MOVE_STEP.match(decision.alert_type)]


def covering_alert_types(decision: AlertDecision) -> list[str]:
    """The alerts that have already told a reader of this move: its own step and every deeper one the
    same way. A name told it is 10% down is not then told it is 5% down when it comes part of the way
    back. Any other kind of alert is covered only by itself."""
    step = _MOVE_STEP.match(decision.alert_type)
    if not step:
        return [decision.alert_type]
    family, direction, size = step[1], step[2], int(step[3])
    sign = 1 if direction == "up" else -1
    steps = normalise_thresholds(decision.payload.get("movement_alert_pcts") if family == "watchlist" else None)
    deeper = sorted({size} | {abs(value) for value in steps if value * sign >= size})
    return [f"{family}_price_move_{direction}_{value}" for value in deeper]


# DEFAULT_NOTIFICATION_PREFERENCES in src/lib/notifications/types.ts, in minutes since midnight.
DEFAULT_QUIET_START, DEFAULT_QUIET_END = 22 * 60, 7 * 60


def _minutes_of_day(value: object) -> int | None:
    """"22:30" or the database's "22:30:00" as minutes since midnight; None when it is not a time."""
    match = re.match(r"\s*([01]?\d|2[0-3]):([0-5]\d)", value) if isinstance(value, str) else None
    return int(match[1]) * 60 + int(match[2]) if match else None


def in_quiet_hours(user_prefs: dict[str, Any], current_time: datetime | None = None) -> bool:
    """Whether it is quiet hours for this reader now - the same rule as the router
    (src/lib/notifications/router.ts): the reader's off switch wins, the minutes count, a window that
    starts when it ends is empty, and a reader with nothing saved gets 22:00 to 07:00.

    The window is wall-clock time in the READER'S zone (default Australia/Sydney), not server UTC.

    Quiet hours never decide WHETHER a message goes. The worker has nowhere to hold one, and most
    alerts fire once, on a transition, so a skipped one is lost. A direct send inside the window
    goes without a sound; delivery through the router is held there and released.
    """
    if user_prefs.get("quiet_hours_enabled") is False:
        return False
    current_time = current_time or datetime.now(timezone.utc)
    try:
        local_now = current_time.astimezone(ZoneInfo(user_prefs.get("timezone") or "Australia/Sydney"))
    except Exception:  # noqa: BLE001 - unknown tz string falls back to the raw time, never fatal
        local_now = current_time
    quiet_start = _minutes_of_day(user_prefs.get("quiet_start"))
    quiet_end = _minutes_of_day(user_prefs.get("quiet_end"))
    quiet_start = DEFAULT_QUIET_START if quiet_start is None else quiet_start
    quiet_end = DEFAULT_QUIET_END if quiet_end is None else quiet_end
    now_minutes = local_now.hour * 60 + local_now.minute
    if quiet_start <= quiet_end:  # equal is an empty window
        return quiet_start <= now_minutes < quiet_end
    return now_minutes >= quiet_start or now_minutes < quiet_end  # wraps midnight


def should_send_alert_to_user(
    user_prefs: dict[str, Any],
    ticker_prefs: dict[str, Any],
    alert_type: str,
    current_time: datetime | None = None,
) -> tuple[bool, str]:
    """Determine whether to send an alert to a user based on their preferences.

    Quiet hours are not a gate here: see `in_quiet_hours`.

    Args:
        user_prefs: User-level alert preferences
        ticker_prefs: Ticker-level alert preferences for this symbol
        alert_type: The type of alert being sent
        current_time: For testing; defaults to datetime.now(timezone.utc)

    Returns (should_send: bool, reason: str).
    """
    if current_time is None:
        current_time = datetime.now(timezone.utc)

    # On briefings only, the one alert about a stock is a level the reader set. The switches below still apply.
    if user_prefs.get("frequency") == "briefings_only" and not alert_type.startswith("reader_level_"):
        return False, "Scheduled briefings only"

    # Check user-level alerts_enabled
    if not user_prefs.get("alerts_enabled", True):
        return False, "User alerts disabled globally"

    # Check if ticker is muted
    if ticker_prefs.get("is_muted"):
        muted_until = ticker_prefs.get("muted_until")
        if muted_until:
            muted_until_dt = datetime.fromisoformat(muted_until) if isinstance(muted_until, str) else muted_until
            if current_time < muted_until_dt:
                return False, f"Ticker muted until {muted_until_dt.isoformat()}"

    # Check per-type alert toggles
    if alert_type.startswith("watchlist_price_move") and not user_prefs.get("watchlist_movement_alerts", True):
        return False, "Watchlist movement alerts disabled for user"
    if alert_type.startswith("portfolio_price_move") and not user_prefs.get("portfolio_movement_alerts", True):
        return False, "Portfolio movement alerts disabled for user"
    if alert_type == "portfolio_risk" and not user_prefs.get("portfolio_risk_enabled", True):
        return False, "Portfolio risk alerts disabled for user"
    if alert_type == "watchlist_upgrade" and not user_prefs.get("watchlist_trigger_enabled", True):
        return False, "Watchlist trigger alerts disabled for user"
    # Signal-alert toggles map to the user_alert_preferences columns (not an enable_* key).
    if alert_type == "strong_setup" and not user_prefs.get("strong_setup_enabled", True):
        return False, "Strong-setup alerts disabled for user"
    if alert_type == "score_jump" and not user_prefs.get("score_jump_enabled", True):
        return False, "Score-jump alerts disabled for user"
    if alert_type == "signal_invalidated" and not user_prefs.get("invalidation_enabled", True):
        return False, "Invalidation alerts disabled for user"

    alert_toggle_key = f"enable_{alert_type}"
    if alert_toggle_key in user_prefs and not user_prefs[alert_toggle_key]:
        return False, f"Alert type {alert_type} disabled for user"

    # Check ticker-level score thresholds
    min_signal_score = ticker_prefs.get("min_signal_score")
    min_score_delta = ticker_prefs.get("min_score_delta")
    # Note: actual score/delta checking is done by the caller with the signal object

    return True, "All alert gates passed"
