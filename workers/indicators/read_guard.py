"""The checks that hold the daily indicator read to the day's compiled summary. Pure functions, no model.

The summary is turned into numbered facts, written by code: each one has its own names (charts, funds,
classes), its numbers and the directions it states. The model writes a few sentences, and each one says
which facts it uses. A sentence is kept only when:
  * it cites at least one fact, and every fact it cites exists,
  * every chart, fund or class it names is named by a fact it cites (and it names at least one, when its
    facts name any),
  * every number in it is a number of a fact it cites, in the same role: an "X of Y" count must be one of
    the facts' counts, a percentage one of their percentages, any other figure one of their plain figures;
    and it is written as digits (a number written as a word is refused, so a count cannot slip past),
  * every direction in it (rose, fell, above, below, high, low ...) is a direction of a fact it cites,
  * it reports what happened: no forecast ("will", "expect", "next week"), no advice or target, no label
    for the market ("bullish", "risk-off", "healthy").
At most MAX_SENTENCES are kept. The last line of a read is always written by code (closing_line), and so
is a day with no read (no_read_line).
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

MAX_SENTENCES = 5
MIN_SENTENCES = 2
MAX_SENTENCE_CHARS = 260
READ_NEEDS = 90  # current charts, at the least

CLASS_LABELS = {
    "shares": "Shares",
    "commodities": "Commodities",
    "currencies": "Currencies",
    "bonds_rates": "Bonds and rates",
    "volatility_internals": "Volatility and internals",
    "australia": "Australia",
}
FUND_LABELS = {"us": "US funds", "asx": "ASX funds"}
EVENT_WORDS = {
    "daily_trend_up": "its daily trend turned up", "daily_trend_down": "its daily trend turned down",
    "weekly_trend_up": "its weekly trend turned up", "weekly_trend_down": "its weekly trend turned down",
    "monthly_trend_up": "its monthly trend turned up", "monthly_trend_down": "its monthly trend turned down",
    "crossed_above_50d": "it crossed above its 50 day average", "crossed_below_50d": "it crossed below its 50 day average",
    "crossed_above_200d": "it crossed above its 200 day average", "crossed_below_200d": "it crossed below its 200 day average",
    "new_52w_high": "it made a new 52-week high", "new_52w_low": "it made a new 52-week low",
    "momentum_turning_up": "its momentum turned up", "momentum_turning_down": "its momentum turned down",
}
VERDICT_WORDS = {"better_than_usual": "better than usual", "worse_than_usual": "worse than usual"}

_UP = frozenset("up rose rise rises rising risen higher high highs highest gained gain gains gaining climbed climb "
                "climbs climbing advanced advances strengthened strengthening stronger firmer firmed above rebounded "
                "rebound recovered jumped jump jumps".split())
_DOWN = frozenset("down fell fall falls falling fallen lower low lows lowest lost loss losses losing dropped drop drops "
                  "dropping declined decline declines declining weakened weakening weaker softer softened below slid "
                  "slide slipped slip sank tumbled".split())
_NUMBER_WORDS = frozenset("two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
                          "seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred "
                          "dozen dozens half quarter".split())
_FORBIDDEN = re.compile(
    r"\b(will|won't|wont|would|shall|going to|expect\w*|forecast\w*|predict\w*|project(ed|ion|ions)?|"
    r"target\w*|should|ought|likely|unlikely|probabl\w*|poised|set to|on track|next (week|month|session|year)|"
    r"tomorrow|ahead|outlook|buy\w*|sell\w*|hold\w*|recommend\w*|advi[cs]\w*|opportunit\w*|bullish|bearish|"
    r"risk[- ]on|risk[- ]off|health\w*|score\w*|signal\w*|overbought|oversold|bottom(ed|ing)?|top(ped|ping)?|"
    r"undervalued|overvalued|cheap|expensive)\b",
    re.IGNORECASE,
)
# Short forms that are everyday words, so they are never read as a chart's name ("a move of 6%").
_NOT_A_NAME = frozenset({"move"})
_SPACE = re.compile(r"\s+")
_DIGITS = re.compile(r"\d[\d,]*(?:\.\d+)?")
_FIGURE = r"\d[\d,]*(?:\.\d+)?"
_PAIR = re.compile(rf"({_FIGURE})\s+of\s+(?:the\s+)?({_FIGURE})")
_PERCENT = re.compile(rf"({_FIGURE})\s*(?:%|per\s?cent\b)")
_WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
_FOLD = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "})


def fold(text: str) -> str:
    return _SPACE.sub(" ", html.unescape(text).translate(_FOLD)).strip().lower()


def _number(token: str) -> str:
    """One way to write a figure: commas dropped, a trailing .0 dropped ('1,250.0' and '1250' match)."""
    plain = token.replace(",", "")
    return plain[:-2] if plain.endswith(".0") else plain


@dataclass(frozen=True)
class Figures:
    """The numbers in a text by role: "X of Y" counts, percentages, and every other figure."""

    pairs: frozenset[tuple[str, str]] = frozenset()
    percents: frozenset[str] = frozenset()
    plain: frozenset[str] = frozenset()


def figures(text: str) -> Figures:
    """The figures of a folded text with its names already blanked out."""
    pairs = {(_number(a), _number(b)) for a, b in _PAIR.findall(text)}
    percents = {_number(n) for n in _PERCENT.findall(text)}
    plain = {_number(n) for n in _DIGITS.findall(_PERCENT.sub(" ", _PAIR.sub(" ", text)))}
    return Figures(frozenset(pairs), frozenset(percents), frozenset(plain))


@dataclass(frozen=True)
class Fact:
    id: str
    text: str
    names: frozenset[str] = frozenset()
    dirs: frozenset[str] = frozenset()
    figures: Figures = field(default_factory=Figures)

    @property
    def numbers(self) -> frozenset[str]:
        """Every figure of the fact, whatever its role."""
        return self.figures.plain | self.figures.percents | frozenset(n for pair in self.figures.pairs for n in pair)


@dataclass(frozen=True)
class Sentence:
    text: str
    facts: tuple[str, ...]


class NameBook:
    """Every name a read may use, and the shorter ways of writing it: 'Bitcoin (USD)' is also 'Bitcoin',
    'Long Treasuries ETF' is also 'Long Treasuries'. Matched longest first, so 'S&P 500 equal weight ETF'
    is never read as 'S&P 500'."""

    def __init__(self, registry: dict[str, Any]):
        full = [c["name"] for c in registry["charts"]] + [e["name"] for e in registry.get("etfs", [])]
        full += list(CLASS_LABELS.values()) + list(FUND_LABELS.values())
        self.canonical: dict[str, set[str]] = {}
        for name in full:
            for alias in self._aliases(name):
                self.canonical.setdefault(fold(alias), set()).add(name)
        self._patterns = [(alias, re.compile(r"(?<![\w&])" + re.escape(alias) + r"(?![\w])"))
                          for alias in sorted(self.canonical, key=len, reverse=True)]

    @staticmethod
    def _aliases(name: str) -> set[str]:
        out = {name}
        bare = re.sub(r"\s*\([^)]*\)", "", name).strip()
        out.add(bare)
        out.add(re.sub(r"\s+\d+(?:\.\d+)?%$", "", bare))  # "Iron ore 62%" is also "Iron ore"
        for one in list(out):
            if one.endswith(" ETF"):
                out.add(one[: -len(" ETF")])
        return {alias for alias in out if alias and fold(alias) not in _NOT_A_NAME}

    def find(self, text: str) -> tuple[list[set[str]], str]:
        """The names in a folded text (each as the set of full names it may be), and the text with them
        blanked out, so the numbers inside names ('S&P 500', '10 year') are not read as figures."""
        found: list[set[str]] = []
        for alias, pattern in self._patterns:
            if pattern.search(text):
                found.append(self.canonical[alias])
                text = pattern.sub(" ", text)
        return found, text


def _fact(book: NameBook, fid: str, text: str, names: set[str], dirs: set[str]) -> Fact:
    _, rest = book.find(fold(text))
    return Fact(fid, text, frozenset(names), frozenset(dirs), figures(rest))


def _pct(value: float) -> str:
    return f"{value:+.1f}%"


def _day(iso: str) -> str:
    return date.fromisoformat(iso).strftime("%a %-d %b")


def facts_from_summary(summary: dict[str, Any], registry: dict[str, Any], book: NameBook) -> list[Fact]:
    """The day's summary as numbered facts, in plain words, with what each one may be cited for."""
    drafts: list[tuple[str, set[str], set[str]]] = []
    add = lambda text, names=(), dirs=(): drafts.append((text, set(names), set(dirs)))  # noqa: E731

    add(f"{summary['current']} of {summary['charts']} charts were current at the {_day(summary['as_of'])} close; "
        f"{summary['changes_today']} changes across {summary['charts_changed_today']} charts")

    def counts(label: str, block: dict[str, Any], *, moves: bool) -> None:
        current, trend = block["current"], block["weekly_trend"]
        add(f"{label}: {trend['down']} of {current} current charts in a falling weekly trend", [label], ["down"])
        add(f"{label}: {trend['up']} of {current} current charts in a rising weekly trend", [label], ["up"])
        add(f"{label}: {block['above_200d']} of {current} above their 200 day average", [label], ["up"])
        add(f"{label}: {block['below_200d']} of {current} below their 200 day average", [label], ["down"])
        lists(label, block, moves=moves)

    def lists(label: str, block: dict[str, Any], *, moves: bool) -> None:
        for key, words, way in (("new_52w_high", "a new 52-week high", "up"), ("new_52w_low", "a new 52-week low", "down"),
                                ("weekly_trend_turned_up_this_week", "a weekly trend that turned up this week", "up"),
                                ("weekly_trend_turned_down_this_week", "a weekly trend that turned down this week", "down")):
            if block[key]:
                add(f"{label}, {words}: {', '.join(block[key])}", [label, *block[key]], [way])
        if moves:
            for name, moved in block["biggest_20_session_moves"]:
                add(f"{name}: {_pct(moved)} over 20 sessions", [label, name], ["up" if moved > 0 else "down"])
        for pair in block["diverging"]:
            first, _, second = pair.partition(" against ")
            add(f"{first} moved against its usual link with {second}", [label, first, second])

    for cls, block in summary["classes"].items():
        label = CLASS_LABELS.get(cls, cls)
        if "by_chart" in block:
            for name, chart in block["by_chart"].items():
                ways = {"up": "rising", "down": "falling", "flat": "flat"}
                words = f"{name}: weekly trend {ways.get(chart['weekly_trend'], 'unknown')}, {chart['vs_200d']} its 200 day average"
                dirs = {chart["weekly_trend"]} & {"up", "down"}
                dirs |= {"up"} if chart["vs_200d"] == "above" else {"down"} if chart["vs_200d"] == "below" else set()
                add(words, [label, name], dirs)
            lists(label, block, moves=True)
        else:
            counts(label, block, moves=True)
    for group, block in summary.get("funds", {}).items():
        counts(FUND_LABELS.get(group, group), block, moves=False)
    for name, level in summary.get("breadth", {}).items():
        add(f"{name}: {level:g}", [name])
    for quote in summary.get("quotable_today", []):
        record = (f"{quote['chart']}: {EVENT_WORDS.get(quote['event'], quote['event'])}. After the same change before, it moved "
                  f"the same way over the next 20 sessions {quote['right']} of {quote['n']} times ({quote['rate']}%), against "
                  f"{quote['usual']}% for any 20 sessions: {VERDICT_WORDS[quote['verdict']]}")
        way = "up" if quote["event"].endswith(("_up", "above_50d", "above_200d", "_high")) else "down"
        partners = [*quote.get("confirmed_by", []), *quote.get("not_confirmed_by", [])]
        if quote.get("confirmed_by"):
            record += f". Confirmed by {', '.join(quote['confirmed_by'])}"
        if quote.get("not_confirmed_by"):
            record += f". Not confirmed by {', '.join(quote['not_confirmed_by'])}"
        # A partner's own trend can point either way (a falling yield confirms long Treasuries rising).
        add(record, [quote["chart"], *partners], ["up", "down"] if partners else [way])
    if summary.get("held_as_roll"):
        add(f"Held as a possible futures contract roll, no change reported: {', '.join(summary['held_as_roll'])}",
            summary["held_as_roll"])
    return [_fact(book, f"F{i}", text, names, dirs) for i, (text, names, dirs) in enumerate(drafts, start=1)]


