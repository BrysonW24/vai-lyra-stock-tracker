"""Reader guides: one per holder, from their own book, off by default, once per slot.

Every instant is absolute UTC and every zone explicit, so the results do not depend on the machine."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest

import workers.stock_scanner.digest_job as digest_job
import workers.stock_scanner.morning_guide as mg
import workers.stock_scanner.event_radar as event_radar
import workers.stock_scanner.reader_guide as rg
import workers.stock_scanner.trading_facts as tf
from tests.test_daily_read import _settings, _universe
from workers.stock_scanner.notification_dispatch import DispatchResult

SYDNEY = ZoneInfo("Australia/Sydney")
MORNING = datetime(2026, 10, 6, 21, 35, tzinfo=timezone.utc)  # Wed 7 Oct 08:35 in Sydney
EVENING = datetime(2026, 10, 7, 7, 5, tzinfo=timezone.utc)  # Wed 7 Oct 18:05 in Sydney


class _Query:
    def __init__(self, db, table):
        self.db, self.table_name, self.filters, self.row = db, table, {}, None

    def select(self, *_a, **_k):
        return self

    def eq(self, column, value):
        self.filters[column] = (value,)
        return self

    def in_(self, column, values):
        self.filters[column] = tuple(values)
        return self

    def gte(self, *_a, **_k):
        return self

    lte = order = limit = gte

    def insert(self, row, **_k):
        self.row = row
        return self

    def execute(self):
        if self.row is not None:
            self.db.setdefault(self.table_name, []).append(self.row)
            return SimpleNamespace(data=[self.row])
        if self.table_name in self.db.get("missing", ()):
            raise type("APIError", (RuntimeError,), {"code": self.db.get("code", "PGRST205")})("relation does not exist")
        rows = self.db.get(self.table_name, [])
        if self.table_name in ("portfolio_positions", "watchlist_items", "profiles", "notification_events", "preference_profiles"):
            rows = [r for r in rows if all(r.get(k) in v for k, v in self.filters.items())]
        return SimpleNamespace(data=rows)


def _position(user, symbol, **extra):
    return {"user_id": user, "symbol": symbol, "is_active": True, "currency": "USD", **extra}


@pytest.fixture
def app(monkeypatch):
    db = {
        "stock_tickers": _universe(),
        "portfolio_positions": [_position("u1", "NVDA", stop_loss_price=90.0), _position("u2", "AMD")],
        "watchlist_items": [],
        "profiles": [{"id": "u1", "display_name": "Sam Lee"}, {"id": "u2", "display_name": "Ari"}],
        "market_calendar_events": [{"event_date": "2026-10-07", "title": "US CPI"}],
    }
    prefs: dict[str, dict] = {}
    sent: list[dict] = []
    runs: list[dict] = []
    company: list[dict] = []
    client = SimpleNamespace(table=lambda name: _Query(db, name))
    repo = SimpleNamespace(
        client=client,
        load_active_user_ids=lambda: ["u1", "u2", "watcher"],
        load_user_alert_preferences=lambda user: prefs.get(user, {}),
        load_company_events_window=lambda start, end: company,
        create_run=lambda job, tf: "run-1",
        finish_run=lambda run_id, **kwargs: runs.append(kwargs),
    )
    monkeypatch.setattr(rg, "SupabaseRepository", lambda settings: repo)
    monkeypatch.setattr(rg, "load_settings", lambda: _settings(notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s", default_user_id="operator"))

    def fake_dispatch(settings, **kwargs):
        key = kwargs["payload"]["dedupe_key"]
        sent.append(kwargs)
        event_id = f"e{len(sent)}"
        at = app_state.now.isoformat()
        db.setdefault("notification_events", []).append({"id": event_id, "user_id": kwargs["user_id"], "type": "daily_digest", "dedupe_key": key, "created_at": at, "payload": kwargs["payload"]})
        return DispatchResult(attempted=True, ok=True, delivered=True)

    monkeypatch.setattr(rg, "dispatch_notification", fake_dispatch)
    monkeypatch.setenv("ENABLE_READER_GUIDE", "true")
    for name in ("LYRA_REHEARSAL", "ENABLE_MORNING_GUIDE", "ENABLE_SCHEDULED_UPDATES"):
        monkeypatch.delenv(name, raising=False)
    quotes = {"NVDA": mg.Quote("NVDA", 104.0, 4.0, date(2026, 10, 6), True), "AMD": mg.Quote("AMD", 97.0, -3.0, date(2026, 10, 6), True)}
    earnings = {"NVDA": date(2026, 10, 7)}

    def run(now):
        app_state.now = now
        return rg.run(now=now, quote_fn=lambda s, _: quotes.get(s), earnings_fn=lambda s, day: earnings.get(s) if earnings.get(s, date.min) >= day else None)

    app_state = SimpleNamespace(db=db, prefs=prefs, sent=sent, runs=runs, company=company, earnings=earnings, run=run, now=MORNING, client=client)
    return app_state


def test_nothing_runs_until_the_switch_is_on(app, monkeypatch):
    monkeypatch.delenv("ENABLE_READER_GUIDE")
    assert app.run(MORNING) == 0
    assert app.sent == [] and app.db.get("ai_runs") is None


def test_a_rehearsal_builds_and_records_every_message_and_sends_none(app, monkeypatch):
    monkeypatch.delenv("ENABLE_READER_GUIDE")
    monkeypatch.setenv("LYRA_REHEARSAL", "1")
    assert app.run(EVENING) == 0
    assert app.sent == []
    assert sorted((r["agent_name"], r["user_id"]) for r in app.db["ai_runs"]) == [("reader_evening", "u1"), ("reader_evening", "u2"), ("reader_guide", "u1"), ("reader_guide", "u2")]
    assert all(r["output_payload"]["mode"] == "rehearsal" for r in app.db["ai_runs"])
    assert app.runs[0]["payload"]["built"] == 4 and app.runs[0]["payload"]["sent"] == 0


def test_each_holder_gets_their_own_book_once(app):
    assert app.run(MORNING) == 0
    assert [m["user_id"] for m in app.sent] == ["u1", "u2"], "a reader with no holdings gets none"
    first, second = app.sent
    assert first["body"].startswith("Morning, Sam. Wednesday 7 October, Sydney time.")
    assert "NVDA" in first["body"] and "AMD" not in first["body"]
    assert "AMD" in second["body"] and "NVDA" not in second["body"]
    assert "None of the levels" not in second["body"]
    assert "The level you set was not reached at the last close." in first["body"]
    assert first["body"].endswith("Lyra is in pilot and covers only the US tech names it scans.")
    assert "<" not in first["body"] and "Anthropic" not in first["body"]
    assert first["notification_type"] == "daily_digest" and first["symbol"] == ""
    assert first["payload"]["dedupe_key"] == "reader_guide:morning:u1:2026-10-07"
    assert app.run(datetime(2026, 10, 6, 22, 35, tzinfo=timezone.utc)) == 0
    assert len(app.sent) == 2, "a second firing sends nothing"


def test_the_morning_follows_the_readers_time_zone_and_quiet_hours(app):
    app.prefs["u1"] = {"timezone": "Australia/Perth", "digest_time": "07:00:00"}  # Perth is 05:35 at MORNING
    app.prefs["u2"] = {"digest_time": "07:00:00", "quiet_start": "22:00:00", "quiet_end": "09:00:00"}
    assert app.run(MORNING) == 0
    assert app.sent == []
    assert app.run(datetime(2026, 10, 6, 23, 5, tzinfo=timezone.utc)) == 0  # 07:05 Perth, 10:05 Sydney
    assert [m["user_id"] for m in app.sent] == ["u1", "u2"]


def _chose(app, user, **schedule):
    app.db.setdefault("preference_profiles", []).append({"user_id": user, "profile": {"schedule": {"timezone": "Australia/Sydney", "days": [1, 2, 3, 4, 5], **schedule}}})


def test_the_saved_schedule_sets_the_times_and_days(app):
    _chose(app, "u1", morning="10:00", evening=None)
    _chose(app, "u2", morning="08:30", evening="18:00", days=[1, 2])  # not Wednesday
    assert app.run(MORNING) == 0 and app.sent == []
    assert app.run(datetime(2026, 10, 6, 23, 17, tzinfo=timezone.utc)) == 0  # 10:17 Sydney
    assert [m["user_id"] for m in app.sent] == ["u1"]
    assert app.run(EVENING) == 0
    assert len(app.sent) == 1, "u1 turned the evening off"


def test_a_time_inside_quiet_hours_waits_and_keeps_its_own_date(app):
    _chose(app, "u1", morning=None, evening="23:00")
    app.db["portfolio_positions"] = [_position("u1", "NVDA")]
    app.earnings["NVDA"] = date(2026, 10, 8)
    assert app.run(datetime(2026, 10, 7, 12, 17, tzinfo=timezone.utc)) == 0  # 23:17 Wed, quiet
    assert app.sent == []
    assert app.run(datetime(2026, 10, 7, 20, 17, tzinfo=timezone.utc)) == 0  # 07:17 Thu
    assert [m["payload"]["dedupe_key"] for m in app.sent] == ["reader_guide:evening:u1:2026-10-08"]


def test_a_schedule_that_cannot_be_read_sends_nothing(app):
    app.db["missing"], app.db["code"] = ("preference_profiles",), "57014"
    assert app.run(MORNING) == 1 and app.sent == []
    app.db["code"] = "PGRST205"  # the table is not there yet: nobody has chosen anything
    assert app.run(MORNING) == 0 and len(app.sent) == 2


@pytest.mark.parametrize("prefs", [{"digest_enabled": False}, {"mute_all": True}, {"alert_mode": "muted"}, {"muted_until": "2026-10-08T00:00:00+00:00"}])
def test_a_reader_who_turned_summaries_off_gets_nothing(app, prefs):
    app.prefs["u1"] = prefs
    app.prefs["u2"] = prefs
    assert app.run(MORNING) == 0 and app.sent == []


def test_no_guide_on_a_morning_with_no_new_session(app):
    assert app.run(datetime(2026, 10, 10, 21, 35, tzinfo=timezone.utc)) == 0  # Sunday in Sydney
    assert app.sent == []


def test_when_the_sent_history_cannot_be_read_nothing_is_sent(app):
    app.db["missing"] = ("notification_events",)
    assert app.run(MORNING) == 1
    assert app.sent == []


def test_tonight_lists_only_events_for_the_readers_names(app):
    assert app.run(EVENING) == 0
    assert [m["user_id"] for m in app.sent] == ["u1"], "u2 has nothing scheduled, so nothing is sent"
    body = app.sent[0]["body"]
    assert app.sent[0]["title"] == "Tonight - Wednesday 7 October in the US"
    assert "- NVDA is listed to report earnings on Wed 7 Oct (US date)." in body
    assert "- US CPI." in body and "found for 1 of 1 names" in body
    assert app.sent[0]["payload"]["dedupe_key"] == "reader_guide:evening:u1:2026-10-07"


def test_a_sample_calendar_row_is_never_shown(app):
    app.earnings.clear()
    app.company.append({"event_id": "earnings-nvda-20261007", "event_date": "2026-10-07", "ticker": "NVDA", "event_type": "earnings"})
    assert app.run(EVENING) == 0 and app.sent == []
    app.company[0]["event_id"] = "earnings-NVDA-2026-10-07"
    assert app.run(EVENING) == 0
    assert len(app.sent) == 1


def test_holdings_in_another_currency_are_left_out_and_counted(app):
    app.db["portfolio_positions"].append(_position("u1", "BHP.AX", currency="AUD"))
    assert app.run(MORNING) == 0
    body = app.sent[0]["body"]
    assert "BHP" not in body and "1 holding priced in another currency is not in this guide." in body


def test_the_operator_is_not_sent_a_second_morning_guide(app, monkeypatch):
    monkeypatch.setenv("ENABLE_MORNING_GUIDE", "true")
    app.db["portfolio_positions"] = [_position("operator", "NVDA")]
    rg.SupabaseRepository(None).load_active_user_ids = lambda: ["operator"]
    assert app.run(MORNING) == 0 and app.sent == []


def test_the_guide_stands_in_for_the_daily_digest(app, monkeypatch):
    dispatched: list[str] = []
    monkeypatch.setattr(digest_job, "dispatch_notification", lambda settings, **kw: dispatched.append(kw["user_id"]) or DispatchResult(attempted=True, ok=True))
    repo = SimpleNamespace(
        client=app.client,
        load_active_user_ids=lambda: ["u1", "watcher"],
        load_user_alert_preferences=lambda user: {},
        load_latest_signals_snapshot=lambda *_: [],
        load_alerts_since=lambda *_a, **_k: [],
        load_watchlist_items=lambda user_id=None: [],
        save_alert=lambda **_: None,
    )
    settings = _settings(notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s")
    wednesday = datetime(2026, 10, 7, 22, 5, tzinfo=timezone.utc)
    digest_job.send_digests(repo, settings, now=wednesday)
    assert dispatched == ["watcher"]
    monkeypatch.setenv("ENABLE_READER_GUIDE", "false")
    dispatched.clear()
    digest_job.send_digests(repo, settings, now=wednesday)
    assert dispatched == ["u1", "watcher"]


def _watcher(app, monkeypatch):
    monkeypatch.setenv("ENABLE_SCHEDULED_UPDATES", "true")
    app.db["watchlist_items"] = [{"user_id": "watcher", "symbol": "AMD", "is_active": True, "target_price": 100.0}]


def test_updates_reach_watchers_and_every_message_ends_on_a_fact(app, monkeypatch):
    _watcher(app, monkeypatch)
    monkeypatch.delenv("ENABLE_READER_GUIDE")
    assert app.run(MORNING) == 0
    assert [m["user_id"] for m in app.sent] == ["u1", "u2", "watcher"]
    body = app.sent[2]["body"]
    assert app.sent[2]["title"] == "Morning update - Wednesday 7 October"
    assert "- AMD $97.00" in body and "at or below the $100.00 level you set" in body
    assert all("\n\nTrading fact: " in m["body"] and "Source: " in m["body"] for m in app.sent)
    assert [m["payload"]["fact_id"] for m in app.sent] == ["tf-001"] * 3
    assert app.run(EVENING) == 0
    evening = {m["user_id"]: m for m in app.sent[3:]}
    assert sorted(evening) == ["u1", "u2", "watcher"], "a quiet evening still carries the short update"
    assert "No earnings date for your names was found for Wed 7 Oct" in evening["u2"]["body"]
    assert evening["u2"]["payload"]["fact_id"] == "tf-002"


def test_facts_go_round_the_whole_list_before_any_repeats():
    facts = tf.load_facts()
    assert len({f.id for f in facts}) == len(facts) >= 20
    had: list[str] = []
    for _ in facts:
        had.insert(0, tf.next_fact(facts, had).id)
    assert len(set(had)) == len(facts)
    assert tf.next_fact(facts, had).id == facts[0].id


def test_no_fact_says_what_to_do_and_each_cites_a_page():
    advice = re.compile(r"\b(you should|should|consider|we recommend|recommended|must|best to|buy now|sell now|good time)\b", re.I)
    for fact in tf.load_facts():
        assert not advice.search(fact.body), fact.id
        assert fact.url.startswith("https://") and fact.source and "\u2014" not in fact.body


def test_the_digest_stands_down_for_a_watcher_only_with_updates_on(app, monkeypatch):
    _watcher(app, monkeypatch)
    assert rg.guide_replaces_digest(app.client, "watcher") is True
    monkeypatch.setenv("ENABLE_SCHEDULED_UPDATES", "false")
    assert rg.guide_replaces_digest(app.client, "watcher") is False


def test_earnings_notices_stay_unless_the_evening_calendar_carries_them(app, monkeypatch):
    app.db["portfolio_positions"].append(_position("u1", "BHP.AX", currency="AUD"))
    schedules = app.db["preference_profiles"] = []
    repo = SimpleNamespace(client=app.client, load_user_alert_preferences=lambda user: app.prefs.get(user, {}))

    def left_to_the_calendar() -> set[str]:
        return rg.evening_calendar_names(repo, "u1", EVENING)

    def notified() -> list[str]:
        sent: list[str] = []
        monkeypatch.setattr(event_radar, "dispatch_notification", lambda settings, **kw: sent.append(kw["symbol"]) or DispatchResult(attempted=True, ok=True, delivered=True))
        radar_repo = SimpleNamespace(
            client=app.client,
            load_user_alert_preferences=repo.load_user_alert_preferences,
            load_company_events_window=lambda *_: [{"event_type": "earnings", "ticker": t, "event_date": "2026-10-08"} for t in ("NVDA", "BHP.AX")],
            load_upcoming_ipos=lambda *_: [],
            load_active_user_ids=lambda: ["u1"],
            load_portfolio_positions=lambda user: [SimpleNamespace(symbol="NVDA"), SimpleNamespace(symbol="BHP.AX")],
            load_watchlist_items=lambda user: [],
        )
        event_radar.send_event_notices(radar_repo, _settings(notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s"), now=EVENING)
        return sorted(sent)

    assert left_to_the_calendar() == {"NVDA"}
    assert notified() == ["BHP.AX"], "the calendar lists US names only"
    app.prefs["u1"] = {"digest_enabled": False}
    assert left_to_the_calendar() == set() and notified() == ["BHP.AX", "NVDA"]
    app.prefs.clear()
    for schedule in ({"evening": None}, {"days": [1, 3]}):
        schedules[:] = [{"user_id": "u1", "profile": {"schedule": schedule}}]
        assert left_to_the_calendar() == set() and notified() == ["BHP.AX", "NVDA"], schedule
    schedules[:] = [{"user_id": "u1", "profile": {"schedule": {"morning": None, "days": [1, 2, 3, 4, 5]}}}]
    assert left_to_the_calendar() == {"NVDA"}


def test_one_readers_failed_read_does_not_stop_the_next_readers_notices(app, monkeypatch, caplog):
    sent: list[str] = []
    monkeypatch.setattr(event_radar, "dispatch_notification", lambda settings, **kw: sent.append(kw["user_id"]) or DispatchResult(attempted=True, ok=True, delivered=True))

    def preferences(user):
        if user == "u1":
            raise RuntimeError("read timed out")
        return {"digest_enabled": False}

    repo = SimpleNamespace(
        client=app.client,
        load_user_alert_preferences=preferences,
        load_company_events_window=lambda *_: [{"event_type": "earnings", "ticker": "AMD", "event_date": "2026-10-08"}],
        load_upcoming_ipos=lambda *_: [],
        load_active_user_ids=lambda: ["u1", "u2"],
        load_portfolio_positions=lambda user: [SimpleNamespace(symbol="AMD")],
        load_watchlist_items=lambda user: [],
    )
    settings = _settings(notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s")
    with pytest.raises(RuntimeError, match="failed for 1 of 2 readers"):
        event_radar.send_event_notices(repo, settings, now=EVENING)
    assert sent == ["u2"]
    assert "Event notices skipped for one reader: RuntimeError: read timed out" in caplog.text
    # The skipped-reader line must not name the reader or the ticker. (The per-dispatch outcome line
    # for the reader who WAS reached legitimately carries its own account id and ticker.)
    skipped = " ".join(r.getMessage() for r in caplog.records if "skipped for one reader" in r.getMessage())
    assert skipped and "u1" not in skipped and "AMD" not in skipped
