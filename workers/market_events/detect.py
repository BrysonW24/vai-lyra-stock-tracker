"""Which stored sessions were a market move worth recording, and how to say so. Pure: no network.

A row records that something happened. It never says why, recommends nothing, and a market with no
stored session is left out - never treated as flat.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from statistics import median
from typing import Any

from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = ROOT / "contracts" / "market-events.json"
THEME_MAP = ROOT / "src" / "lib" / "generated" / "theme-companies.json"
_REGION_ORDER = {"asia": 0, "europe": 1, "us": 2}
_REGION_NAME = {"asia": "Asia", "europe": "Europe", "us": "the US"}


def load_contract(path: Path = CONTRACT) -> dict[str, Any]:
    return json.loads(path.read_text())


def symbols_read(contract: dict[str, Any]) -> list[str]:
    symbols = [index["symbol"] for index in contract["indexes"]]
    for theme in contract["themes"]:
        for session in theme["sessions"]:
            symbols += session.get("names") or [session["index"]]
    return sorted(set(symbols))


def theme_tickers(theme: dict[str, Any], theme_map: list[dict[str, Any]] | None = None) -> list[str]:
    """The names a theme's move touches: what a reader might hold."""
    companies = json.loads(THEME_MAP.read_text()) if theme_map is None else theme_map
    found = {
        c["symbol"] for c in companies
        if c.get("theme") == theme["id"] or any(node.startswith(theme["theme_nodes"]) for node in c.get("nodes") or [])
    }
    found |= {t.symbol for t in NASDAQ_TECH_UNIVERSE if theme["universe_industry"] in t.industry}
    for session in theme["sessions"]:
        found |= set(session.get("names") or [])
    found |= set(theme["aliases"].values())
    return sorted(found)


def _figure(row: dict[str, Any]) -> dict[str, Any]:
    return {key: row.get(key) for key in ("symbol", "previous_close", "close", "change", "read_at", "source")}


def _event(kind: str, subject: str, region: str, day: str, move: float, threshold: float, **extra: Any) -> dict[str, Any]:
    return {
        "id": f"{kind}:{subject}:{day}",
        "kind": kind,
        "subject": subject,
        "region": region,
        "session_date": day,
        "direction": "up" if move > 0 else "down",
        "move_pct": round(move, 2),
        "threshold_pct": threshold,
        "strength": round(abs(move) / threshold, 2),
        **extra,
    }


