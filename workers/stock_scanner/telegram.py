from __future__ import annotations

from dataclasses import dataclass

import requests

from workers.stock_scanner.config import Settings
from workers.stock_scanner.delivery_kind import recovery_on, tag_reason
from workers.stock_scanner.models import SignalResult, Ticker
from workers.stock_scanner.score_label import SCORE_FROM_HOURLY, SCORE_UNTESTED


@dataclass(frozen=True)
class TelegramResult:
    sent_status: str
    error_message: str | None = None
    # Telegram's id for the message it delivered (None when it was not delivered, or the reply
    # carried no id) - what a feedback tap or a reply points back at.
    message_id: int | None = None


# The engine's state names are never sent as they are: "buy review", "do not add" and "hold" read as
# steps to take, and Lyra never tells a reader to buy. The same words as the web's stateLabel.
_STATE_FACT = {
    "buy_review": "setup open",
    "do_not_add": "weakening",
    "hold": "no signal",
    "trim_review": "extended",
    "sell_review": "setup broken",
}


def measured_state(action_state: str | None) -> str:
    state = action_state or ""
    return _STATE_FACT.get(state, state.replace("_", " "))


def _about_the_score(signal: SignalResult) -> str:
    """Once a message: which prices the score is from, and that it has not passed its market test.
    A name scanned on other bars is not called hourly."""
    hourly = f"{SCORE_FROM_HOURLY}\n" if signal.timeframe == "1h" else ""
    return f"{hourly}{SCORE_UNTESTED}\n\n"


def build_telegram_message(signal: SignalResult, ticker: Ticker, previous_score: float | None = None) -> str:
    title = "Tech Momentum Signal"
    if signal.signal_status == "watchlist_setup":
        title = "Watchlist Setup"

    previous_line = f"Previous score: {previous_score:.0f}/100\n" if previous_score is not None else ""
    metrics = signal.raw_payload
    triggered = signal.explanation.get("triggered_because", [])
    triggered_lines = "\n".join(f"- {reason}" for reason in triggered[:5]) or "- No trigger reasons recorded"

    return (
        f"{title}\n\n"
        f"{signal.symbol} - {ticker.company_name or signal.symbol}\n"
        f"Score: {signal.signal_score:.0f}/100\n"
        f"Status: {signal.signal_status.replace('_', ' ')}\n"
        f"State: {measured_state(signal.action_state)}\n"
        f"Timeframe: {signal.timeframe}\n"
        f"{previous_line}\n"
        f"{_about_the_score(signal)}"
        "Metrics:\n"
        f"RSI: {float(metrics.get('rsi_14') or 0):.2f}\n"
        f"MACD Hist: {float(metrics.get('macd_histogram') or 0):.2f}\n"
        f"Volume: {float(metrics.get('volume_ratio') or 0):.2f}x\n"
        f"Distance from 60-period low: {float(metrics.get('distance_from_60_period_low') or 0):.2f}%\n\n"
        "Triggered because:\n"
        f"{triggered_lines}\n\n"
        "Not covered by this alert:\n"
        "The chart, the earnings date, the broader market trend and your own position risk.\n\n"
        "Not financial advice."
    )


def build_invalidation_message(signal: SignalResult, ticker: Ticker, previous_score: float | None = None) -> str:
    previous = f"{previous_score:.0f}/100" if previous_score is not None else "unknown"
    return (
        "Signal Invalidated\n\n"
        f"{signal.symbol} - {ticker.company_name or signal.symbol}\n"
        f"Previous score: {previous}\n"
        f"Current score: {signal.signal_score:.0f}/100\n\n"
        f"{_about_the_score(signal)}"
        "Reason:\n"
        "Momentum recovery failed or the score fell below the watchlist threshold.\n\n"
        "State:\n"
        f"{measured_state(signal.action_state)}.\n\n"
        "Not financial advice."
    )


