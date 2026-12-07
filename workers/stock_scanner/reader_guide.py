"""The morning guide and tonight's calendar, one per reader, from that reader's own book.

morning_guide.py writes one guide for the operator. This job writes one for every account that holds
something, through the same builders, and hands each to the notification router, so the reader's own
channels, mutes and digest switch decide what arrives. Code only: no model call.

Two slots, in the reader's own time zone:

- morning: their guide, at their digest time (08:30 when they chose none in the morning), only on the
  day after a US session. It replaces that day's daily digest for them (digest_job asks
  guide_replaces_digest), so the morning stays one message.
- evening: scheduled events for their own names on the next US session, at 18:00. Nothing is sent on
  an evening with no event for a name of theirs, or when no earnings date could be read.

Digest-type events are never deferred by the router, so quiet hours are honoured here: a morning slot
moves to the end of the window, an evening slot inside it is dropped. A reader who already has two
scheduled messages that day gets nothing more. Once per reader, slot and Sydney date.

OFF unless ENABLE_READER_GUIDE is true. LYRA_REHEARSAL builds every reader's messages, records them
and sends none. Logs and the run ledger carry counts only - they are public.

Run: python -m workers.stock_scanner.reader_guide   (.github/workflows/reader-guide.yml)
"""

from __future__ import annotations

import html
import re
import sys
from dataclasses import dataclass
from datetime import date, datetime, time as clock_time, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

from workers.stock_scanner import morning_guide as mg
from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.daily_read import DEFAULT_TIMEZONE, NEW_YORK, _number, _parse_time, _truthy, build_facts, fmt_clock, load_market_snapshot, load_universe, macro_for_session
from workers.stock_scanner.generation_record import PRODUCTION, REHEARSAL, Generation, prompt_version, record_generation
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.reader_guide")