def reason_to_drop(sentence: Sentence, by_id: dict[str, Fact], book: NameBook) -> str | None:
    """Why a sentence may not be shown, as a public-safe label, or None when it may."""
    text = sentence.text.strip()
    if not text:
        return "empty"
    if len(text) > MAX_SENTENCE_CHARS:
        return "too_long"
    if not sentence.facts or any(fid not in by_id for fid in sentence.facts):
        return "unknown_fact"
    cited = [by_id[fid] for fid in sentence.facts]
    allowed_names = set().union(*(fact.names for fact in cited))
    allowed_pairs = set().union(*(fact.figures.pairs for fact in cited))
    allowed_percents = set().union(*(fact.figures.percents for fact in cited))
    allowed_plain = set().union(*(fact.figures.plain for fact in cited))
    allowed_dirs = set().union(*(fact.dirs for fact in cited))
    found, rest = book.find(fold(text))  # names first: "RBA cash rate target" is a chart, not a target
    if _FORBIDDEN.search(rest):
        return "forecast_or_advice"
    if any(not (names & allowed_names) for names in found):
        return "name_not_in_facts"
    if allowed_names and not found:
        return "names_nothing"
    words = set(_WORD.findall(rest))
    if words & _NUMBER_WORDS:
        return "number_as_a_word"
    said = figures(rest)
    if not (said.pairs <= allowed_pairs and said.percents <= allowed_percents and said.plain <= allowed_plain):
        return "number_not_in_facts"
    if (words & _UP and "up" not in allowed_dirs) or (words & _DOWN and "down" not in allowed_dirs):
        return "direction_not_in_facts"
    return None


