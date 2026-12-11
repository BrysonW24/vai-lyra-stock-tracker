"""Row 343: the nightly digest and the weekly/monthly reviews go through the exactly-once send queue.

Behind ENABLE_SEND_QUEUE, like the guides: with it off (or no table) they send exactly as before. The
queue here is the in-memory stand-in from test_send_queue.py - it proves the wiring and the claim
logic, NOT the real table: that stays unproven until migration 077 is applied in production."""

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
from workers.stock_scanner.send_queue import SendQueue, queued_send

THURSDAY = datetime(2026, 7, 30, 1, 0, tzinfo=timezone.utc)
MONTH_END = datetime(2026, 7, 31, 1, 0, tzinfo=timezone.utc)


def _client(rows: list[dict]):
    return SimpleNamespace(table=lambda name: _Table(rows))


def _count(monkeypatch, module, *, ok: bool = True, delivered: bool | None = True) -> list[dict]:
    calls: list[dict] = []

    def fake(_settings, **kwargs):
        calls.append(kwargs)
        return DispatchResult(attempted=True, ok=ok, delivered=delivered)

    monkeypatch.setattr(module, "dispatch_notification", fake)
    return calls


@pytest.mark.parametrize("job", ["digest", "review"])
def test_with_the_queue_on_a_second_run_sends_nothing_and_the_first_is_recorded(monkeypatch, job):
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "true")
    rows: list[dict] = []
    module, make, send, now = (
        (digest_job, DigestRepo, lambda r: digest_job.send_digests(r, digest_settings(), now=THURSDAY), THURSDAY)
        if job == "digest"
        else (review_job, lambda: ReviewRepo([position()]), lambda r: review_job.send_periodic_reviews(r, review_settings(), now=MONTH_END), MONTH_END)
    )
    calls = _count(monkeypatch, module)
    first_repo = make()
    first_repo.client = _client(rows)
    assert send(first_repo) == 1
    assert [r["status"] for r in rows] == ["sent"] and rows[0]["slot"] in ("morning", "evening") and rows[0]["kind"].startswith("daily_digest" if job == "digest" else "monthly_review")
    second_repo = make()
    second_repo.client = _client(rows)
    assert send(second_repo) == 0  # the slot is taken: nothing dispatched
    assert len(calls) == 1
    assert second_repo.saved_alerts == []  # and nothing recorded as sent a second time


@pytest.mark.parametrize("job", ["digest", "review"])
def test_with_the_queue_off_nothing_changes(monkeypatch, job):
    monkeypatch.delenv("ENABLE_SEND_QUEUE", raising=False)
    rows: list[dict] = []
    if job == "digest":
        calls = _count(monkeypatch, digest_job)
        repo = DigestRepo()
        repo.client = _client(rows)
        assert digest_job.send_digests(repo, digest_settings(), now=THURSDAY) == 1
    else:
        calls = _count(monkeypatch, review_job)
        repo = ReviewRepo([position()])
        repo.client = _client(rows)
        assert review_job.send_periodic_reviews(repo, review_settings(), now=MONTH_END) == 1
    assert len(calls) == 1 and rows == []  # no queue rows written


def test_a_refused_send_hands_the_slot_back_for_the_next_firing():
    rows: list[dict] = []
    queue = SendQueue(_client(rows))
    result = queued_send(queue, "u1", "daily_digest", "evening", THURSDAY.date(), THURSDAY, lambda: DispatchResult(attempted=True, ok=False, error_message="x"))
    assert result is not None and rows[0]["status"] == "due"
    assert queue.claim("u1", "daily_digest", "evening", THURSDAY.date(), THURSDAY) is True  # claimable again


def test_a_send_that_raises_frees_the_slot_and_still_raises():
    rows: list[dict] = []
    queue = SendQueue(_client(rows))

    def boom():
        raise RuntimeError("down")

    with pytest.raises(RuntimeError):
        queued_send(queue, "u1", "daily_digest", "evening", THURSDAY.date(), THURSDAY, boom)
    assert rows[0]["status"] == "due"


def test_without_a_queue_queued_send_is_just_the_send():
    sentinel = object()
    assert queued_send(None, "u1", "daily_digest", "evening", THURSDAY.date(), THURSDAY, lambda: sentinel) is sentinel


def test_a_slot_the_table_would_refuse_is_refused_here_too():
    """The 10 Dec nightly: the digest queued under slot 'daily_digest', the table's check allows only morning and
    evening, and the digest failed every night once ENABLE_SEND_QUEUE was on. The in-memory table has no check."""
    queue = SendQueue(_client([]))
    with pytest.raises(ValueError, match="morning"):
        queue.add("u1", "daily_digest", "daily_digest", THURSDAY.date(), THURSDAY)
    queue.add("u1", "daily_digest", "evening", THURSDAY.date(), THURSDAY)  # the right shape is accepted
