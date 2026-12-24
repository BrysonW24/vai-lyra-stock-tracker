"""Makes a move read properly in a sentence a model wrote: "led that group with up 6.6%" becomes
"led that group, up 6.6%". The facts say a move as "up 3.2%", "down 0.8%" or "flat", and a model can
paste that after its own verb.

Only the joining words change, never the figure or its direction. It runs before the guard
(ai_read_guard.py), so the guard judges the words a reader gets."""

from __future__ import annotations

import re

# The words before the move, whether an "on average" after it is taken in too (so it is not said
# twice), and what the two become. {n} is the figure, {b} the words before it, {w} "flat" or
# "unchanged". Tried in order; a direction with no entry is left alone.
_WORDING: tuple[tuple[str, bool, dict[str, str]], ...] = (
    # averaging up 3.2%
    (r"[Aa]veraging", True, {"up": "up {n} on average", "down": "down {n} on average", "flat": "{w} on average"}),
    # averaged up 3.2%
    (r"averaged", True, {"up": "rose {n} on average", "down": "fell {n} on average", "flat": "finished {w} on average"}),
    # posting up 3.2%
    (r"(?:[Pp]osting|[Rr]ecording|[Rr]egistering|[Nn]otching|[Ll]ogging|[Dd]elivering|[Rr]eturning|[Ss]howing)", False, {"up": "up {n}", "down": "down {n}", "flat": "{w}"}),
    # posted up 3.2%
    (r"(?:posted|recorded|registered|notched|logged|delivered|returned|showed)", False, {"up": "rose {n}", "down": "fell {n}", "flat": "finished {w}"}),
    # With up 6.6%, at the start
    (r"With", False, {"up": "up {n}", "down": "down {n}", "flat": "{w}"}),
    # led that group - with up 6.6%
    (r",?\s+-\s+with", False, {"up": " - up {n}", "down": " - down {n}", "flat": " - {w}"}),
    # led that group with up 6.6%
    (r",?\s+with", False, {"up": ", up {n}", "down": ", down {n}", "flat": ", {w}"}),
    # lagged at up 2.1%
    (r"lagged at", False, {"up": "lagged, up {n}", "down": "lagged, down {n}", "flat": "lagged, {w}"}),
    # led at up 2.1%
    (r"led at", False, {"up": "led, up {n}", "down": "led, down {n}", "flat": "led, {w}"}),
    # rose by up 3.2%
    (r"(?:rose|gained|climbed|jumped|advanced|rallied|added|firmed|improved|gain|rise|jump) (?:by|of)", False, {"up": "{b} {n}"}),
    # fell by down 3.2%
    (r"(?:fell|lost|dropped|slid|sank|slipped|declined|eased|shed|loss|fall|drop|slide|decline) (?:by|of)", False, {"down": "{b} {n}"}),
    # gained up 3.2%
    (r"(?:gained|added)", False, {"up": "{b} {n}"}),
    # lost down 3.2%
    (r"(?:lost|shed)", False, {"down": "{b} {n}"}),
    # a median move of down 7.7%
    (r"(?:of|at|to|from|by)", False, {"up": "{b} +{n}", "down": "{b} -{n}"}),
    # a median move of flat
    (r"(?<=[Mm]edian move) of|(?<=[Aa]verage move) of", False, {"flat": " that was {w}"}),
    # left the median move at flat
    (r"(?<=[Mm]edian move) at|(?<=[Aa]verage move) at", False, {"flat": " {w}"}),
)

# "up 60% of names" is a share of something, not a move.
_MOVE = r"(up|down)\s+([0-9]+(?:\.[0-9]+)?%)(?!\s+of\b)"
# "flat" is a move only where the thought ends there: "flat volume" is about something else.
_FLAT = r"(flat|unchanged)(?=[.,;:!?)]|$|\s+on average)"


def _compiled(before: str, average: bool, says: dict[str, str]) -> tuple[re.Pattern[str], re.Pattern[str], dict[str, str]]:
    start = ("" if before.startswith((",", "(?<=")) else r"\b") + f"({before})" + r"\s+"
    tail = r"(?:\s+on average)?" if average else ""
    return re.compile(start + _MOVE + tail), re.compile(start + _FLAT + tail), says


_RULES = [_compiled(*rule) for rule in _WORDING]


def _written(template: str, before: str, word: str, figure: str) -> str:
    text = template.replace("{b}", before).replace("{w}", word).replace("{n}", figure)
    return text[0].upper() + text[1:] if before[0].isupper() else text


def move_wording(text: str) -> str:
    """`text` with every move joined to its sentence properly."""
    for move, flat, says in _RULES:
        text = move.sub(lambda m: _written(says[m[2]], m[1], m[2], m[3]) if m[2] in says else m[0], text)
        if "flat" in says:
            text = flat.sub(lambda m: _written(says["flat"], m[1], m[2], ""), text)
    return text
