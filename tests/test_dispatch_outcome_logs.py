"""Row 282: the macro, CGT and event jobs log one line per dispatch (outcome flags only).

They used to count `reached_someone` and drop the rest, so a failed, deduped or suppressed send
was invisible. These jobs must NOT fail a run when nobody is reached (that is normal for them most
days), so the tests also pin the return value. Nothing sends: dispatch and the repo are stubbed.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from types import SimpleNamespace

import pytest

from workers.stock_scanner import cgt_radar, event_radar, macro_calendar
from workers.stock_scanner.notification_dispatch import (
    DispatchResult,
    classify_dispatch,
    log_dispatch_outcome,
)

NOW = datetime(2026, 12, 10, 1, 0, tzinfo=timezone.utc)
SECRET_TITLE = "SECRET-TITLE-TEXT"
SECRET_BODY = "SECRET-BODY-TEXT"


def _r(**kw):
    base = dict(attempted=True, ok=True, deduped=False, error_message=None, response=None, delivered=True)
    base.update(kw)
    return DispatchResult(**base)


OUTCOMES = {
    "reached": _r(),
    "deduped": _r(deduped=True, delivered=None),
    "suppressed": _r(delivered=False, response={"deliveredChannels": []}),
    "failed": _r(ok=False, error_message="dispatch http 500: boom", delivered=None),
}


@pytest.mark.parametrize("name", list(OUTCOMES))
def test_classify_dispatch(name):
    assert classify_dispatch(OUTCOMES[name]) == name


def test_log_line_has_flags_and_never_message_text_or_email(caplog):
    logger = logging.getLogger("t")
    with caplog.at_level("INFO", logger="t"):
        kind = log_dispatch_outcome(logger, "x", "user-123", OUTCOMES["failed"], symbol="NVDA")
    assert kind == "failed"
    assert "user=user-123 symbol=NVDA outcome=failed ok=False" in caplog.text
    assert "dispatch http 500" in caplog.text
    assert "@" not in caplog.text


def _settings():
    return SimpleNamespace(notification_dispatch_enabled=True, default_user_id="u1", default_timeframe="1h")


def _repo():
    return SimpleNamespace(
        load_active_user_ids=lambda: ["u1"],
        load_latest_audusd=lambda: None,
        load_portfolio_positions=lambda _u: [SimpleNamespace(symbol="NVDA")],
        load_watchlist_items=lambda _u: [],
        latest_close=lambda *_a: 1.0,
        load_company_events_window=lambda *_a: [],
        load_upcoming_ipos=lambda *_a: [],
    )


def _wire(monkeypatch, module, result):
    monkeypatch.setattr(
        module, "dispatch_notification", lambda _s, **kw: result
    )


def _setup_macro(monkeypatch):
    comp = SimpleNamespace(kind="fed_morning", title=SECRET_TITLE, body=SECRET_BODY, url="/calendar")
    monkeypatch.setattr(macro_calendar, "macro_companions_for", lambda *_a: [comp])
    return macro_calendar.send_macro_companions, "macro calendar", "kind=fed_morning"


def _setup_cgt(monkeypatch):
    notice = SimpleNamespace(symbol="NVDA", band="30d", position_id="p1", anniversary=date(2027, 1, 1), days_left=30, gain_pct=12.0)
    monkeypatch.setattr(cgt_radar, "cgt_notices_for", lambda *_a: [notice])
    monkeypatch.setattr(cgt_radar, "compose_cgt_notice", lambda _n: (SECRET_TITLE, SECRET_BODY))
    return cgt_radar.send_cgt_notices, "CGT radar", "symbol=NVDA band=30d"


def _setup_event(monkeypatch):
    notice = SimpleNamespace(symbol="NVDA", kind="earnings_t1", title=SECRET_TITLE, body=SECRET_BODY, event_date=date(2026, 12, 11), dedupe_suffix="x")
    monkeypatch.setattr(event_radar, "earnings_notices", lambda *_a: [notice])
    monkeypatch.setattr(event_radar, "ipo_notices", lambda *_a: [])
    monkeypatch.setattr(event_radar, "evening_calendar_names", lambda *_a: set())
    return event_radar.send_event_notices, "event radar", "symbol=NVDA"


MODULES = {"macro": (macro_calendar, _setup_macro), "cgt": (cgt_radar, _setup_cgt), "event": (event_radar, _setup_event)}


@pytest.mark.parametrize("which", list(MODULES))
@pytest.mark.parametrize("name", list(OUTCOMES))
def test_each_job_logs_the_outcome_and_still_returns_cleanly(monkeypatch, caplog, which, name):
    module, setup = MODULES[which]
    fn, label, labels = setup(monkeypatch)
    _wire(monkeypatch, module, OUTCOMES[name])
    with caplog.at_level("INFO"):
        sent = fn(_repo(), _settings(), now=NOW)  # must not raise: nobody reached is normal here
    assert sent == (1 if name == "reached" else 0)
    assert f"{label} dispatch: user=u1" in caplog.text
    assert f"outcome={name}" in caplog.text
    assert SECRET_TITLE not in caplog.text and SECRET_BODY not in caplog.text
