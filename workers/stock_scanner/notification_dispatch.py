from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from workers.stock_scanner.config import Settings
from workers.stock_scanner.reader_day import reader_date


@dataclass(frozen=True)
class DispatchResult:
    attempted: bool
    ok: bool
    deduped: bool = False
    error_message: str | None = None
    response: dict | None = None
    # Whether at least one channel actually delivered. None = the router did not say (an older
    # response shape), in which case an accepted dispatch is taken as delivered.
    delivered: bool | None = None

    @property
    def reached_someone(self) -> bool:
        """True only when this dispatch put a message in front of a person.

        `ok` is not that. The router answers ok=True when it ACCEPTS an event and then suppresses
        it - the account is muted, the alert is under the user's relevance floor, no channel is
        connected. Every caller used to count `ok and not deduped` as "sent", so for eleven weeks
        (2026-07-17 to 2026-10-05) the operator's account sat on "mute all", not one alert was
        delivered, and the alert log recorded 19,736 of them as sent while the dashboard reported
        hundreds of alerts sent a week.
        """
        if not self.ok or self.deduped:
            return False
        return True if self.delivered is None else self.delivered

    @property
    def log_status(self) -> str:
        """What to record in the alert log: 'sent' (reached someone), 'suppressed' (accepted, then
        held back by the user's own settings), or 'failed' (the dispatch itself errored)."""
        if not self.ok:
            return "failed"
        return "suppressed" if self.delivered is False else "sent"


def classify_dispatch(result: DispatchResult) -> str:
    """One word for what a dispatch did: 'reached', 'deduped', 'failed' or 'suppressed'.
    'suppressed' = the router accepted it and then held it back (the reader's mute, relevance
    floor, no connected channel); 'failed' = the dispatch itself errored."""
    if not result.ok:
        return "failed"
    if result.deduped:
        return "deduped"
    return "reached" if result.reached_someone else "suppressed"


def log_dispatch_outcome(logger, job: str, user_id: str, result: DispatchResult, **extra: object) -> str:
    """Log one line for one reader's dispatch and return its classification. Outcome flags only:
    never the title or body, and the reader is an opaque account id (no email). `extra` is for
    non-sensitive labels such as a ticker or an event kind."""
    kind = classify_dispatch(result)
    labels = "".join(f" {key}={value}" for key, value in extra.items())
    # A dispatch that errored is a warning in the log; the rest are routine.
    response = result.response or {}
    # route_reason is the router's own fixed label for a held-back message ("daily digest disabled", "the day's
    # 2 scheduled messages have gone"): the why behind outcome=suppressed. Never the message.
    (logger.warning if kind == "failed" else logger.info)(
        "%s dispatch: user=%s%s outcome=%s ok=%s deduped=%s delivered_channels=%s suppressed_channels=%s route_reason=%s error=%s",
        job,
        user_id,
        labels,
        kind,
        result.ok,
        result.deduped,
        response.get("deliveredChannels"),
        response.get("suppressedChannels"),
        response.get("routeReason"),
        result.error_message,
    )
    return kind


def log_dispatch_skip(logger, job: str, user_id: str, reason: str, **extra: object) -> str:
    """The line for a reader a job did NOT send to, in the same shape as log_dispatch_outcome, so one
    grep for "dispatch: user=" lists every reader with what happened to them. `reason` is a fixed label
    (prefs_unreadable, digest_off, slot_taken, ...), never message text; the reader is the opaque id."""
    labels = "".join(f" {key}={value}" for key, value in extra.items())
    logger.info("%s dispatch: user=%s%s outcome=skipped reason=%s", job, user_id, labels, reason)
    return f"skipped:{reason}"


def tally_outcomes(outcomes: Mapping[str, int]) -> str:
    """One end-of-job line from the per-reader outcomes: `daily_digest reached=2, weekly_report
    skipped:weekly_off=1`, or `none` when the job looked at no reader."""
    return ", ".join(f"{key}={count}" for key, count in sorted(outcomes.items())) or "none"


def alert_type_to_notification_type(alert_type: str) -> str:
    if alert_type.startswith(("watchlist_price_move", "reader_level_")):
        return "watchlist_price_move"
    if alert_type.startswith("portfolio_price_move"):
        return "portfolio_price_move"
    if alert_type == "portfolio_risk":
        return "portfolio_risk"
    if alert_type == "signal_invalidated":
        return "signal_alert"
    if alert_type in {"strong_setup", "score_jump", "watchlist_upgrade"}:
        return "signal_alert"
    return "signal_alert"


def dispatch_notification(
    settings: Settings,
    *,
    user_id: str | None,
    symbol: str,
    alert_type: str,
    title: str,
    body: str,
    reason: str,
    payload: dict,
    relevance_score: float = 100,
    notification_type: str | None = None,
    url: str | None = None,
    performance_pct: float | None = None,
) -> DispatchResult:
    """POST one event to the JS notification router. `notification_type` overrides the
    alert_type mapping for event families that have no scanner alert_type (daily_digest,
    weekly_report, signal_followup); `url` overrides the deep link the same way.
    `performance_pct` is the engine-measured period return for outcome-reporting types
    (the periodic reviews, closed trades) - it drives the renderer's performance badge,
    so only pass a number actually computed from stored candles/positions."""
    if not user_id or not settings.notification_dispatch_url or not settings.notification_dispatch_secret:
        return DispatchResult(attempted=False, ok=False, error_message="notification dispatch not configured")

    if notification_type is None:
        notification_type = alert_type_to_notification_type(alert_type)
    day = reader_date(user_id=user_id).isoformat()  # the reader's calendar day, not UTC
    dedupe_key = payload.get("dedupe_key") or f"{notification_type}:{symbol}:{alert_type}:{day}"
    if url is None:
        url = "/portfolio" if notification_type.startswith("portfolio") else "/watchlist" if notification_type.startswith("watchlist") else f"/tickers/{symbol}"

    request_body = {
        "userId": user_id,
        "type": notification_type,
        "severity": "high" if notification_type in {"portfolio_risk", "portfolio_price_move"} else "medium",
        "title": title,
        "body": body,
        "triggerReason": reason,
        "symbol": symbol,
        "relatedEntityType": "symbol",
        "relatedEntityId": symbol,
        "relevanceScore": relevance_score,
        "url": url,
        "payload": payload,
        "dedupeKey": dedupe_key,
    }
    if performance_pct is not None:
        request_body["performancePct"] = performance_pct

    req = Request(
        settings.notification_dispatch_url,
        data=json.dumps(request_body).encode("utf-8"),
        headers={
            "content-type": "application/json",
            "x-notification-secret": settings.notification_dispatch_secret,
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=8) as response:
            raw = response.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            delivered_channels = parsed.get("deliveredChannels")
            return DispatchResult(
                attempted=True,
                ok=bool(parsed.get("ok", response.status < 400)),
                deduped=bool(parsed.get("deduped")),
                error_message="; ".join(parsed.get("errors") or []) or parsed.get("error"),
                response=parsed,
                delivered=bool(delivered_channels) if isinstance(delivered_channels, list) else None,
            )
    except HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")[:300]
        return DispatchResult(attempted=True, ok=False, error_message=f"dispatch http {exc.code}: {body_text}")
    except (URLError, TimeoutError, json.JSONDecodeError) as exc:
        return DispatchResult(attempted=True, ok=False, error_message=f"dispatch failed: {exc}")
