"""The indicator chart registry holds together, and a broken one stops the job (workers/indicators/registry.py)."""

from __future__ import annotations

import copy
import json
from collections import Counter

import pytest

from workers.indicators import registry as reg


@pytest.fixture(scope="module")
def registry():
    return reg.load_registry()


@pytest.fixture(scope="module")
def markets():
    return reg._markets()


def test_the_registry_holds_the_200_charts_and_the_60_funds(registry):
    assert len(registry["charts"]) == 200
    assert Counter(chart["class"] for chart in registry["charts"]) == {
        "shares": 62, "commodities": 36, "currencies": 30, "bonds_rates": 32, "volatility_internals": 18, "australia": 22,
    }
    assert Counter(etf["exchange"] for etf in registry["etfs"]) == {"US": 32, "AU": 28}


def test_a_broken_registry_names_every_fault(registry, markets):
    broken = copy.deepcopy(registry)
    charts = {chart["id"]: chart for chart in broken["charts"]}
    charts["EQ01"]["pair"] = "ZZ99"
    charts["BD06"]["series"] = "BD04-BD09"  # BD09 is listed below BD06, so it is not built yet
    charts["EQ05"]["exchange"] = "XX"
    charts["VI08"]["members"] = ["AU04", "AU99"]
    broken["etfs"][0]["same_as"] = "EQ02"  # SPY is not the Nasdaq 100 series
    broken["etfs"][1]["id"] = "EQ03"

    faults = reg.problems(broken, markets)
    assert faults == [
        "EQ03: id used twice",
        "EQ01: pair 'ZZ99' is not another chart",
        "EQ05: exchange 'XX' has no close time in the world contract",
        "BD06: derived from 'BD04-BD09', which is not two charts listed above it",
        "VI08: breadth members ['AU99'] are not charts",
        "ET01: same_as 'EQ02' is not a chart of the same series",
    ]
    assert reg.problems(registry, markets) == []


def test_a_home_market_only_these_charts_need_is_kept_beside_the_world_boards(registry, markets):
    assert "NO" not in markets and not [fault for fault in reg.problems(registry, markets) if "EQ39" in fault]
    contract = {"markets": {"US": {"timezone": "America/New_York", "open": "09:30", "close": "16:00"}}}
    both = reg.all_markets(registry, contract)
    assert both["US"] == contract["markets"]["US"] and both["NO"]["timezone"] == "Europe/Oslo"

    broken = copy.deepcopy(registry)
    broken["markets"]["US"] = {"timezone": "America/New_York", "open": "09:30", "close": "13:00"}
    next(c for c in broken["charts"] if c["id"] == "FX06")["series"] = "CNY"
    assert reg.problems(broken, markets) == [
        "US: already has a close time in the world contract",
        "FX06: ecb_fx 'CNY' is not two series",
    ]


def test_every_chart_has_a_short_name_no_other_chart_can_be_taken_for(registry, markets):
    beside = Counter((chart["class"], chart.get("part"), chart["short"]) for chart in registry["charts"])
    assert [key for key, times in beside.items() if times > 1] == []
    away = Counter(chart.get("alone", chart["short"]) for chart in registry["charts"])
    assert [name for name, times in away.items() if times > 1] == []

    broken = copy.deepcopy(registry)
    broken["charts"][0]["short"] = "S&P 500 index"
    assert reg.problems(broken, markets) == ["EQ01: short name 'S&P 500 index' is over 10 characters"]


def test_loading_a_broken_registry_refuses_to_run(registry, tmp_path):
    broken = copy.deepcopy(registry)
    broken["charts"][0]["unit"] = "dollars"
    path = tmp_path / "indicators.json"
    path.write_text(json.dumps(broken))
    with pytest.raises(reg.RegistryError, match="EQ01: unit 'dollars' is not percent or points"):
        reg.load_registry(path)


def test_each_yahoo_series_is_fetched_once(registry):
    symbols = reg.yahoo_symbols(registry)
    assert len(symbols) == len(set(symbols))
    assert {"^VIX3M", "^VIX", "RSP", "SPY"} <= set(symbols)  # both sides of each ratio
    assert "XLK" in symbols and "VAS.AX" in symbols  # a fund already charted is fetched once, an ASX fund too
    assert "3 Mo" not in symbols and "FCMYGBAG2D" not in symbols  # Treasury and RBA are not Yahoo
    assert "CNY=X" not in symbols and "USD/CNY" not in symbols  # nor is the ECB, which gives USD/CNY
