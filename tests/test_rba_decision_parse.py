"""RBA decision alert: the 8 Dec 2026 miss (board row 280).

On the day, the job polled for ~11 minutes and ended "parsed=False sent=0": the RBA year index
now wraps each title in <a><span itemprop="headline">..</span></a>, and the finder only matched
a title that was the link's bare text, so it never found the statement. These tests run the real
parser against what the RBA published (trimmed fixtures, fetched 2026-12-10). Nothing here sends:
the network, settings, repository and dispatch are all stubbed.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from workers.stock_scanner import rba_decision_job as job
from workers.stock_scanner.notification_dispatch import DispatchResult

FIXTURES = Path(__file__).parent / "fixtures" / "rba"
INDEX = (FIXTURES / "media-releases-2026-index-trimmed.html").read_text(encoding="utf-8")
STATEMENT = (FIXTURES / "mr-26-33-statement-trimmed.html").read_text(encoding="utf-8")
DECISION_URL = "https://www.rba.gov.au/media-releases/2026/mr-26-33.html"

# 8 Dec 2026, 3:00pm Sydney (UTC+11) - after the 2:30pm announcement.
NOW = datetime(2026, 12, 8, 4, 0, tzinfo=timezone.utc)


def test_finder_reads_the_span_wrapped_title_on_the_real_index():
    assert job.find_decision_release_url(INDEX) == DECISION_URL


def test_finder_only_takes_the_item_published_that_day():
    assert job.find_decision_release_url(INDEX, on_date="2026-12-08") == DECISION_URL
    # The index is newest-first and also lists an older meeting's decision (mr-26-30): asking for a
    # day with no decision must not fall back to a previous meeting's rate.
    assert job.find_decision_release_url(INDEX, on_date="2026-12-09") is None


def test_the_published_statement_parses_to_held_at_4_85():
    text = re.sub(r"<[^>]+>", " ", STATEMENT)
    assert job.parse_decision_statement(text) == job.ParsedDecision(action="held", rate_pct=4.85)


def _stub_world(monkeypatch, *, fetch):
    sent_to: list[dict] = []
    monkeypatch.setattr(job, "load_settings", lambda: SimpleNamespace(notification_dispatch_enabled=True, default_user_id="u1"))
    monkeypatch.setattr(job, "SupabaseRepository", lambda _s: SimpleNamespace(load_active_user_ids=lambda: ["u1"]))
    monkeypatch.setattr(job, "fetch_audusd_move_since", lambda _c: None)
    monkeypatch.setattr(job, "fetch_decision_text", fetch)

    def fake_dispatch(_settings, **kwargs):
        sent_to.append(kwargs)
        return DispatchResult(attempted=True, ok=True, delivered=True)

    monkeypatch.setattr(job, "dispatch_notification", fake_dispatch)
    return sent_to


def test_end_to_end_over_the_real_pages_quotes_the_rate(monkeypatch):
    def fake_get(url, **_kw):
        body = INDEX if url.endswith("/2026/") else STATEMENT
        return SimpleNamespace(text=body, raise_for_status=lambda: None)

    monkeypatch.setattr(job.requests, "get", fake_get)
    sent_to = _stub_world(monkeypatch, fetch=job.fetch_decision_text)
    sent, unparsed, nobody = job.execute(now=NOW, sleep=lambda _s: None)
    assert (sent, unparsed, nobody) == (1, False, None)
    assert sent_to[0]["title"] == "RBA holds at 4.85%"


def test_a_window_that_ends_unparsed_still_alerts_but_is_flagged(monkeypatch):
    sent_to = _stub_world(monkeypatch, fetch=lambda _now: None)
    sent, unparsed, nobody = job.execute(now=NOW, sleep=lambda _s: None)
    assert sent == 1 and unparsed is True and nobody is None
    assert sent_to[0]["title"] == "RBA decision is out"


def test_main_exits_non_zero_with_a_clear_line_when_unparsed(monkeypatch, caplog):
    _stub_world(monkeypatch, fetch=lambda _now: None)
    monkeypatch.setattr(job, "execute", lambda: (1, True, None))
    with caplog.at_level("ERROR"), pytest.raises(SystemExit) as exit_info:
        job.main()
    assert exit_info.value.code == 1
    assert "NOT PARSED" in caplog.text


def test_main_exits_clean_when_parsed(monkeypatch):
    monkeypatch.setattr(job, "execute", lambda: (1, False, None))
    job.main()


def _result(**kw):
    base = dict(attempted=True, ok=True, deduped=False, error_message=None, response=None, delivered=True)
    base.update(kw)
    return DispatchResult(**base)


def test_classify_dispatch_tells_the_four_outcomes_apart():
    assert job.classify_dispatch(_result()) == "reached"
    assert job.classify_dispatch(_result(ok=False, error_message="dispatch http 500: x")) == "failed"
    assert job.classify_dispatch(_result(deduped=True)) == "deduped"
    assert job.classify_dispatch(_result(delivered=False)) == "suppressed"


@pytest.mark.parametrize(
    "outcomes,word",
    [
        ({}, "no readers"),
        ({"u1": "failed"}, "errored"),
        ({"u1": "suppressed"}, "held back by the reader's own settings"),
        ({"u1": "deduped", "u2": "failed"}, "errored"),
    ],
)
def test_nobody_reached_line_names_which_it_was(outcomes, word):
    line = job.nobody_reached_line(outcomes)
    assert line is not None and "NOBODY" in line and word in line


def test_every_reader_deduped_is_a_success_not_a_miss():
    assert job.nobody_reached_line({"u1": "deduped", "u2": "deduped"}) is None


def test_nobody_reached_line_is_silent_when_someone_was_reached():
    assert job.nobody_reached_line({"u1": "suppressed", "u2": "reached"}) is None


@pytest.mark.parametrize("delivered,ok,deduped,word", [(False, True, False, "suppressed"), (None, False, False, "failed")])
def test_a_decision_day_nobody_reached_exits_non_zero_without_leaking_text(monkeypatch, caplog, delivered, ok, deduped, word):
    sent_to = _stub_world(monkeypatch, fetch=lambda _now: None)
    monkeypatch.setattr(
        job,
        "dispatch_notification",
        lambda _s, **kw: _result(ok=ok, deduped=deduped, delivered=delivered, error_message=None if ok else "dispatch http 500: boom", response={"deliveredChannels": []}),
    )
    monkeypatch.setattr(job, "fetch_decision_text", lambda _now: "leave the cash rate target unchanged at 4.85 per cent")
    real_execute = job.execute
    monkeypatch.setattr(job, "execute", lambda: real_execute(now=NOW, sleep=lambda _s: None))
    with caplog.at_level("INFO"), pytest.raises(SystemExit) as exit_info:
        job.main()
    assert exit_info.value.code == 1
    assert f"outcome={word}" in caplog.text and "NOBODY" in caplog.text
    assert "cash rate target was" not in caplog.text  # message body is never logged


def test_an_all_deduped_decision_day_exits_zero_and_logs_the_already_sent_line(monkeypatch, caplog):
    _stub_world(monkeypatch, fetch=lambda _now: "leave the cash rate target unchanged at 4.85 per cent")
    monkeypatch.setattr(job, "dispatch_notification", lambda _s, **kw: _result(deduped=True, delivered=None))
    real_execute = job.execute
    monkeypatch.setattr(job, "execute", lambda: real_execute(now=NOW, sleep=lambda _s: None))
    with caplog.at_level("INFO"):
        job.main()
    assert "already sent earlier today" in caplog.text
    assert not [r for r in caplog.records if r.levelname == "ERROR"]
