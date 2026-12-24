"""The indicator layer's chart registry (lyra-harness/indicators.json): load it and check it holds together.

The registry lives in the repo, not the database. A broken registry (a pair naming a chart that does not
exist, a curve built from a missing yield) must stop the job before it fetches anything, so `problems`
lists every fault and `load_registry` refuses a registry that has any.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "lyra-harness" / "indicators.json"
WORLD = ROOT / "contracts" / "world" / "instruments.json"

UNITS = {"percent", "points"}
SHORT_NAME = 10  # characters a small tile holds
BREADTH_MEMBERS = {"us_scan_list"}  # members named by list rather than by chart id


class RegistryError(ValueError):
    pass


def _markets(world: Path = WORLD) -> set[str]:
    return set(json.loads(world.read_text())["markets"])


def all_markets(registry: dict[str, Any], contract: dict[str, Any]) -> dict[str, Any]:
    """Every exchange a chart may close on: the world board's, and the few only these charts need (the registry's
    own "markets"), so a new home market here does not change the board."""
    return {**contract["markets"], **registry.get("markets", {})}


def problems(registry: dict[str, Any], markets: set[str]) -> list[str]:
    """Every way the registry fails to hold together; empty when it is sound."""
    found: list[str] = []
    own = registry.get("markets", {})
    for code in sorted(set(own) & markets):
        found.append(f"{code}: already has a close time in the world contract")
    markets = markets | set(own)
    classes = set(registry.get("classes", []))
    sources = set(registry.get("sources", {}))
    charts = registry.get("charts", [])
    etfs = registry.get("etfs", [])
    ids = [entry.get("id") for entry in charts + etfs]
    for duplicate in sorted({i for i in ids if ids.count(i) > 1}):
        found.append(f"{duplicate}: id used twice")
    known: set[str] = set()  # charts defined so far: a derived chart may only use charts above it
    chart_ids = {chart.get("id") for chart in charts}
    for chart in charts:
        cid = chart.get("id")
        if chart.get("class") not in classes:
            found.append(f"{cid}: class {chart.get('class')!r} is not one of the registry's classes")
        if chart.get("source") not in sources:
            found.append(f"{cid}: source {chart.get('source')!r} is not described in sources")
        if chart.get("unit") not in UNITS:
            found.append(f"{cid}: unit {chart.get('unit')!r} is not percent or points")
        if chart.get("exchange") is not None and chart["exchange"] not in markets:
            found.append(f"{cid}: exchange {chart['exchange']!r} has no close time in the world contract")
        if not chart.get("name"):
            found.append(f"{cid}: no name")
        if len(chart.get("short", "")) > SHORT_NAME:
            found.append(f"{cid}: short name {chart['short']!r} is over {SHORT_NAME} characters")
        pair = chart.get("pair")
        if pair is not None and (pair not in chart_ids or pair == cid):
            found.append(f"{cid}: pair {pair!r} is not another chart")
        series = chart.get("series", "")
        if chart.get("source") == "derived":
            parts = series.split("-")
            if len(parts) != 2 or not all(part in known for part in parts):
                found.append(f"{cid}: derived from {series!r}, which is not two charts listed above it")
        if chart.get("source") in ("ratio", "ecb_fx") and len([part for part in series.split("/") if part]) != 2:
            found.append(f"{cid}: {chart['source']} {series!r} is not two series")
        if chart.get("source") == "breadth":
            members = chart.get("members")
            if isinstance(members, list):
                missing = [member for member in members if member not in chart_ids]
                if not members or missing:
                    found.append(f"{cid}: breadth members {missing or members} are not charts")
            elif members not in BREADTH_MEMBERS:
                found.append(f"{cid}: breadth members {members!r} are not a known list")
        known.add(cid)
    by_id = {chart.get("id"): chart for chart in charts}
    for etf in etfs:
        eid = etf.get("id")
        if etf.get("exchange") not in markets:
            found.append(f"{eid}: exchange {etf.get('exchange')!r} has no close time in the world contract")
        same = etf.get("same_as")
        if same is not None and by_id.get(same, {}).get("series") != etf.get("series"):
            found.append(f"{eid}: same_as {same!r} is not a chart of the same series")
    return found


def load_registry(path: Path = REGISTRY, world: Path = WORLD) -> dict[str, Any]:
    registry = json.loads(path.read_text())
    faults = problems(registry, _markets(world))
    if faults:
        raise RegistryError("indicator registry does not hold together: " + "; ".join(faults))
    return registry


def yahoo_symbols(registry: dict[str, Any]) -> list[str]:
    """Every Yahoo series one run fetches, once each: the charts, both sides of each ratio, and the ETFs
    no chart already fetches."""
    symbols: set[str] = set()
    for chart in registry["charts"]:
        if chart["source"] == "yahoo":
            symbols.add(chart["series"])
        elif chart["source"] == "ratio":
            symbols.update(chart["series"].split("/"))
    symbols.update(etf["series"] for etf in registry.get("etfs", []) if etf.get("same_as") is None)
    return sorted(symbols)
