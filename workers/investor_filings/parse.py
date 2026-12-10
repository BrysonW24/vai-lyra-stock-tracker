"""Read a 13F information table and turn it into positions (board row 391).

A 13F lists one line per holding per investment-discretion group. Three things the hand-typed page
got wrong are fixed here by construction:
  1. A line is a share line, an option line (putCall is Put or Call) or a debt line (type PRN). Option
     lines carry the *notional value of the underlying*, so adding them into a weight misstates the
     book. Weights are over share lines only; options are reported beside them.
  2. Lines for the same CUSIP are summed.
  3. Values are whole dollars from the first 2023 filings and thousands before, read from the quarter.
"""

from __future__ import annotations

import logging
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from typing import Any

LOGGER = logging.getLogger(__name__)
TOP_POSITIONS = 15
# A share count that moves by less than this is "hold" (rounding, small corporate actions).
HOLD_BAND = 0.05


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _text(node: ET.Element, name: str) -> str:
    for child in node.iter():
        if _local(child.tag) == name and child.text:
            return child.text.strip()
    return ""


def parse_info_table(xml_text: str, period_end: str) -> list[dict[str, Any]]:
    """Every line: {cusip, name, kind: 'shares'|'put'|'call'|'debt', shares, value_usd}."""
    scale = 1000 if period_end < "2023-01-01" else 1
    root = ET.fromstring(xml_text)
    lines: list[dict[str, Any]] = []
    for node in root.iter():
        if _local(node.tag) != "infoTable":
            continue
        cusip = _text(node, "cusip").upper()
        if not cusip:
            continue
        kind_raw = _text(node, "putCall").lower()
        unit = _text(node, "sshPrnamtType").upper()
        kind = kind_raw if kind_raw in ("put", "call") else ("debt" if unit == "PRN" else "shares")
        try:
            value = float(_text(node, "value") or 0) * scale
            shares = float(_text(node, "sshPrnamt") or 0)
        except ValueError:
            continue
        lines.append({"cusip": cusip, "name": _text(node, "nameOfIssuer"), "kind": kind, "shares": shares, "value_usd": value})
    return fix_units(lines)


def fix_units(lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rescale a filing whose values are in thousands although the rules say dollars.

    Some filers (Duquesne Family Office, 2026-09-30, accession 0001536411-26-000011) still report in
    thousands. The share lines' median implied price (value / shares) tells: listed stocks do not
    trade near a cent, so a median under $1 that becomes a price of $2 or more when multiplied by 1000
    is a book in thousands. Weights are unaffected either way; only the dollar figures are.

    Two limits, by design: a real book whose median price is between $0.20 and $1.00 would be inflated
    1000x (a penny-stock book), and a thousands book whose median price is $1,000 or more is missed.
    Every rescale is logged.
    """
    prices = sorted(l["value_usd"] / l["shares"] for l in lines if l["kind"] == "shares" and l["shares"] > 0 and l["value_usd"] > 0)
    if not prices:
        return lines
    median = prices[len(prices) // 2]
    if median < 1.0 and 2.0 <= median * 1000 <= 5000:
        LOGGER.info("13F values rescaled x1000: median implied price was $%.4f a share (a filing in thousands)", median)
        return [{**l, "value_usd": l["value_usd"] * 1000} for l in lines]
    return lines


def aggregate(lines: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """By CUSIP: shares and value summed over share lines; option value summed per put/call."""
    book: dict[str, dict[str, Any]] = defaultdict(lambda: {"name": "", "shares": 0.0, "value_usd": 0.0, "put_usd": 0.0, "call_usd": 0.0})
    for line in lines:
        row = book[line["cusip"]]
        row["name"] = row["name"] or line["name"]
        if line["kind"] == "shares":
            row["shares"] += line["shares"]
            row["value_usd"] += line["value_usd"]
        elif line["kind"] == "put":
            row["put_usd"] += line["value_usd"]
        elif line["kind"] == "call":
            row["call_usd"] += line["value_usd"]
    return dict(book)


def _action(shares: float, prev: float | None) -> str:
    if not prev:
        return "new"
    if shares <= 0:
        return "exit"
    change = shares / prev - 1
    if change > HOLD_BAND:
        return "increase"
    if change < -HOLD_BAND:
        return "reduce"
    return "hold"


def build_positions(current: dict[str, dict[str, Any]], previous: dict[str, dict[str, Any]] | None, top: int = TOP_POSITIONS) -> dict[str, Any]:
    """The largest share positions with their change, exits from the previous top list, and options.

    `previous` None means no earlier filing was read, so no action is claimed ('unknown').
    """
    total = sum(row["value_usd"] for row in current.values())
    ranked = sorted((c for c, r in current.items() if r["shares"] > 0), key=lambda c: -current[c]["value_usd"])
    positions: list[dict[str, Any]] = []
    for cusip in ranked[:top]:
        row = current[cusip]
        prev_shares = previous[cusip]["shares"] if previous and cusip in previous else 0.0
        positions.append({
            "cusip": cusip,
            "name": row["name"],
            "shares": row["shares"],
            "value_usd": row["value_usd"],
            "weight_pct": round(row["value_usd"] / total * 100, 3) if total else None,
            "action": _action(row["shares"], prev_shares) if previous is not None else "unknown",
            "prev_shares": prev_shares if previous is not None else None,
        })
    if previous is not None:
        prev_ranked = sorted((c for c, r in previous.items() if r["shares"] > 0), key=lambda c: -previous[c]["value_usd"])[:top]
        for cusip in prev_ranked:
            if current.get(cusip, {}).get("shares", 0) <= 0:
                held = current.get(cusip, {})
                # No shares left but options on the issuer are still reported: not an exit.
                action = "options_only" if held.get("put_usd", 0) > 0 or held.get("call_usd", 0) > 0 else "exit"
                positions.append({"cusip": cusip, "name": previous[cusip]["name"], "shares": 0.0, "value_usd": 0.0, "weight_pct": 0.0, "action": action, "prev_shares": previous[cusip]["shares"]})
    options = []
    for cusip, row in current.items():
        for kind, key in (("put", "put_usd"), ("call", "call_usd")):
            if row[key] > 0:
                options.append({"cusip": cusip, "name": row["name"], "kind": kind, "value_usd": row[key], "pct_of_shares_book": round(row[key] / total * 100, 3) if total else None})
    options.sort(key=lambda o: -o["value_usd"])
    return {"shares_value_usd": total, "positions": positions, "options": options[:top]}


_SUFFIX = re.compile(r"\b(INC|CORP|CORPORATION|CO|LTD|PLC|HOLDINGS?|CLASS [A-Z]|CL [A-Z]|COM|NEW)\b\.?", re.I)


def tidy_name(name: str) -> str:
    """'NVIDIA CORP' -> 'Nvidia' for display; the filing's own text is kept in the row's cusip lookup."""
    cleaned = re.sub(r"\s+", " ", _SUFFIX.sub("", name)).strip(" ,.")
    return cleaned.title() if cleaned else name.title()
