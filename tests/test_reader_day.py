"""Row 529: a reader's day is the reader's own calendar, never UTC. Each test fails on the UTC code."""

import json
from datetime import datetime, timezone
from types import SimpleNamespace

from workers.stock_scanner import notification_dispatch as nd
from workers.stock_scanner import reader_day
from workers.stock_scanner.review_job import review_targets

# 23:30 UTC on Thursday 31 Dec 2026 is 10:30 on Friday 1 Jan 2027 in Sydney.
LATE = datetime(2026, 12, 31, 23, 30, tzinfo=timezone.utc)
SYDNEY = reader_day.zone_of("Australia/Sydney")


def test_a_sydney_reader_is_on_the_next_calendar_day():
    assert reader_day.reader_date(LATE, zone=SYDNEY).isoformat() == "2027-01-01"
    assert reader_day.reader_date(LATE, zone=reader_day.zone_of("UTC")).isoformat() == "2026-12-31"


def test_an_unknown_account_zone_falls_back_to_sydney_not_utc():
    assert reader_day.reader_date(LATE, user_id="nobody").isoformat() == "2027-01-01"
    assert str(reader_day.zone_of("Not/AZone")) == "Australia/Sydney"


def test_a_remembered_account_zone_is_used():
    reader_day.remember_zone("ny-reader", "America/New_York")
    assert reader_day.reader_date(LATE, user_id="ny-reader").isoformat() == "2026-12-31"


def test_reviews_are_due_on_the_readers_own_calendar():
    # UTC says Thursday 31 Dec: last weekday of the year, so month, quarter and year fire (same set as before).
    # The Sydney reader is already on Friday 1 Jan: December's month-end is past, so the grace window builds the
    # December review from the reader's calendar, with the same period key.
    utc_keys = {t.period_key for t in review_targets(LATE)}
    sydney_keys = {t.period_key for t in review_targets(LATE, SYDNEY)}
    assert "2026-12" in utc_keys and "2026-12" in sydney_keys
    # Mid-December in Sydney is not yet a month-end for a reader whose UTC clock is still on the 14th.
    early = datetime(2026, 12, 14, 23, 30, tzinfo=timezone.utc)  # Tuesday 15 Dec in Sydney
    assert review_targets(early, SYDNEY) == []


def test_a_review_for_the_last_weekday_follows_the_reader_not_utc():
    # 20:00 UTC Thursday 30 Jul 2026 is Friday 31 Jul 06:00 in Sydney: the month's last weekday for the reader.
    now = datetime(2026, 7, 30, 20, 0, tzinfo=timezone.utc)
    assert review_targets(now) == []  # UTC: Thursday 30 Jul, not the last weekday
    assert [t.notification_type for t in review_targets(now, SYDNEY)] == ["monthly_review"]


def test_the_alert_dedupe_day_is_the_readers_day(monkeypatch):
    seen = {}

    class Response:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self):
            return b"{}"

    def fake_urlopen(req, timeout=0):
        seen.update(json.loads(req.data))
        return Response()

    monkeypatch.setattr(nd, "urlopen", fake_urlopen)
    monkeypatch.setattr(nd, "reader_date", lambda now=None, user_id=None, zone=None: reader_day.reader_date(LATE, user_id=user_id))
    settings = SimpleNamespace(notification_dispatch_url="https://x.test/n", notification_dispatch_secret="s", notification_dispatch_enabled=True)
    nd.dispatch_notification(settings, user_id="u1", symbol="NVDA", alert_type="strong_setup", title="t", body="b", reason="r", payload={})
    assert seen["dedupeKey"].endswith(":2027-01-01"), "the dedupe day is the Sydney day, not 2026-12-31 (UTC)"


# 21:30 UTC on 29 Jul is 07:30 on 30 Jul in Sydney: UTC is still the day before.
SYDNEY_MORNING = datetime(2026, 7, 29, 21, 30, tzinfo=timezone.utc)


def test_main_hands_splits_the_instant_not_the_readers_day(monkeypatch):
    # A split takes effect when the name's own exchange opens on its date, so main passes the instant
    # and each name reads it on its exchange session (splits.session_today). Handing over the
    # reader's date put a New York split into effect at 00:30 in Sydney, a day before the web app.
    from workers.stock_scanner import main
    from workers.stock_scanner.splits import session_today

    seen = []
    monkeypatch.setattr(main, "adjust_positions_for_splits", lambda positions, prices, history, today: seen.append(("positions", today)) or positions)
    monkeypatch.setattr(main, "adjust_watchlist_for_splits", lambda items, history, today, prices=None: seen.append(("items", today)) or items)
    main.split_adjusted([], [], {}, object(), "sydney-reader", now=SYDNEY_MORNING)
    assert [when for _, when in seen] == [SYDNEY_MORNING, SYDNEY_MORNING]
    # Sydney 07:30 on the 30th: the ASX has not opened, and New York is on its session of the 29th.
    assert session_today("BHP.AX", SYDNEY_MORNING).isoformat() == "2026-07-29"
    assert session_today("NVDA", SYDNEY_MORNING).isoformat() == "2026-07-29"


def test_the_digest_dedupe_key_and_reason_carry_the_readers_day(monkeypatch):
    from tests.test_digest_job import FakeRepo, _capture, dispatch_settings
    from workers.stock_scanner import digest_job

    calls = _capture(monkeypatch)
    digest_job.send_digests(FakeRepo(), dispatch_settings(), now=SYDNEY_MORNING)
    assert calls[0]["payload"]["dedupe_key"] == "daily_digest:u1:2026-07-30"
    assert calls[0]["reason"].endswith("for Thursday 30 July")
