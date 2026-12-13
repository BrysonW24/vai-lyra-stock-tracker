"""Row 607: the nightly digest and the reviews say, for every reader, what happened to them.

The 12 Dec nightly finished "digests=0 reviews=0" with the send queue on and nothing else in the log, so
whether each reader had the digest off, had the slot taken, or was held back by the router was not visible.
Each reader now gets one line (reached, deduped, suppressed with the router's reason, failed, or skipped and
why) and each job ends on a tally. The lines carry outcome flags and an opaque account id only: never the
message, never an email. Nothing sends here: dispatch is stubbed and the queue is the in-memory stand-in.
"""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import workers.stock_scanner.digest_job as digest_job
import workers.stock_scanner.review_job as review_job
from tests.test_digest_job import FakeRepo as DigestRepo, dispatch_settings as digest_settings
from tests.test_review_job import FakeRepo as ReviewRepo, dispatch_settings as review_settings, position
from tests.test_send_queue import _Table
from workers.stock_scanner.notification_dispatch import DispatchResult

THURSDAY = datetime(2026, 7, 30, 1, 0, tzinfo=timezone.utc)
FRIDAY = datetime(2026, 7, 31, 1, 0, tzinfo=timezone.utc)
MID_MONTH = datetime(2026, 7, 15, 1, 0, tzinfo=timezone.utc)
MONTH_END = datetime(2026, 7, 31, 1, 0, tzinfo=timezone.utc)

REACHED = DispatchResult(attempted=True, ok=True, delivered=True, response={"deliveredChannels": ["telegram"]})
HELD_BACK = DispatchResult(
    attempted=True,
    ok=True,
    delivered=False,
    response={"deliveredChannels": [], "suppressedChannels": ["router"], "routeReason": "the day's 2 scheduled messages have gone"},
)


def _dispatch(monkeypatch, module, result: DispatchResult) -> list[dict]:
    calls: list[dict] = []

    def fake(_settings, **kwargs):
        calls.append(kwargs)
        return result

    monkeypatch.setattr(module, "dispatch_notification", fake)
    return calls


def _no_message_text(text: str, calls: list[dict]) -> None:
    for call in calls:
        assert call["title"] not in text
        assert call["body"] not in text
    assert "@" not in text


@pytest.fixture(autouse=True)
def _no_queue_or_guides(monkeypatch):
    for flag in ("ENABLE_SEND_QUEUE", "ENABLE_READER_GUIDE", "ENABLE_SCHEDULED_UPDATES", "ENABLE_DELIVERY_CANARY"):
        monkeypatch.delenv(flag, raising=False)


# ---- the digest ---------------------------------------------------------------------------------------


def test_a_reader_the_digest_reached_gets_a_line_and_the_job_a_tally(monkeypatch, caplog):
    calls = _dispatch(monkeypatch, digest_job, REACHED)
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(DigestRepo(), digest_settings(), now=THURSDAY) == 1
    assert "daily_digest dispatch: user=u1 outcome=reached" in caplog.text
    assert "delivered_channels=['telegram']" in caplog.text
    assert "Digest readers: daily_digest reached=1" in caplog.text
    _no_message_text(caplog.text, calls)


def test_a_digest_the_router_held_back_says_why(monkeypatch, caplog):
    calls = _dispatch(monkeypatch, digest_job, HELD_BACK)
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(DigestRepo(), digest_settings(), now=THURSDAY) == 0
    assert "daily_digest dispatch: user=u1 outcome=suppressed" in caplog.text
    assert "route_reason=the day's 2 scheduled messages have gone" in caplog.text
    assert "Digest readers: daily_digest suppressed=1" in caplog.text
    _no_message_text(caplog.text, calls)


@pytest.mark.parametrize(
    ("prefs", "now", "line", "tally"),
    [
        ({"digest_enabled": False}, THURSDAY, "daily_digest dispatch: user=u1 outcome=skipped reason=digest_off", "daily_digest skipped:digest_off=1"),
        ({"digest_enabled": False, "weekly_digest_enabled": False}, FRIDAY, "weekly_report dispatch: user=u1 outcome=skipped reason=weekly_off", "weekly_report skipped:weekly_off=1"),
    ],
)
def test_a_reader_who_turned_a_summary_off_is_named_as_skipped(monkeypatch, caplog, prefs, now, line, tally):
    calls = _dispatch(monkeypatch, digest_job, REACHED)
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(DigestRepo(prefs), digest_settings(), now=now) == 0
    assert calls == []
    assert line in caplog.text
    assert tally in caplog.text


