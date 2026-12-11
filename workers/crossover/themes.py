"""Which theme each tracked company belongs to, from content/theme-companies.jsonl (the app's own list)."""

from __future__ import annotations

import json
from pathlib import Path

PATH = Path(__file__).resolve().parents[2] / "content" / "theme-companies.jsonl"


def theme_by_symbol(path: Path = PATH) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for line in path.read_text().splitlines():
        if line.strip():
            row = json.loads(line)
            out.setdefault(row["symbol"], row["theme"])
    return out
