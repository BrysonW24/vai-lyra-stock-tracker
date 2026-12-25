"""A small company is named only to a reader who holds or watches it. LUNR and SERV are on the Small Caps page."""

from __future__ import annotations

from dataclasses import replace
from types import SimpleNamespace

from tests.test_alert_log_dedupe import Repo, decision, settings, signal
from tests.test_digest_job import THURSDAY, FakeRepo, _capture, dispatch_settings
from tests.test_outcome_job import result, settings as outcome_settings
from workers.stock_scanner import outcome_job
from workers.stock_scanner.digest_job import send_digests
from workers.stock_scanner.main import _route_signal_alert
from workers.stock_scanner.notification_dispatch import DispatchResult
from workers.stock_scanner.small_names import is_small, may_be_named, own_symbols, small_names

ROWS = [{"symbol": "NVDA"}, {"symbol": "LUNR"}, {"symbol": "SERV"}]


def test_the_list_is_the_small_caps_pages() -> None:
    assert len(small_names()) >= 30
    assert is_small("lunr") and not is_small("NVDA")


def test_only_the_readers_own_small_companies_are_named() -> None:
    assert [r["symbol"] for r in may_be_named(ROWS)] == ["NVDA"]
    assert [r["symbol"] for r in may_be_named(ROWS, {"serv"})] == ["NVDA", "SERV"]


def test_a_book_that_cannot_be_read_names_nothing_small() -> None:
    def broken(user_id=None):
        raise RuntimeError("down")

    assert own_symbols(SimpleNamespace(load_portfolio_positions=broken, load_watchlist_items=broken), "u1") == set()


class DigestRepo(FakeRepo):
    """Two readers: u1 holds LUNR, u2 holds nothing."""

    def load_active_user_ids(self):
        return ["u1", "u2"]

    def load_portfolio_positions(self, user_id):
        return [SimpleNamespace(symbol="LUNR")] if user_id == "u1" else []

    def load_latest_signals_snapshot(self, timeframe, since):
        return [{"symbol": s, "signal_status": "strong_setup", "signal_score": 80, "signal_score_delta": 1} for s in ("NVDA", "LUNR", "SERV")]


def test_the_digest_names_a_small_company_to_its_holder_only(monkeypatch) -> None:
    calls = _capture(monkeypatch)
    send_digests(DigestRepo(), dispatch_settings(), now=THURSDAY, split_history=SimpleNamespace())
    named = {call["user_id"]: {row["symbol"] for row in call["payload"]["strong_names"]} for call in calls}
    assert named == {"u1": {"NVDA", "LUNR"}, "u2": {"NVDA"}}
    assert all("SERV" not in call["body"] for call in calls)


def _alert(monkeypatch, held: list[str]) -> int:
    repo = Repo(recent=False)
    repo.load_portfolio_positions = lambda user_id: [SimpleNamespace(symbol=s) for s in held]
    repo.load_watchlist_items = lambda user_id: []
    monkeypatch.setattr(
        "workers.stock_scanner.main.dispatch_notification",
        lambda *args, **kwargs: DispatchResult(attempted=True, ok=True, deduped=False),
    )
    small = SimpleNamespace(**{**vars(decision()), "symbol": "LUNR"})
    return _route_signal_alert(repo, settings(), None, None, signal(), small, "message")


def test_a_setup_alert_on_a_small_company_goes_only_to_its_holder(monkeypatch) -> None:
    assert _alert(monkeypatch, []) == 0
    assert _alert(monkeypatch, ["LUNR"]) == 1


def _followed_up(monkeypatch, held: list[str], symbols: list[str]) -> list[str]:
    sent: list[str] = []

    def dispatch(_settings, **kwargs):
        sent.append(kwargs["symbol"])
        return DispatchResult(attempted=True, ok=True, deduped=False)

    monkeypatch.setattr(outcome_job, "dispatch_notification", dispatch)
    repo = SimpleNamespace(
        followup_already_sent=lambda *_: False, save_alert=lambda **_: None,
        load_portfolio_positions=lambda user_id: [SimpleNamespace(symbol=s) for s in held], load_watchlist_items=lambda user_id: [],
    )
    on = replace(outcome_settings(), default_user_id="u1", notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s")
    outcome_job.send_followups(repo, on, [{"outcome": result(symbol, 0, 6.0)} for symbol in symbols], [])
    return sent


def test_a_follow_up_on_a_small_company_goes_only_to_its_holder(monkeypatch) -> None:
    assert _followed_up(monkeypatch, [], ["LUNR"]) == []
    assert _followed_up(monkeypatch, ["LUNR"], ["LUNR", "SERV"]) == ["LUNR"]


def test_a_small_company_left_out_does_not_use_up_a_follow_up(monkeypatch) -> None:
    monkeypatch.setattr(outcome_job, "MAX_FOLLOWUPS_PER_RUN", 1)
    assert _followed_up(monkeypatch, [], ["LUNR", "NVDA"]) == ["NVDA"]


def test_similar_setups_never_mix_small_companies_with_the_rest() -> None:
    night = [result("AMD", 0, 2.0), result("SERV", 0, 40.0)]
    assert outcome_job.similar_moves(result("NVDA", 0, 9.0), night) == [2.0]
    assert outcome_job.similar_moves(result("LUNR", 0, 9.0), night) == [40.0]