def test_a_reader_whose_guide_replaces_the_digest_is_named_as_skipped(monkeypatch, caplog):
    calls = _dispatch(monkeypatch, digest_job, REACHED)
    monkeypatch.setattr(digest_job, "guide_replaces_digest", lambda _client, _user_id: True)
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(DigestRepo(), digest_settings(), now=THURSDAY) == 0
    assert calls == []
    assert "daily_digest dispatch: user=u1 outcome=skipped reason=guide_replaces_digest" in caplog.text


def test_a_slot_another_run_has_sent_is_named_as_taken(monkeypatch, caplog):
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "true")
    rows: list[dict] = []
    _dispatch(monkeypatch, digest_job, REACHED)
    first = DigestRepo()
    first.client = SimpleNamespace(table=lambda name: _Table(rows))
    assert digest_job.send_digests(first, digest_settings(), now=THURSDAY) == 1
    second = DigestRepo()
    second.client = SimpleNamespace(table=lambda name: _Table(rows))
    caplog.clear()
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(second, digest_settings(), now=THURSDAY) == 0
    assert "daily_digest dispatch: user=u1 outcome=skipped reason=slot_taken" in caplog.text
    assert "Digest readers: daily_digest skipped:slot_taken=1" in caplog.text


def test_an_account_whose_settings_cannot_be_read_is_named_and_the_others_still_go(monkeypatch, caplog):
    class TwoReaders(DigestRepo):
        def load_active_user_ids(self):
            return ["u1", "u2"]

        def load_user_alert_preferences(self, user_id):
            if user_id == "u1":
                raise RuntimeError("timeout")
            return {}

    _dispatch(monkeypatch, digest_job, REACHED)
    with caplog.at_level("INFO"):
        assert digest_job.send_digests(TwoReaders(), digest_settings(), now=THURSDAY) == 1
    assert "digest dispatch: user=u1 outcome=skipped reason=prefs_unreadable" in caplog.text
    assert "daily_digest dispatch: user=u2 outcome=reached" in caplog.text
    assert "Digest readers: daily_digest reached=1, digest skipped:prefs_unreadable=1" in caplog.text


# ---- the reviews --------------------------------------------------------------------------------------


def test_a_review_that_reached_its_reader_names_the_period(monkeypatch, caplog):
    calls = _dispatch(monkeypatch, review_job, REACHED)
    with caplog.at_level("INFO"):
        assert review_job.send_periodic_reviews(ReviewRepo([position()]), review_settings(), now=MONTH_END) == 1
    assert "monthly_review dispatch: user=u1 period=2026-07 outcome=reached" in caplog.text
    assert "Review readers: monthly_review reached=1" in caplog.text
    _no_message_text(caplog.text, calls)


def test_a_review_the_router_held_back_says_why(monkeypatch, caplog):
    _dispatch(monkeypatch, review_job, HELD_BACK)
    with caplog.at_level("INFO"):
        assert review_job.send_periodic_reviews(ReviewRepo([position()]), review_settings(), now=MONTH_END) == 0
    assert "monthly_review dispatch: user=u1 period=2026-07 outcome=suppressed" in caplog.text
    assert "route_reason=the day's 2 scheduled messages have gone" in caplog.text


@pytest.mark.parametrize(
    ("prefs", "now", "reason"),
    [({}, MID_MONTH, "none_due"), ({"weekly_digest_enabled": False}, MONTH_END, "reviews_off")],
)
def test_a_reader_with_no_review_tonight_is_named_with_the_reason(monkeypatch, caplog, prefs, now, reason):
    calls = _dispatch(monkeypatch, review_job, REACHED)
    with caplog.at_level("INFO"):
        assert review_job.send_periodic_reviews(ReviewRepo([position()], prefs), review_settings(), now=now) == 0
    assert calls == []
    assert f"review dispatch: user=u1 outcome=skipped reason={reason}" in caplog.text
    assert f"Review readers: review skipped:{reason}=1" in caplog.text


def test_a_review_slot_another_run_has_sent_is_named_as_taken(monkeypatch, caplog):
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "true")
    rows: list[dict] = []
    _dispatch(monkeypatch, review_job, REACHED)
    first = ReviewRepo([position()])
    first.client = SimpleNamespace(table=lambda name: _Table(rows))
    assert review_job.send_periodic_reviews(first, review_settings(), now=MONTH_END) == 1
    second = ReviewRepo([position()])
    second.client = SimpleNamespace(table=lambda name: _Table(rows))
    caplog.clear()
    with caplog.at_level("INFO"):
        assert review_job.send_periodic_reviews(second, review_settings(), now=MONTH_END) == 0
    assert "monthly_review dispatch: user=u1 period=2026-07 outcome=skipped reason=slot_taken" in caplog.text
