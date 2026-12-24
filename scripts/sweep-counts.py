"""Print the counts in the notification sweep's answer, and nothing else.

The workflows that call the sweep run in a public repository, so their logs are public. The app's
answer lists each failure in the provider's own words, which can carry a message id. This prints how
many of each kind there were: never the answer, a reason, an id or a name.

    python3 scripts/sweep-counts.py <file holding the JSON answer>

Standard library only. Always exits 0: the caller judges the HTTP status.
"""

from __future__ import annotations

import json
import re
import sys

KINDS = ("refused_retry", "refused_final", "unknown")
_TAG = re.compile(r"\[(refused_retry|refused_final|unknown)\]")


def counts(text: str) -> str:
    try:
        answer = json.loads(text)
    except ValueError:
        return "sweep: the answer was not JSON"
    if not isinstance(answer, dict):
        return "sweep: the answer was not a JSON object"

    def number(key: str) -> int:
        value = answer.get(key)
        return value if isinstance(value, int) and not isinstance(value, bool) else 0

    errors = answer.get("errors")
    errors = errors if isinstance(errors, list) else []
    kinds = {kind: 0 for kind in KINDS}
    untagged = 0
    for error in errors:
        match = _TAG.search(str(error))
        if match:
            kinds[match.group(1)] += 1
        else:
            untagged += 1
    parts = [
        f"ok={'yes' if answer.get('ok') is True else 'no'}",
        f"skipped={'yes' if 'skipped' in answer else 'no'}",
        f"users={number('usersSwept')}",
        f"released={number('released')}",
        f"retried={number('retried')}",
        f"errors={len(errors)}",
        *(f"{kind}={kinds[kind]}" for kind in KINDS),
        f"no_kind={untagged}",
    ]
    return "sweep: " + " ".join(parts)


def main(argv: list[str]) -> int:
    try:
        with open(argv[1], encoding="utf-8") as handle:
            text = handle.read()
    except (IndexError, OSError):
        print("sweep: no answer to read")
        return 0
    print(counts(text))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
