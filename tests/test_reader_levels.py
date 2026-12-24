from datetime import datetime, timezone
from types import SimpleNamespace

from workers.stock_scanner.alert_engine import reader_level_decisions
from workers.stock_scanner.digest_job import quiet_levels_line


def overlay(price: float, level: float | None = 120.0, symbol: str = "NVDA"):
    return SimpleNamespace(
        symbol=symbol,
        current_price=price,
        candle_time=datetime(2026, 12, 7, 15, tzinfo=timezone.utc),
        explanation={"target_price": level},
        user_id="u1",
    )


def test_a_crossing_is_reported_once_in_the_readers_words():
    [decision] = reader_level_decisions([overlay(118.4)], {"NVDA": 121.0})
    assert decision.reason == "NVDA closed the hour at US$118.40, below the US$120.00 level you set."
    assert decision.payload["dedupe_key"] == "reader_level:NVDA:below:120.00:2026-12-07"
    assert reader_level_decisions([overlay(118.0)], {"NVDA": 118.4}) == []


def test_the_price_carries_its_currency_only_where_the_symbol_says_it():
    [asx] = reader_level_decisions([overlay(41.2, 42.0, "BHP.AX")], {"BHP.AX": 42.5})
    assert asx.reason == "BHP.AX closed the hour at A$41.20, below the A$42.00 level you set."
    [us] = reader_level_decisions([overlay(1250.5, 1200.0, "BRK-B")], {"BRK-B": 1190.0})
    assert us.reason == "BRK-B closed the hour at US$1,250.50, above the US$1,200.00 level you set."
    # A London or Toronto listing's currency is not known from the symbol, so it keeps the bare sign.
    [london] = reader_level_decisions([overlay(4.1, 4.2, "VOD.L")], {"VOD.L": 4.3})
    assert london.reason == "VOD.L closed the hour at $4.10, below the $4.20 level you set."


def test_above_and_no_level():
    assert reader_level_decisions([overlay(121.0)], {"NVDA": 119.0})[0].alert_type == "reader_level_above"
    assert reader_level_decisions([overlay(121.0, None)], {"NVDA": 119.0}) == []
    assert reader_level_decisions([overlay(121.0)], {}) == []


def test_the_quiet_day_line():
    assert quiet_levels_line(2, []) == "None of the 2 levels you set was crossed today."
    assert quiet_levels_line(1, [{"alert_type": "score_jump"}]) == "The level you set was not crossed today."
    assert quiet_levels_line(2, [{"alert_type": "reader_level_below"}]) is None
    assert quiet_levels_line(0, []) is None
    # A level on a name Lyra does not scan is never reported as not crossed.
    assert quiet_levels_line(0, [], unscanned=1) == "1 level you set is saved but not yet checked: Lyra only checks names it scans."
    assert quiet_levels_line(1, [], unscanned=2) == (
        "The level you set on names Lyra scans was not crossed today. 2 levels you set are saved but not yet checked: Lyra only checks names it scans."
    )


def _dated(stamp):
    one = overlay(118.4)
    one.explanation["target_price_set_at"] = stamp
    return reader_level_decisions([one], {"NVDA": 121.0})[0].reason


def test_the_short_message_gets_the_level_price_and_set_date_as_figures_of_their_own():
    one = overlay(118.4)
    one.explanation["target_price_set_at"] = "2026-12-02T20:00:00+00:00"
    [decision] = reader_level_decisions([one], {"NVDA": 121.0})
    assert decision.payload["target_price"] == 120.0
    assert decision.payload["current_price"] == 118.4
    assert decision.payload["target_price_set_at"] == "2026-12-02T20:00:00+00:00"
    assert decision.payload["level_note"] == ""
    # The hour that was read rides with the figures, so a message held overnight can say its day.
    assert decision.payload["candle_time"] == one.candle_time.isoformat()
    # No date held: the figure is empty, never a guess.
    [undated] = reader_level_decisions([overlay(118.4)], {"NVDA": 121.0})
    assert undated.payload["target_price_set_at"] is None


def test_the_date_the_level_was_set_is_said_in_sydney_time():
    assert _dated("2026-12-02T20:00:00+00:00").endswith("the US$120.00 level you set on 3 December.")
    assert _dated("2025-11-30T01:00:00Z").endswith("level you set on 30 November 2025.")


def test_without_a_date_the_wording_is_unchanged():
    assert _dated(None).endswith("the US$120.00 level you set.")
    assert _dated("not a date").endswith("the US$120.00 level you set.")
