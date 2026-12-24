"""Twelve months of insider buying and selling, as totals by month and role class. Never a person.

Only open-market trades (codes P and S) in the company's own shares: grants, option exercises, tax and gifts are not a
decision to buy or sell. A month is the month the trade was FILED, within two business days of the trade, so reading a
month again replaces it whole and nothing is ever counted twice. Amended filings are left out for the same reason.
"""
from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import date
from typing import Any

MONTHS = 12
# Stored as one letter: o an officer, d a director, l an owner of over a tenth. The reader spells them out.
ROLES = (("isOfficer", "o"), ("isDirector", "d"), ("isTenPercentOwner", "l"))


def _root(xml_text: str) -> ET.Element | None:
    try:
        return ET.fromstring(re.sub(r'xmlns="[^"]+"', "", xml_text, count=1))
    except ET.ParseError:
        return None


def _true(text: str | None) -> bool:
    return (text or "").strip().lower() in ("1", "true")


def _number(node: ET.Element | None) -> float | None:
    try:
        return float(str((node.findtext("value") or node.text) if node is not None else "").replace(",", "").strip())
    except ValueError:
        return None


def issuer(xml_text: str) -> int | None:
    """SEC's number for the company whose shares were traded. A company's own list also holds the filings it made as
    the owner of ANOTHER company's shares, and those are not its insiders trading."""
    root = _root(xml_text)
    number = (root.findtext("issuer/issuerCik") or "").strip() if root is not None else ""
    return int(number) if number.isdigit() else None


def trades(xml_text: str) -> dict[str, Any] | None:
    """{role, bought, sold, planned_sold} in dollars, with the shares behind each, or None when it cannot be read.
    `unpriced` counts the open-market trades with no usable share count or price: they are in no total."""
    root = _root(xml_text)
    if root is None:
        return None
    relation = root.find("reportingOwner/reportingOwnerRelationship")
    role = next((name for field, name in ROLES if relation is not None and _true(relation.findtext(field))), None)
    bought = sold = shares_bought = shares_sold = 0.0
    unpriced = 0
    for trade in root.iter("nonDerivativeTransaction"):
        code = (trade.findtext("transactionCoding/transactionCode") or "").strip().upper()
        side = (trade.findtext("transactionAmounts/transactionAcquiredDisposedCode/value") or "").strip().upper()
        shares = _number(trade.find("transactionAmounts/transactionShares"))
        price = _number(trade.find("transactionAmounts/transactionPricePerShare"))
        if not shares or not price or shares <= 0 or price <= 0:
            unpriced += (code, side) in (("P", "A"), ("S", "D"))
            continue
        if code == "P" and side == "A":
            bought, shares_bought = bought + shares * price, shares_bought + shares
        elif code == "S" and side == "D":
            sold, shares_sold = sold + shares * price, shares_sold + shares
    planned = _true(root.findtext("aff10b5One"))
    return {
        "role": role, "bought": bought, "sold": sold, "planned_sold": sold if planned else 0.0,
        "shares_bought": shares_bought, "shares_sold": shares_sold, "unpriced": unpriced,
    }


def month_of(day: str) -> str:
    return day[:7]


def first_month(today: date) -> str:
    """The oldest of the twelve months shown, this month included."""
    index = today.year * 12 + today.month - 1 - (MONTHS - 1)
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def totals(filings: list[tuple[str, dict[str, Any]]]) -> dict[str, dict[str, list[int]]]:
    """{month: {role: [bought, sold, of which sold under a plan set in advance]}} in whole dollars, from (filed, trades)."""
    sums: dict[str, dict[str, list[float]]] = {}
    for filed, trade in filings:
        if trade["role"] is None or (trade["bought"] <= 0 and trade["sold"] <= 0):
            continue
        row = sums.setdefault(month_of(filed), {}).setdefault(trade["role"], [0.0, 0.0, 0.0])
        for at, key in enumerate(("bought", "sold", "planned_sold")):
            row[at] += trade[key]
    return {month: {role: [round(v) for v in row] for role, row in roles.items()} for month, roles in sorted(sums.items())}


def newest(filings: list[tuple[str, str, dict[str, Any]]]) -> list[list[Any]]:
    """The newest purchase and the newest sale for each role, from (filed, accession, trades). At most six, no person.
    Each is [role, "b" or "s", day filed, dollars, shares, accession, 1 when sold under a plan set in advance else 0]."""
    found: dict[tuple[str, str], list[Any]] = {}
    for filed, accession, trade in sorted(filings, key=lambda f: (f[0], f[1])):
        for side in ("bought", "sold"):
            if trade["role"] is None or trade[side] <= 0:
                continue
            planned = int(side == "sold" and trade["planned_sold"] > 0)
            found[(trade["role"], side)] = [trade["role"], side[0], filed, round(trade[side]), round(trade[f"shares_{side}"]), accession, planned]
    return sorted(found.values(), key=lambda row: row[2], reverse=True)


def merged(previous: dict[str, Any] | None, read: dict[str, dict[str, list[int]]], latest: list[list[Any]], read_from: str, today: date) -> dict[str, Any]:
    """The strip after reading every filing filed from month `read_from` on: those months are replaced whole, older ones
    are kept, and months that have left the twelve are dropped."""
    first = first_month(today)
    kept = {m: v for m, v in ((previous or {}).get("months") or {}).items() if first <= m < read_from}
    rows = {(row[0], row[1]): row for row in (previous or {}).get("latest") or [] if first <= month_of(row[2]) < read_from}
    rows.update({(row[0], row[1]): row for row in latest if month_of(row[2]) >= max(first, read_from)})
    return {
        "from": first, "to": today.isoformat()[:7], "months": {**kept, **{m: v for m, v in read.items() if m >= max(first, read_from)}},
        "latest": sorted(rows.values(), key=lambda row: row[2], reverse=True),
    }