def detect_day(contract: dict[str, Any], day: str, rows: dict[str, dict[str, Any]], theme_map: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """Events for one exchange date, from that date's rows by symbol. Themes first, then indexes."""
    def moved(symbol: str) -> float | None:
        row = rows.get(symbol)
        return float(row["change"]) if row and row.get("change") is not None and row.get("unit", "percent") == "percent" else None

    events: list[dict[str, Any]] = []
    themed: dict[tuple[str, str], tuple[str, list[str]]] = {}  # (region, direction) -> theme, tickers
    for theme in contract["themes"]:
        tickers = theme_tickers(theme, theme_map)
        for session in theme["sessions"]:
            names = session.get("names") or [session["index"]]
            read = [symbol for symbol in names if moved(symbol) is not None]
            if len(read) < min(contract["min_theme_names"], len(names)):
                continue
            move = median(moved(symbol) for symbol in read)
            if abs(move) < session["threshold"]:
                continue
            event = _event(
                "theme_move", f"theme:{theme['id']}:{session['region']}", session["region"], day, move, session["threshold"],
                tickers=tickers, themes=[theme["id"]],
                evidence={"names": [_figure(rows[s]) for s in read], "missing": [s for s in names if s not in read]},
            )
            event["thread_key"] = f"{theme['id']}:{event['direction']}"
            events.append(event)
            themed[(session["region"], event["direction"])] = (theme["id"], tickers)

    for index in contract["indexes"]:
        move = moved(index["symbol"])
        if move is None or abs(move) < index["threshold"]:
            continue
        event = _event("index_move", index["symbol"], index["region"], day, move, index["threshold"], evidence={"names": [_figure(rows[index["symbol"]])], "missing": []})
        # An index carries a theme only when that theme moved the same way, there, that day.
        theme_id, tickers = themed.get((index["region"], event["direction"]), (None, []))
        event["themes"] = [theme_id] if theme_id else []
        event["tickers"] = tickers
        event["thread_key"] = f"{index['symbol']}:{event['direction']}"
        events.append(event)
    return events


def _order(event: dict[str, Any]) -> tuple[str, int]:
    return str(event["session_date"]), _REGION_ORDER[event["region"]]


def _weekdays_before(day: date, count: int) -> date:
    while count:
        day -= timedelta(days=1)
        count -= day.weekday() < 5
    return day


def thread(contract: dict[str, Any], events: list[dict[str, Any]], history: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Link each event to the one it follows. `thread_day` counts dates, so Asia then the US on one date is day one."""
    fresh = {event["id"] for event in events}
    seen = [row for row in history if row["id"] not in fresh]
    for event in sorted(events, key=_order):
        since = _weekdays_before(date.fromisoformat(event["session_date"]), contract["thread_weekdays"]).isoformat()
        earlier = [e for e in seen if e["thread_key"] == event["thread_key"] and str(e["session_date"]) >= since and _order(e) <= _order(event)]
        previous = max(earlier, key=_order, default=None)
        event["previous_event_id"] = previous["id"] if previous else None
        same_date = previous is not None and str(previous["session_date"]) == event["session_date"]
        event["thread_day"] = 1 if previous is None else previous["thread_day"] + (not same_date)
        seen.append(event)
    return sorted(events, key=_order)


def _describe_name(contract: dict[str, Any], event: dict[str, Any], verb: str, size: str, when: str) -> str:
    figure = event["evidence"]["names"][0]
    line = f"{float(event['threshold_pct']):g}%"
    symbol = event["subject"]
    if event["kind"] == "name_move":
        return f"{symbol} moved {size} in one session ({verb} from {figure['previous_close']:.2f} to {figure['close']:.2f}) {when}; Lyra flags {line} or more."
    window = event["evidence"]["window_sessions"]
    return (f"{symbol} closed {size} below its highest close of the last {window} sessions {when} ({figure['close']:.2f} against {event['evidence']['high_close']:.2f}). "
            f"Lyra flags {line} or more, and this is the first session past it.")


def _describe_scheduled(event: dict[str, Any], when: str) -> str:
    title = event["evidence"]["title"]
    kind = event["subject"].split(":")[0]
    if kind == "ex-dividend":
        return f"{event['tickers'][0]} goes ex-dividend {when}: a share bought from that day no longer gets this dividend."
    if kind == "earnings":
        return f"{event['tickers'][0]} is due to report earnings {when}. Companies can move the date."
    return f"{title} is due {when}."


def describe(contract: dict[str, Any], event: dict[str, Any], held: set[str] | None = None) -> str:
    """What happened, and which of the reader's names it touches. Never why, never what to do."""
    day = date.fromisoformat(str(event["session_date"]))
    when = f"on {day.strftime('%A')} {day.day} {day.strftime('%B')}"
    if event["kind"] == "scheduled":
        return _describe_scheduled(event, when)
    verb = "rose" if event["direction"] == "up" else "fell"
    size = f"{abs(float(event['move_pct'])):.1f}%"
    if event["kind"] in ("name_move", "drawdown"):
        text = _describe_name(contract, event, verb, size, when)
    elif event["kind"] == "index_move":
        label = next((i["label"] for i in contract["indexes"] if i["symbol"] == event["subject"]), event["subject"])
        text = f"{label} {verb} {size} {when}."
    else:
        theme = next(t for t in contract["themes"] if t["id"] == event["themes"][0])
        count = len(event["evidence"]["names"])
        text = (f"The US chip index {verb} {size} {when}." if count == 1
                else f"{theme['label']} shares in {_REGION_NAME[event['region']]} {verb} {when}: the middle move of {count} names was {size}.")
    if event["kind"] in ("name_move", "drawdown"):
        return text + (f" On your list: {event['subject']}." if event["subject"] in (held or set()) else "")
    if event["thread_day"] > 1:
        text += f" This is day {event['thread_day']} of the {'rises' if event['direction'] == 'up' else 'falls'}."
    yours = sorted(set(event["tickers"]) & (held or set()))
    if yours:
        text += f" On your list: {', '.join(yours)}."
    return text
