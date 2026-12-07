"""What an exception may say out loud.

This repository is public, so its Actions logs are, and `stock_scanner_runs` is readable with the
anon key that ships to every browser. A database error can quote the row it refused - the account
id, the symbol, the whole failing row - so nothing goes to either place unfiltered.
"""
from __future__ import annotations

import re

_UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
# Postgres quotes offending values as "Key (a, b)=(x, y)" and "Failing row contains (...)".
_KEY_VALUES = re.compile(r"\([^()]*\)=\([^()]*\)")
_FAILING_ROW = re.compile(r"Failing row contains.*", re.DOTALL)
_BOT_TOKEN = re.compile(r"bot\d+:[A-Za-z0-9_-]+")


def describe_error(exc: BaseException, limit: int = 200) -> str:
    """`TypeName: message`, with ids, row values and tokens removed. For a database error only the
    headline message is used - its `details` field is where the row values live."""
    text = str(getattr(exc, "message", None) or exc)
    for pattern, replacement in ((_FAILING_ROW, "Failing row withheld"), (_KEY_VALUES, "(withheld)"), (_UUID, "<id>"), (_BOT_TOKEN, "bot***")):
        text = pattern.sub(replacement, text)
    return f"{type(exc).__name__}: {text[:limit]}"
