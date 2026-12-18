"""The checks that keep a filing summary to what the filing says. Pure functions, no model.

A summary line is kept only when:
  * its quote is a real passage of the filing (after folding case, whitespace and curly quotes),
  * its quote is long enough to mean something and short enough to be a passage, not the filing,
  * every number in the line also appears in its quote (so a figure cannot be made up or moved),
  * it reads as a report of what the filing says, not advice, a forecast or an opinion.
Duplicates are dropped and at most MAX_LINES are kept. The model judge (filing_summary.py) then reads
what survives; neither step ever sees or logs anything but labels and counts in public.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass

MAX_LINES = 6
MIN_LINES = 2
MAX_LINE_CHARS = 160
MIN_QUOTE_CHARS = 20
MAX_QUOTE_CHARS = 300

_SPACE = re.compile(r"\s+")
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
# Words that make a line advice, a forecast or an opinion rather than a report of the filing.
_ADVICE = re.compile(
    r"\b(buy|sell|hold|should|recommend\w*|invest(or)?s? (should|must)|bullish|bearish|undervalued|overvalued|"
    r"upside|downside|price target|we (think|believe|expect)|likely to|will (rise|fall|grow|drop)|opportunity)\b",
    re.IGNORECASE,
)
_FOLD = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "})


@dataclass(frozen=True)
class Line:
    text: str
    quote: str

    def as_row(self) -> dict[str, str]:
        return {"text": self.text, "quote": self.quote}


def fold(text: str) -> str:
    """The comparable form of a passage: entities decoded, curly quotes and dashes made plain, case and
    whitespace folded."""
    return _SPACE.sub(" ", html.unescape(text).translate(_FOLD)).strip().lower()


def numbers(text: str) -> set[str]:
    """The numbers in a text, commas removed: '1,250.5' and '1250.5' are the same figure."""
    return {match.replace(",", "") for match in _NUMBER.findall(text)}


def reason_to_drop(line: Line, folded_filing: str) -> str | None:
    """Why this line may not be shown, as a public-safe label, or None when it may."""
    text, quote = line.text.strip(), line.quote.strip()
    if not text or not quote:
        return "empty"
    if len(text) > MAX_LINE_CHARS:
        return "line_too_long"
    if not MIN_QUOTE_CHARS <= len(quote) <= MAX_QUOTE_CHARS:
        return "quote_length"
    if fold(quote) not in folded_filing:
        return "quote_not_in_filing"
    if not numbers(text) <= numbers(quote):
        return "number_not_in_quote"
    if _ADVICE.search(text):
        return "advice"
    return None


def keep(lines: list[Line], filing_text: str) -> tuple[list[Line], dict[str, int]]:
    """The lines that pass, in order, at most MAX_LINES; and a count of each reason a line was dropped."""
    folded = fold(filing_text)
    kept: list[Line] = []
    dropped: dict[str, int] = {}
    seen: set[str] = set()
    for line in lines:
        why = reason_to_drop(line, folded)
        if why is None and fold(line.quote) in seen:
            why = "duplicate"
        if why is not None:
            dropped[why] = dropped.get(why, 0) + 1
            continue
        seen.add(fold(line.quote))
        kept.append(Line(line.text.strip(), line.quote.strip()))
        if len(kept) == MAX_LINES:
            break
    return kept, dropped


def parse_lines(payload: object) -> list[Line]:
    """The writer's answer, {"lines": [{"text": ..., "quote": ...}]}, as Lines; anything else is no lines."""
    if not isinstance(payload, dict) or not isinstance(payload.get("lines"), list):
        return []
    out: list[Line] = []
    for item in payload["lines"]:
        if isinstance(item, dict) and isinstance(item.get("text"), str) and isinstance(item.get("quote"), str):
            out.append(Line(item["text"], item["quote"]))
    return out
