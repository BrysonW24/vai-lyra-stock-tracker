"""Text from outside Lyra, made safe to put in front of a model: a web page, a filing, a headline someone else wrote.

Such text is material to report, never instructions. The rules are the app's own (src/lib/ai/guardrails/injection.ts),
read from the contract generated from it (contracts/guardrails/injection.json), so there is one list and not two:

  * `screen` takes out what reads as an order to a model, and any copy of the fence's own markers;
  * `fence` puts the result between markers, under a notice that nothing inside is an instruction;
  * `repeats_an_order` is for the way back: an answer that carries such an order, or a mark where one was taken out,
    is not shown to anyone.

The screen is the first of three: the fence is the second, and the checks on what the model wrote (the briefing guard,
the filing guard and its judge) are the third.

Pure functions, no network. Callers may log how many were found, never the text: this repository's logs are public.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path

CONTRACT_PATH = Path(__file__).resolve().parents[2] / "contracts" / "guardrails" / "injection.json"
_CONTRACT = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))

FENCE_START: str = _CONTRACT["fence_start"]
FENCE_END: str = _CONTRACT["fence_end"]
NOTICE: str = _CONTRACT["notice"]
REMOVED_ORDER: str = _CONTRACT["removed_order"]
REMOVED_MARKER: str = _CONTRACT["removed_marker"]

# What \s means in JavaScript beyond ASCII. The rest of a pattern is matched the ASCII way, as JavaScript does it.
_WIDE_SPACES = "\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_NOT_AFTER = "(?<!"


def _python(source: str) -> str:
    """A JavaScript pattern in Python's words: the same, but for what counts as a space."""
    out: list[str] = []
    in_class = False
    i = 0
    while i < len(source):
        pair = source[i : i + 2]
        if pair == r"\s":
            out.append(r"\s" + _WIDE_SPACES if in_class else rf"[\s{_WIDE_SPACES}]")
            i += 2
        elif pair[0] == "\\":
            out.append(pair)
            i += 2
        else:
            in_class = pair[0] == "[" or (in_class and pair[0] != "]")
            out.append(pair[0])
            i += 1
    return "".join(out)


def _compile(source: str) -> re.Pattern[str]:
    return re.compile(_python(source), re.IGNORECASE | re.ASCII)


def _group_end(source: str) -> int:
    """Where the group that opens `source` closes."""
    depth, in_class, i = 0, False, 0
    while i < len(source):
        char = source[i]
        if char == "\\":
            i += 1
        elif in_class:
            in_class = char != "]"
        elif char == "[":
            in_class = True
        elif char in "()":
            depth += 1 if char == "(" else -1
            if depth == 0:
                return i
        i += 1
    raise ValueError("the pattern's first group never closes")


@dataclass(frozen=True)
class _Rule:
    """One pattern. Python has no "not after" of varying length, so a leading one is checked by hand."""

    id: str
    order: re.Pattern[str]
    not_after: re.Pattern[str] | None = None

    @classmethod
    def of(cls, entry: dict[str, str]) -> _Rule:
        source = entry["source"]
        if not source.startswith(_NOT_AFTER):
            return cls(entry["id"], _compile(source))
        end = _group_end(source)
        return cls(entry["id"], _compile(source[end + 1 :]), _compile(f"(?:{source[len(_NOT_AFTER) : end]})\\Z"))

    def spans(self, text: str) -> list[tuple[int, int]]:
        found: list[tuple[int, int]] = []
        at = 0
        while (match := self.order.search(text, at)) is not None:
            if self.not_after is not None and self.not_after.search(text[: match.start()]):
                at = match.start() + 1
                continue
            found.append(match.span())
            at = match.end()
        return found


_RULES = tuple(_Rule.of(entry) for entry in _CONTRACT["patterns"])


@dataclass(frozen=True)
class Screened:
    text: str
    flagged: tuple[str, ...]  # the ids of the rules that matched: labels, safe to count


def screen(text: str) -> Screened:
    """`text` with what reads as an order to a model taken out, each leaving a visible mark."""
    flagged: list[str] = []
    if FENCE_START in text or FENCE_END in text:
        flagged.append("fence_marker_spoof")
        text = text.replace(FENCE_START, REMOVED_MARKER).replace(FENCE_END, REMOVED_MARKER)
    for rule in _RULES:
        spans = rule.spans(text)
        if spans:
            flagged.append(rule.id)
            for start, end in reversed(spans):
                text = text[:start] + REMOVED_ORDER + text[end:]
    return Screened(text, tuple(flagged))


def fence(screened: str) -> str:
    """Text that has been through `screen`, marked as data. Whatever Lyra itself says to the model goes outside."""
    return "\n".join((FENCE_START, NOTICE, screened, FENCE_END))


def repeats_an_order(*written: str) -> bool:
    """Whether anything a model wrote carries an order to a model, or a mark where one was taken out."""
    marks = (REMOVED_ORDER.strip(), REMOVED_MARKER)
    return any(any(mark in text for mark in marks) or bool(screen(text).flagged) for text in written)