JOB_NAME = "reader_guide"
MORNING = "morning"
EVENING = "evening"
AGENTS = {MORNING: "reader_guide", EVENING: "reader_evening"}
LAYOUTS = {
    MORNING: "reader-guide/1: priorities, today in the market, loose ends, coverage, US markets, pilot line",
    EVENING: "reader-evening/1: events for your names, the wider calendar, the next open, sources, pilot line",
}
DEFAULT_MORNING = clock_time(8, 30)
EVENING_AT = clock_time(18, 0)
SEND_WINDOW = timedelta(hours=4)  # an hourly cron that GitHub delays or drops still lands inside it
MAX_NAMES = 30  # keeps a message inside one Telegram bubble
SCHEDULED_PER_DAY = 2
# The same set the router's own budget counts (src/lib/notifications/dispatch.ts).
SCHEDULED_TYPES = ("daily_digest", "ai_briefing", "weekly_report", "monthly_review", "quarterly_review", "yearly_review")
SENT_CHANNELS = ("push", "telegram", "whatsapp", "slack")
PILOT_LINE = "Lyra is in pilot and covers about 100 US tech names."
_NON_US = re.compile(r"\.(AX|NZ|L|TO|HK|T|PA|DE|AS)$")
# What the live earnings calendar writes (workers/events_worker). Anything else in company_events is a
# sample row and is never shown to a reader.
_LIVE_EARNINGS_ID = re.compile(r"^earnings-[A-Z.\-]+-\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class Reader:
    user_id: str
    zone: ZoneInfo
    morning_at: clock_time
    quiet: tuple[clock_time, clock_time] | None  # None: no quiet hours


@dataclass(frozen=True)
class Message:
    title: str
    body: str
    reason: str
    inputs: str  # what it was made from, for the record


def _clock(value: Any, default: clock_time) -> clock_time:
    match = re.match(r"^\s*(\d{1,2}):(\d{2})", str(value or ""))
    if not match or int(match[1]) > 23 or int(match[2]) > 59:
        return default
    return clock_time(int(match[1]), int(match[2]))


def reader_from_prefs(user_id: str, prefs: dict[str, Any], now: datetime) -> Reader | None:
    """The reader's schedule, or None when their own settings say to send nothing. The router checks
    the same switches again; reading them here means nothing is built or claimed for a reader who
    turned summaries off."""
    muted_until = _parse_time(prefs.get("muted_until"))
    if prefs.get("digest_enabled") is False or prefs.get("mute_all") or prefs.get("alert_mode") == "muted" or (muted_until and now < muted_until):
        return None
    try:
        zone = ZoneInfo(str(prefs.get("timezone") or DEFAULT_TIMEZONE))
    except Exception:  # noqa: BLE001 - a bad zone string falls back, as the router does
        zone = ZoneInfo(DEFAULT_TIMEZONE)
    chosen = _clock(prefs.get("digest_time"), DEFAULT_MORNING)
    morning_at = chosen if clock_time(4, 0) <= chosen < clock_time(12, 0) else DEFAULT_MORNING
    quiet = None
    if prefs.get("quiet_hours_enabled") is not False:
        start, end = _clock(prefs.get("quiet_start"), clock_time(22, 0)), _clock(prefs.get("quiet_end"), clock_time(7, 0))
        quiet = (start, end) if start != end else None
    return Reader(user_id, zone, morning_at, quiet)


def in_quiet(reader: Reader, at: clock_time) -> bool:
    if reader.quiet is None:
        return False
    start, end = reader.quiet
    return start <= at < end if start < end else at >= start or at < end


def slot_start(reader: Reader, slot: str, day: date) -> datetime | None:
    """When this slot opens for the reader on their own date; None when quiet hours rule it out."""
    at = reader.morning_at if slot == MORNING else EVENING_AT
    if in_quiet(reader, at):
        if slot == EVENING:
            return None
        at = reader.quiet[1]
        if at >= clock_time(12, 0):
            return None
    return datetime.combine(day, at, tzinfo=reader.zone)


def slot_due(reader: Reader, slot: str, now: datetime) -> bool:
    local = now.astimezone(reader.zone)
    start = slot_start(reader, slot, local.date())
    return start is not None and start <= local < start + SEND_WINDOW and not in_quiet(reader, local.time())


def dedupe_key(slot: str, user_id: str, now: datetime) -> str:
    return f"reader_guide:{slot}:{user_id}:{now.astimezone(ZoneInfo(DEFAULT_TIMEZONE)).date().isoformat()}"


# --------------------------------------------------------------------------------------------
# The reader's book.


def load_book(client: Any, user_id: str) -> tuple[list[mg.Holding], list[mg.WatchItem], int]:
    """US holdings (with the reader's levels), US watchlist, and how many holdings were left out for
    being priced in another currency - a $ figure under "USD" would be wrong for those."""
    rows = client.table("portfolio_positions").select("symbol,currency").eq("user_id", user_id).eq("is_active", True).limit(200).execute().data or []
    foreign = {str(r.get("symbol") or "").upper() for r in rows if str(r.get("currency") or "USD").upper() != "USD" or _NON_US.search(str(r.get("symbol") or "").upper())}
    holdings = [h for h in mg.load_holdings(client, user_id) if h.symbol not in foreign]
    watchlist = [w for w in mg.load_watchlist(client, user_id) if not _NON_US.search(w.symbol)]
    return holdings, watchlist, len(foreign)


def guide_replaces_digest(client: Any, user_id: str) -> bool:
    """True when this reader's morning message is the guide, so the daily digest stands down."""
    return bool(load_book(client, user_id)[0])


def scheduled_today(client: Any, user_id: str, reader: Reader, now: datetime) -> tuple[int, list[str]]:
    """(scheduled messages already sent on the reader's day, dedupe keys of recent guide events)."""
    rows = (
        client.table("notification_events").select("id,type,dedupe_key,created_at").eq("user_id", user_id).in_("type", list(SCHEDULED_TYPES))
        .gte("created_at", (now - timedelta(hours=26)).isoformat()).limit(50).execute().data
        or []
    )
    today = now.astimezone(reader.zone).date()
    ids = [r["id"] for r in rows if (at := _parse_time(r.get("created_at"))) and at.astimezone(reader.zone).date() == today]
    keys = [
        str(r.get("dedupe_key"))
        for r in rows
        if str(r.get("dedupe_key") or "").startswith("reader_guide:") and (at := _parse_time(r.get("created_at"))) and now - at < timedelta(hours=20)
    ]
    if not ids:
        return 0, keys
    sent = client.table("notification_deliveries").select("event_id").in_("event_id", ids).eq("status", "sent").in_("channel", list(SENT_CHANNELS)).execute().data or []
    return len({r.get("event_id") for r in sent}), keys


# --------------------------------------------------------------------------------------------
# Words.


def _levels_line(holdings: list[mg.Holding], watchlist: list[mg.WatchItem], quotes: dict[str, mg.Quote]) -> str | None:
    """Said only when the reader set levels, every one could be checked, and none was reached."""
    levels: list[tuple[str, float, bool]] = []  # symbol, level, reached from above
    for h in holdings:
        levels += [(h.symbol, h.stop, True)] if h.stop else []
        levels += [(h.symbol, h.target, False)] if h.target else []
    levels += [(w.symbol, w.target, True) for w in watchlist if w.target]
    if not levels:
        return None
    for symbol, level, from_above in levels:
        quote = quotes.get(symbol)
        if quote is None or quote.price is None or not quote.final:
            return None
        if (quote.price <= level) if from_above else (quote.price >= level):
            return None
    return "The level you set was not reached at the last close." if len(levels) == 1 else f"None of the {len(levels)} levels you set was reached at the last close."


def compose_morning(inputs: mg.GuideInputs, other_currency: int = 0) -> Message:
    """The operator's guide as plain text (the router's templates do the formatting), plus the pilot line."""
    sections = mg.compose_guide(inputs).split("\n\n")[:-1]  # the last block is the operator's footer
    sections[0] = sections[0].replace("☀️ ", "")
    levels = _levels_line(inputs.holdings, inputs.watchlist, inputs.quotes)
    if levels:
        sections[1] += "\n- " + levels
    if other_currency:
        sections.append(f"{other_currency} holding{'s' if other_currency != 1 else ''} priced in another currency {'are' if other_currency != 1 else 'is'} not in this guide.")
    sections.append(PILOT_LINE)
    body = html.unescape(re.sub(r"</?[bi]>", "", "\n\n".join(sections)))
    return Message(
        title=f"Morning guide - {mg.long_day(inputs.today)}",
        body=body,
        reason="Your morning guide, built by Lyra's code from your holdings and levels. No AI.",
        inputs="\n".join(f"{q.symbol} {q.price} {q.change_pct} {q.session} final={q.final}" for q in inputs.quotes.values()),
    )


def compose_evening(
    now: datetime,
    zone: ZoneInfo,
    names: list[str],
    earnings: dict[str, date],
    company_events: list[dict[str, Any]],
    calendar: list[mg.CalendarEvent],
    dated: int,
) -> Message | None:
    """Events for the reader's names on the next US session. None when that session is not tonight or
    tomorrow in their calendar, or nothing is scheduled for a name of theirs."""
    session = mg._next_us_session(now)
    local_day = now.astimezone(zone).date()
    if not 0 <= (session - local_day).days <= 1:
        return None
    own: dict[str, str] = {}
    for symbol in names:
        if earnings.get(symbol) == session:
            own[symbol] = f"{symbol} is listed to report earnings on {mg.short_day(session)} (US date)."
    for row in company_events:
        symbol = str(row.get("ticker") or "").upper()
        if symbol not in names or symbol in own or str(row.get("event_date"))[:10] != session.isoformat():
            continue
        if _LIVE_EARNINGS_ID.match(str(row.get("event_id") or "")):
            own[symbol] = f"{symbol} is listed to report earnings on {mg.short_day(session)} (US date)."
    if not own:
        return None
    lines = ["On the calendar for your names", *(f"- {own[s]}" for s in sorted(own))]
    wider = [e.title.rstrip(".") + "." for e in calendar if e.day == session]
    if wider:
        lines += ["", f"Also on Lyra's calendar for {mg.short_day(session)}", *(f"- {title}" for title in wider)]
    opens = datetime.combine(session, clock_time(9, 30), tzinfo=NEW_YORK).astimezone(zone)
    place = str(zone.key).rsplit("/", 1)[-1].replace("_", " ")
    lines += [
        "",
        f"The US session opens at {fmt_clock(opens)} {mg.short_day(opens.date())} {place} time.",
        f"Earnings dates come from Yahoo and Lyra's calendar; an upcoming date was found for {dated} of {len(names)} names. Companies can move them.",
        PILOT_LINE,
    ]
    return Message(
        title=f"Tonight - {mg.long_day(session)} in the US",
        body="\n".join(lines),
        reason="Scheduled events for names in your holdings and watchlist.",
        inputs="\n".join(sorted(own.values()) + wider),
    )


# --------------------------------------------------------------------------------------------
# The run.


class _Market:
    """What every reader's message shares, fetched once and only when a message needs it."""

    def __init__(self, client: Any, settings: Settings, now: datetime, quote_fn: Callable, earnings_fn: Callable) -> None:
        self.client, self.settings, self.now = client, settings, now
        self._quote_fn, self._earnings_fn = quote_fn, earnings_fn
        self._quotes: dict[str, mg.Quote | None] = {}
        self._earnings: dict[tuple[str, date], date | None] = {}
        rows = load_universe(client, settings.default_timeframe)
        self.universe = frozenset(str(r.get("symbol") or "").upper() for r in rows if r.get("symbol"))
        self.facts = build_facts(rows, settings)
        if self.facts is not None:
            self.facts.macro = macro_for_session(load_market_snapshot(client), self.facts.session)

    def quotes(self, symbols: list[str]) -> dict[str, mg.Quote]:
        for symbol in symbols:
            if symbol not in self._quotes:
                self._quotes[symbol] = self._quote_fn(symbol, self.now)
        return {s: q for s in symbols if (q := self._quotes[s]) is not None}

    def earnings(self, symbols: list[str], from_day: date) -> dict[str, date]:
        for symbol in symbols:
            if (symbol, from_day) not in self._earnings:
                self._earnings[(symbol, from_day)] = self._earnings_fn(symbol, from_day)
        return {s: d for s in symbols if (d := self._earnings[(s, from_day)]) is not None}

    def calendar(self, start: date) -> list[mg.CalendarEvent]:
        try:
            return mg.load_events(self.client, start)
        except Exception as exc:  # noqa: BLE001 - one section; the rest still stands
            LOGGER.warning("could not read the calendar: %s", type(exc).__name__)
            return []


def build_message(market: _Market, repo: SupabaseRepository, reader: Reader, slot: str, force: bool) -> Message | None:
    now = market.now
    today = now.astimezone(reader.zone).date()
    holdings, watchlist, other_currency = load_book(market.client, reader.user_id)
    if not holdings:
        return None
    if slot == EVENING:
        names = sorted({h.symbol for h in holdings} | {w.symbol for w in watchlist})[:MAX_NAMES]
        session = mg._next_us_session(now)
        try:
            company = repo.load_company_events_window(session, session)
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("could not read company events: %s", type(exc).__name__)
            company = []
        earnings = market.earnings(names, session)
        return compose_evening(now, reader.zone, names, earnings, company, market.calendar(session), len(earnings))

    facts = market.facts
    if not force:
        # The day after a US session, and only then: nothing new on Sunday or Monday, and nothing on a
        # morning when the scanner's newest session is old.
        if facts is None or facts.session < today - timedelta(days=1):
            return None
        late = now >= slot_start(reader, MORNING, today) + mg.LATE_AFTER
        if not mg.session_complete(facts) and not late:
            return None
    total = len(holdings)
    holdings = holdings[:MAX_NAMES]
    watched = [w for w in watchlist if w.target][:MAX_NAMES]
    inputs = mg.GuideInputs(
        today=today,
        first_name=mg.load_first_name(market.client, reader.user_id),
        facts=facts,
        holdings=holdings,
        watchlist=watched,
        quotes=market.quotes(sorted({h.symbol for h in holdings} | {w.symbol for w in watched})),
        earnings=market.earnings([h.symbol for h in holdings], today),
        events=market.calendar(today),
        ai_last_night={},  # whether Lyra's own jobs ran is the operator's business, not a reader's
        reader_zone=reader.zone,
        now=now,
        total_holdings=total,
        universe=market.universe,
    )
    return compose_morning(inputs, other_currency)


def run(now: datetime | None = None, *, quote_fn: Callable = mg.fetch_quote, earnings_fn: Callable = mg.fetch_earnings) -> int:
    now = now or datetime.now(timezone.utc)
    rehearsal = _truthy("LYRA_REHEARSAL")
    if not _truthy("ENABLE_READER_GUIDE") and not rehearsal:
        LOGGER.info("Reader guides are off (ENABLE_READER_GUIDE is not true) - nothing sent.")
        return 0
    settings = load_settings()
    repo = SupabaseRepository(settings)
    client = repo.client
    if not client:
        LOGGER.info("Supabase is not configured - demo mode, no guides.")
        return 0
    if not rehearsal and not settings.notification_dispatch_enabled:
        LOGGER.info("Notification dispatch unconfigured - nothing to send through.")
        return 0

    # The operator already gets their own guide from morning_guide.py; a second one would be a repeat.
    operator = settings.default_user_id if _truthy("ENABLE_MORNING_GUIDE") else ""
    counts = {key: 0 for key in ("readers", "built", "sent", "not_delivered", "already", "over_budget", "nothing_to_say", "errors")}
    market: _Market | None = None
    for user_id in repo.load_active_user_ids():
        try:
            reader = reader_from_prefs(user_id, repo.load_user_alert_preferences(user_id), now)
            if reader is None:
                continue
            counts["readers"] += 1
            for slot in (MORNING, EVENING):
                if slot == MORNING and user_id == operator:
                    continue
                if not rehearsal:
                    if not slot_due(reader, slot, now):
                        continue
                    sent_today, keys = scheduled_today(client, user_id, reader, now)
                    if any(k.startswith(f"reader_guide:{slot}:") for k in keys):
                        counts["already"] += 1
                        continue
                    if sent_today >= SCHEDULED_PER_DAY:
                        counts["over_budget"] += 1
                        continue
                if market is None:
                    market = _Market(client, settings, now, quote_fn, earnings_fn)
                message = build_message(market, repo, reader, slot, force=rehearsal)
                if message is None:
                    counts["nothing_to_say"] += 1
                    continue
                counts["built"] += 1
                record_generation(
                    client,
                    Generation(
                        agent_name=AGENTS[slot],
                        prompt_version=prompt_version(AGENTS[slot], LAYOUTS[slot]),
                        input_text=message.inputs,
                        text_parts=[message.title, message.body],
                        mode=REHEARSAL if rehearsal else PRODUCTION,
                        user_id=user_id,
                    ),
                )
                if rehearsal:
                    continue
                result = dispatch_notification(
                    settings,
                    user_id=user_id,
                    symbol="",  # a guide is about no single name, so no ticker chip
                    alert_type=JOB_NAME,
                    title=message.title,
                    body=message.body,
                    reason=message.reason,
                    payload={"slot": slot, "dedupe_key": dedupe_key(slot, user_id, now)},
                    notification_type="daily_digest",
                    url="/portfolio" if slot == MORNING else "/calendar",
                )
                if result.reached_someone:
                    counts["sent"] += 1
                elif result.deduped:
                    counts["already"] += 1
                else:
                    counts["not_delivered"] += 1
                    if not result.ok:
                        counts["errors"] += 1
        except Exception as exc:  # noqa: BLE001 - one reader's failure must not cost the others theirs
            counts["errors"] += 1
            LOGGER.error("A reader's guide failed: %s", describe_error(exc))

    summary = " ".join(f"{key}={value}" for key, value in counts.items())
    LOGGER.info("reader guides%s: %s", " REHEARSAL (nothing sent)" if rehearsal else "", summary)
    if counts["built"] or counts["errors"]:
        run_id = repo.create_run(JOB_NAME, settings.default_timeframe)
        repo.finish_run(run_id, status="failed" if counts["errors"] else "success", alerts_sent=counts["sent"], payload={**counts, "rehearsal": rehearsal})
    return 1 if counts["errors"] else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