def send_telegram_message(
    message: str,
    settings: Settings,
    chat_id: str | None = None,
    *,
    silent: bool = False,
    parse_mode: str | None = None,
    reply_markup: dict[str, object] | None = None,
) -> TelegramResult:
    """Send a Telegram message to a specific chat_id.

    If chat_id is not provided, falls back to settings.telegram_chat_id (single-operator mode).
    `silent` delivers without a sound or vibration (Telegram's disable_notification) - the
    message still arrives and is still unread; it just does not wake anyone. `parse_mode`
    ("HTML") lets a caller send bold section headings; the caller owns escaping `<`, `>`, `&`.
    `reply_markup` attaches buttons (the feedback keyboard, workers/stock_scanner/feedback.py).
    """
    if not settings.telegram_bot_token:
        return TelegramResult(sent_status="skipped", error_message="Telegram bot token missing")

    # Use provided chat_id or fall back to default
    target_chat_id = chat_id or settings.telegram_chat_id
    if not target_chat_id:
        return TelegramResult(sent_status="skipped", error_message="No chat_id provided and no default configured")

    endpoint = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
    body: dict[str, object] = {
        "chat_id": target_chat_id,
        "text": message[:4000],
        "disable_web_page_preview": True,
        "disable_notification": silent,
    }
    if parse_mode:
        body["parse_mode"] = parse_mode
    if reply_markup:
        body["reply_markup"] = reply_markup

    recovery = recovery_on()
    try:
        # With recovery on Telegram gets longer to answer: a slow yes or no beats a fast unknown.
        response = requests.post(endpoint, json=body, timeout=20 if recovery else 10)
        response.raise_for_status()
    except requests.HTTPError as exc:
        # NEVER store str(exc): the requests error string embeds the full endpoint URL, which
        # contains the bot token (.../bot<TOKEN>/sendMessage). Store the status code only - that
        # error_message is persisted to the DB, so a raw string would leak the token into a row.
        status = exc.response.status_code if exc.response is not None else "unknown"
        if recovery:
            # Telegram's own words say why (blocked, chat not found, too long). They carry no token.
            said_no, words = _refusal(exc.response)
            refused = said_no and isinstance(status, int) and 400 <= status < 500
            kind = ("refused_retry" if status == 429 else "refused_final") if refused else "unknown"
            reason = f"Telegram API HTTP {status}" + (f": {words}" if words else "")
            return TelegramResult(sent_status="failed", error_message=tag_reason(kind, _redact_token(reason, settings.telegram_bot_token)))
        return TelegramResult(sent_status="failed", error_message=f"Telegram API HTTP {status}")
    except Exception as exc:
        # Non-HTTP failures (timeout, DNS, connection) do not embed the URL, but redact defensively.
        reason = _redact_token(str(exc), settings.telegram_bot_token)
        if recovery:
            # Only a connection that never opened proves nothing left. A read timeout or a reset does not.
            kind = "refused_retry" if isinstance(exc, requests.ConnectTimeout) else "unknown"
            return TelegramResult(sent_status="failed", error_message=tag_reason(kind, reason))
        return TelegramResult(sent_status="failed", error_message=reason)

    message_id = _message_id(response)
    if recovery and message_id is None:
        # The message number is the only proof of delivery. Without one the outcome is unknown.
        return TelegramResult(sent_status="failed", error_message=tag_reason("unknown", "Telegram accepted the send without a message number"))
    return TelegramResult(sent_status="sent", message_id=message_id)


def _refusal(response: object) -> tuple[bool, str]:
    """Whether Telegram's own JSON said no, and its description. A proxy page or a cut-off body is not a refusal."""
    try:
        parsed = response.json()  # type: ignore[attr-defined]
    except Exception:  # noqa: BLE001 - anything unreadable is simply not a refusal
        return False, ""
    if not isinstance(parsed, dict) or parsed.get("ok") is not False:
        return False, ""
    return True, str(parsed.get("description") or "")[:200]


def _message_id(response: object) -> int | None:
    """The delivered message's id from Telegram's reply, or None - a reply without one is still a send."""
    try:
        value = response.json().get("result", {}).get("message_id")  # type: ignore[attr-defined]
    except Exception:  # noqa: BLE001 - a missing or odd body must not turn a delivered message into a failure
        return None
    return value if isinstance(value, int) else None


def _redact_token(text: str, token: str | None) -> str:
    """Strip a bot token from any error text before it is stored or logged."""
    if token and token in text:
        return text.replace(token, "***")
    return text
