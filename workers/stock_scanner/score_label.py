"""What a message says beside a score or a strong setup while the score has not passed its market test.

The words are the app's own, from one contract (contracts/notifications/score-label.json, also read by
src/lib/score-words.ts): a reading list, not yet shown to beat the average stock.
A worker cannot read the test's result, so the line is said until the contract is changed.
"""

from __future__ import annotations

import json
from pathlib import Path

CONTRACT: dict[str, str] = json.loads(
    (Path(__file__).resolve().parents[2] / "contracts" / "notifications" / "score-label.json").read_text()
)

#: One sentence, with its full stop.
SCORE_UNTESTED: str = CONTRACT["untested"]

#: Said once in every Telegram message that prints a score from the hourly scan. Two sentences: the app's own score is
#: worked out from daily prices, so the page a message opens can show another figure.
SCORE_FROM_HOURLY: str = CONTRACT["hourly"]
