"""The crossover engine (board row 526; design: drafts/crossover-signal.md, approved 2026-12-10).

Pure code, no network. Several INDEPENDENT source families being unusually active on one name (or one
theme) inside a window is a crossover. It describes attention and activity from public sources: no
direction, no forecast. Weights are fixed here, before any back-test, and only ORDER crossovers of the
same size; they never create one.

Inputs are readings: one per (subject, family), each with the sources it was read from (name, link,
time read). A family with no data for a name is simply absent ("not measured"), never zero.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from statistics import mean, pstdev
from typing import Iterable

# Constants, not settings: the founder's open questions (window length) change a number here, nothing else.
WINDOW_TRADING_DAYS = 10
MIN_FAMILIES = 2            # a crossover is k >= 2 independent families
THEME_MIN_NAMES = 3         # a theme crossover needs 3 names each active in at least one family
Z_UNUSUAL = 2.0             # a reading is unusual at 2 standard deviations over the name's own baseline
Z_CAP = 4.0                 # one family cannot dominate the ordering
MIN_BASELINE_POINTS = 8     # fewer baseline points and the family is "not measured", not unusual
GOVERNMENT_WEIGHT = 1.25    # per government item inside the window
GOVERNMENT_WEIGHT_CAP = 1.5
DOMESTIC_WEIGHT = 1.15      # a home-market event inside the window

FAMILIES = ("filings", "insider", "institutions", "awards", "tape", "market_events", "news")


@dataclass(frozen=True)
class Source:
    name: str
    url: str
    read_at: str


@dataclass(frozen=True)
class Reading:
    subject: str            # a symbol
    family: str             # one of FAMILIES
    z: float                # how unusual, in the name's own standard deviations
    text: str               # the reading in plain words, as shown
    sources: tuple[Source, ...]
    theme: str | None = None

    @property
    def unusual(self) -> bool:
        return self.family in FAMILIES and self.z >= Z_UNUSUAL and bool(self.sources)


@dataclass(frozen=True)
class Weight:
    kind: str               # 'government' | 'domestic'
    label: str
    factor: float


@dataclass
class Crossover:
    kind: str               # 'symbol' | 'theme'
    subject: str
    window_end: str
    k: int
    families: list[Reading]
    weights: list[Weight] = field(default_factory=list)
    names: list[str] = field(default_factory=list)   # theme crossovers: the member names
    intensity: float = 0.0

    @property
    def sources(self) -> list[Source]:
        seen: dict[str, Source] = {}
        for reading in self.families:
            for source in reading.sources:
                seen.setdefault(source.url, source)
        return list(seen.values())


def zscore(value: float, baseline: Iterable[float]) -> float | None:
    """How many of the name's own standard deviations `value` sits above its baseline; None when the
    baseline is too short or flat to say (not measured)."""
    points = [float(x) for x in baseline]
    if len(points) < MIN_BASELINE_POINTS:
        return None
    spread = pstdev(points)
    if spread == 0:
        return None
    return (float(value) - mean(points)) / spread


def combined_weight(weights: list[Weight]) -> float:
    government = min(GOVERNMENT_WEIGHT_CAP, _product(w.factor for w in weights if w.kind == "government"))
    domestic = _product(w.factor for w in weights if w.kind == "domestic")
    return government * domestic


def _product(factors: Iterable[float]) -> float:
    result = 1.0
    for factor in factors:
        result *= factor
    return result


def _intensity(readings: list[Reading], weights: list[Weight]) -> float:
    return round(sum(min(r.z, Z_CAP) for r in readings) * combined_weight(weights), 3)


def find_crossovers(
    readings: list[Reading],
    weights_by_subject: dict[str, list[Weight]],
    window_end: str,
) -> list[Crossover]:
    """Name crossovers (k >= 2) and theme crossovers (>= 3 active names), ordered by size then intensity."""
    by_name: dict[str, dict[str, Reading]] = {}
    for reading in readings:
        if not reading.unusual:
            continue
        slot = by_name.setdefault(reading.subject, {})
        # One reading per family per name: the strongest, so a family is never counted twice.
        if reading.family not in slot or reading.z > slot[reading.family].z:
            slot[reading.family] = reading

    found: list[Crossover] = []
    active: dict[str, dict[str, Reading]] = {}
    for subject, families in by_name.items():
        active[subject] = families
        if len(families) >= MIN_FAMILIES:
            chosen = sorted(families.values(), key=lambda r: (-r.z, r.family))
            weights = weights_by_subject.get(subject, [])
            found.append(Crossover("symbol", subject, window_end, len(chosen), chosen, weights, [], _intensity(chosen, weights)))

    themes: dict[str, dict[str, set[str]]] = {}
    theme_of = {r.subject: r.theme for r in readings if r.theme}
    for subject, families in active.items():
        theme = theme_of.get(subject)
        if theme:
            themes.setdefault(theme, {})[subject] = set(families)
    for theme, members in themes.items():
        if len(members) < THEME_MIN_NAMES:
            continue
        distinct = {family for fams in members.values() for family in fams}
        if len(distinct) < MIN_FAMILIES:
            continue
        # The theme's list is the strongest reading per family across its names.
        best: dict[str, Reading] = {}
        for subject in members:
            for family, reading in active[subject].items():
                if family not in best or reading.z > best[family].z:
                    best[family] = reading
        chosen = sorted(best.values(), key=lambda r: (-r.z, r.family))
        weights = [w for subject in members for w in weights_by_subject.get(subject, [])]
        found.append(Crossover("theme", theme, window_end, len(chosen), chosen, weights, sorted(members), _intensity(chosen, weights)))

    return sorted(found, key=lambda c: (-c.k, -c.intensity, c.kind, c.subject))


def describe(crossover: Crossover) -> str:
    """The wording, from the design note: sources and counts, never direction or a forecast."""
    count = crossover.k
    noun = "source is" if count == 1 else "sources are"
    listed = "; ".join(f"{r.family.replace('_', ' ')}: {r.text}" for r in crossover.families)
    where = f"{crossover.subject}" if crossover.kind == "symbol" else f"the {crossover.subject} theme ({len(crossover.names)} names)"
    return f"{count} independent {noun} unusually active on {where} in the last {WINDOW_TRADING_DAYS} trading days. {listed}."
