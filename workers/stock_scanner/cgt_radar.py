"""CGT 12-month anniversary radar - the date your holding's tax treatment changes.

Capital gains tax counts 12 months of ownership. Until 30 June 2027 that is when the 50%
discount can apply; from 1 July 2027 gain made from that day gets cost base indexation
instead (see cgt_rule_line). Every input is already stored: purchase_date, quantity, average_buy_price,
brokerage_fee, and the latest close the scanner persisted. This module is pure date
arithmetic plus the cost-base math review_job already uses - it never fetches anything.

Trigger bands, not exact days: the nightly job only runs Mon-Fri, so "exactly 30 days
out" can fall on a weekend and never fire. Instead a position enters the 30-day band
(8-30 days out) and later the 7-day band (0-7 days out); each band fires once per
position, dedupe-keyed, whichever night the job first sees it. Loss positions are
excluded - the 12-month rule only matters for gains, and congratulating a loss would be noise.

Copy doctrine: the date math is from the user's records and the gain is measured from
stored prices; the message says exactly that, and closes with "General information, not
tax advice." - Lyra describes the rule, it never advises the trade.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from workers.stock_scanner.config import Settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.notification_dispatch import dispatch_notification, log_dispatch_outcome
from workers.stock_scanner.review_job import format_pct
from workers.stock_scanner.splits import YahooSplits, adjust_positions_for_splits
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.cgt_radar")

SYDNEY = ZoneInfo("Australia/Sydney")

CGT_HOLDING_DAYS = 365
FIRST_NOTICE_DAYS = 30
FINAL_NOTICE_DAYS = 7


@dataclass(frozen=True)
class CgtNotice:
    """One anniversary notice due for one position."""

    position_id: str
    symbol: str
    band: str  # '30d' | '7d'
    anniversary: date
    days_left: int
    gain_pct: float
    other_lots_uncosted: bool = False


def anniversary_of(purchase: date) -> date:
    """The same calendar date one year on (a 29 Feb purchase has its anniversary on 28 Feb). "Held 12 months"
    shows from the DAY AFTER it, so a notice on the anniversary itself still says it is coming."""
    try:
        return purchase.replace(year=purchase.year + 1)
    except ValueError:
        return date(purchase.year + 1, 2, 28)


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def cgt_notices_for(
    positions: list[PortfolioPosition],
    latest_close_by_symbol: dict[str, float | None],
    sydney_today: date,
) -> list[CgtNotice]:
    """Pure: which positions are inside a notice band today, with their measured gain.
    Skips positions without a purchase date, without stored prices, or sitting at a loss."""
    notices: list[CgtNotice] = []
    for position in positions:
        purchase = _parse_date(position.purchase_date)
        if purchase is None or not position.id:
            continue
        latest = latest_close_by_symbol.get(position.symbol)
        if latest is None or latest <= 0 or position.quantity <= 0:
            continue
        cost_base = position.cost_base
        if cost_base is None or cost_base <= 0:
            continue
        gain_pct = ((position.quantity * latest - cost_base) / cost_base) * 100
        if gain_pct <= 0:
            continue

        anniversary = anniversary_of(purchase)
        days_left = (anniversary - sydney_today).days
        if FINAL_NOTICE_DAYS < days_left <= FIRST_NOTICE_DAYS:
            band = "30d"
        elif 0 <= days_left <= FINAL_NOTICE_DAYS:
            band = "7d"
        else:
            continue
        notices.append(
            CgtNotice(
                position_id=position.id,
                symbol=position.symbol,
                band=band,
                anniversary=anniversary,
                days_left=days_left,
                gain_pct=gain_pct,
                other_lots_uncosted=any(p.symbol == position.symbol and p.cost_base is None for p in positions),
            )
        )
    return notices


# The rule changes on 1 July 2027 (Treasury Laws Amendment (Tax Reform No. 1) Act 2026, assent 26 June 2026):
# for Australian resident individuals, trusts and partnerships, gain made on or after that day gets cost base
# indexation in place of the 50% discount. Gain made before it keeps the discount, also when sold later.
# Mirrors cgtRuleLines in src/lib/cgt.ts: no line promises a discount on gain made after the change.
CGT_SOURCE = (
    'Source: Australian Taxation Office, "Capital gains tax reform", updated 18 Dec 2026. '
    "For Australian residents. Lyra is not a tax adviser."
)


def cgt_rule_line(anniversary: date) -> str:
    """What 12 months means for shares that reach it on `anniversary`, so bought a year before."""
    if anniversary >= date(2028, 7, 1):
        return (
            "Shares bought from 1 July 2027 get no 50% capital gains tax discount. "
            "After 12 months, their cost is adjusted for inflation instead."
        )
    return (
        "After 12 months, the 50% capital gains tax discount can apply to gain made before 1 July 2027. "
        "Gain made from 1 July 2027 gets no discount: the cost is adjusted for inflation instead."
    )


def compose_cgt_notice(notice: CgtNotice) -> tuple[str, str]:
    """Pure composer: (title, body)."""
    when = notice.anniversary.strftime("%d %b %Y")
    if notice.days_left == 0:
        title = f"{notice.symbol} reaches its 12-month anniversary today"
        lead = f"{notice.symbol} reaches its 12-month anniversary today ({when}); it counts as held 12 months from the day after."
    else:
        title = f"{notice.symbol} reaches 12 months held in {notice.days_left} days"
        lead = (
            f"{notice.symbol} reaches its 12-month anniversary on {when}, "
            f"{notice.days_left} day{'s' if notice.days_left != 1 else ''} from now; it counts as held 12 months from the day after."
        )
    body = "\n".join(
        [
            lead,
            f"Unrealised gain today: {format_pct(notice.gain_pct)} on cost base including fees."
            + (f" This is one {notice.symbol} lot; lots with no cost saved are not in it." if notice.other_lots_uncosted else ""),
            cgt_rule_line(notice.anniversary),
            "The date math is from your records; the gain is measured from stored prices.",
            CGT_SOURCE,
            "General information, not tax advice. Verify with your accountant. \"Held 12 months\" is a guide that shows from the day after the anniversary.",
        ]
    )
    return title, body


def send_cgt_notices(
    repo: SupabaseRepository,
    settings: Settings,
    now: datetime | None = None,
    split_history: YahooSplits | None = None,
) -> int:
    """Dispatch due anniversary notices for every user. Returns fresh sends."""
    if now is None:
        now = datetime.now(timezone.utc)
    if not settings.notification_dispatch_enabled:
        return 0
    sydney_today = now.astimezone(SYDNEY).date()

    user_ids = repo.load_active_user_ids()
    if not user_ids and settings.default_user_id:
        user_ids = [settings.default_user_id]

    sent = 0
    for user_id in user_ids:
        positions = repo.load_portfolio_positions(user_id)
        if not positions:
            continue
        latest_closes = {
            symbol: repo.latest_close(symbol, settings.default_timeframe)
            for symbol in {position.symbol for position in positions}
        }
        if split_history:
            # The close is in today's shares: a lot from before a split would read as a loss, and get no notice.
            positions = [
                position
                for position in adjust_positions_for_splits(positions, latest_closes, split_history, now)
                if not position.splits_unread
            ]
        for notice in cgt_notices_for(positions, latest_closes, sydney_today):
            title, body = compose_cgt_notice(notice)
            result = dispatch_notification(
                settings,
                user_id=user_id,
                symbol=notice.symbol,
                alert_type="cgt_anniversary",
                title=title,
                body=body,
                reason=(
                    f"{notice.symbol} purchase date + 365 days = {notice.anniversary.isoformat()} "
                    f"({notice.days_left} days away)"
                ),
                payload={
                    "band": notice.band,
                    "anniversary": notice.anniversary.isoformat(),
                    "days_left": notice.days_left,
                    "gain_pct": round(notice.gain_pct, 2),
                    # Per-position + per-band: each band fires exactly once per lot.
                    "dedupe_key": f"cgt_anniversary:{user_id}:{notice.position_id}:{notice.band}",
                },
                relevance_score=100,
                notification_type="cgt_anniversary",
                url="/portfolio",
            )
            kind = log_dispatch_outcome(LOGGER, "CGT radar", user_id, result, symbol=notice.symbol, band=notice.band)
            if kind == "reached":
                sent += 1
    return sent
