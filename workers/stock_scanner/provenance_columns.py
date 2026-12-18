"""Write rows that carry source_name/source_url/read_at (migration 095) safely before it is applied.

If the three columns do not exist yet, the write is retried without them (and says so once), so a
deploy that lands before the migration costs only the provenance, never the night's rows.
"""
from __future__ import annotations

import logging
from typing import Any

LOGGER = logging.getLogger(__name__)
PROVENANCE_COLUMNS = ("source_name", "source_url", "read_at", "source_event_ids")
_warned = False


def _missing_provenance_column(exc: Exception) -> bool:
    code = str(getattr(exc, "code", "") or "")
    text = str(exc)
    if code in ("PGRST204", "42703") or "does not exist" in text or "schema cache" in text:
        return any(name in text for name in PROVENANCE_COLUMNS)
    return False


def _strip(rows: Any) -> Any:
    if isinstance(rows, list):
        return [{k: v for k, v in row.items() if k not in PROVENANCE_COLUMNS} for row in rows]
    return {k: v for k, v in rows.items() if k not in PROVENANCE_COLUMNS}


def upsert_with_provenance(client: Any, table: str, rows: Any, on_conflict: str) -> None:
    global _warned
    try:
        client.table(table).upsert(rows, on_conflict=on_conflict).execute()
    except Exception as exc:  # noqa: BLE001 - only the missing-column case is handled; the rest re-raises
        if not _missing_provenance_column(exc):
            raise
        if not _warned:
            LOGGER.warning("Provenance columns are not on %s yet (its migration is not applied): writing without them.", table)
            _warned = True
        client.table(table).upsert(_strip(rows), on_conflict=on_conflict).execute()
