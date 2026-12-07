"""One fact about how markets work, for a reader's scheduled update.

The facts are a fixed list in the repo (content/trading-facts.jsonl), each read against the page it
cites before it was added. Nothing here is written by a model, and none of them says what to do. A
reader sees every fact once before any comes round again.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

FACTS_PATH = Path(__file__).resolve().parents[2] / "content" / "trading-facts.jsonl"


@dataclass(frozen=True)
class Fact:
    id: str
    body: str
    source: str
    url: str

    def lines(self) -> str:
        return f"Trading fact: {self.body}\nSource: {self.source} - {self.url}"


def load_facts(path: Path = FACTS_PATH) -> list[Fact]:
    return [Fact(**json.loads(line)) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def next_fact(facts: list[Fact], seen_newest_first: list[str]) -> Fact:
    """The first fact the reader has not had; once they have had them all, the one longest ago."""
    last_seen: dict[str, int] = {}
    for age, fact_id in enumerate(seen_newest_first):
        last_seen.setdefault(fact_id, age)
    return next((f for f in facts if f.id not in last_seen), None) or max(facts, key=lambda f: last_seen[f.id])