def keep(sentences: list[Sentence], facts: list[Fact], book: NameBook) -> tuple[list[Sentence], dict[str, int]]:
    """The sentences that pass, in order, at most MAX_SENTENCES; and a count of each reason one was dropped."""
    by_id = {fact.id: fact for fact in facts}
    kept: list[Sentence] = []
    dropped: dict[str, int] = {}
    seen: set[str] = set()
    for sentence in sentences:
        why = reason_to_drop(sentence, by_id, book)
        if why is None and fold(sentence.text) in seen:
            why = "duplicate"
        if why is not None:
            dropped[why] = dropped.get(why, 0) + 1
            continue
        seen.add(fold(sentence.text))
        kept.append(Sentence(sentence.text.strip(), sentence.facts))
        if len(kept) == MAX_SENTENCES:
            break
    return kept, dropped


def parse_sentences(payload: object) -> list[Sentence]:
    """The writer's answer, {"sentences": [{"text": ..., "facts": ["F1", ...]}]}; anything else is none."""
    if not isinstance(payload, dict) or not isinstance(payload.get("sentences"), list):
        return []
    out: list[Sentence] = []
    for item in payload["sentences"]:
        if isinstance(item, dict) and isinstance(item.get("text"), str) and isinstance(item.get("facts"), list):
            out.append(Sentence(item["text"], tuple(str(fid) for fid in item["facts"])))
    return out


def needed_for_a_read(charts: int) -> int:
    """How many charts must be current before a day is read: nine in ten, and never under READ_NEEDS."""
    return max(READ_NEEDS, -(-9 * charts // 10))


def sources_down_line(summary: dict[str, Any]) -> str:
    """Which publishers could not be read at all, and the charts that costs; empty on a day they all were."""
    down = summary.get("sources_down") or []
    named = ", ".join(f"{item['source']} ({item['charts']} chart{'' if item['charts'] == 1 else 's'})" for item in down)
    return f"Could not be read: {named}. " if named else ""


def closing_line(summary: dict[str, Any]) -> str:
    """The read's last line, always written by code."""
    return (f"From {summary['current']} of {summary['charts']} charts at the {_day(summary['as_of'])} close. {sources_down_line(summary)}"
            "A record is quoted only when 30 or more past cases beat the usual rate by two standard errors, "
            "which about 1 in 20 does by chance. What the charts did, not advice.")


def no_read_line(summary: dict[str, Any], why: str) -> str:
    """A day with no read, said plainly by code."""
    if why == "too_few_current":
        return (f"No read today: {summary['current']} of {summary['charts']} charts were current at the "
                f"{_day(summary['as_of'])} close, and a read needs {summary.get('needed') or needed_for_a_read(summary['charts'])}. "
                f"{sources_down_line(summary)}").strip()
    return f"No read today: the written read for the {_day(summary['as_of'])} close did not pass Lyra's checks."


def compose(kept: list[Sentence], summary: dict[str, Any]) -> str:
    return " ".join(sentence.text if sentence.text.endswith(".") else sentence.text + "." for sentence in kept) \
        + "\n" + closing_line(summary)
