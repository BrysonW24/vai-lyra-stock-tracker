"""
Persistence for the Emerging Winner Engine - writes runs + predictions to the immutable shadow-live
ledger (migration 056). Demo-safe: with no Supabase env it is disabled and every method is a no-op, so
`python -m workers.emerging_winner.main` runs keyless and simply prints (matching the whole product's
demo-first ethos).

Writes use the service-role key (bypasses RLS). Never expose the service-role key to the frontend.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timezone

from .engine import EmergingWinnerResult

logger = logging.getLogger("emerging_winner.repo")

MARKING_JOB = "emerging_winner_outcomes"


class EmergingWinnerRepo:
    def __init__(self) -> None:
        self.client = None
        url = os.getenv("SUPABASE_URL", "")
        key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
        if url and key:
            try:
                from supabase import create_client
                self.client = create_client(url, key)
            except Exception as exc:  # pragma: no cover - env/dependency issue degrades to demo
                logger.warning("Supabase client unavailable, running in demo mode: %s", exc)
                self.client = None

    @property
    def enabled(self) -> bool:
        return self.client is not None

    def ledger_missing(self) -> bool:
        """True only when the database says the ledger table does not exist (migrations 056/057 not
        applied). Any other failure raises: an outage must not look like "not set up yet"."""
        if not self.client:
            return False
        try:
            self.client.table("emerging_winner_predictions").select("id").limit(1).execute()
        except Exception as exc:  # noqa: BLE001 - only the one known code is swallowed
            if getattr(exc, "code", None) == "PGRST205":
                return True
            raise
        return False

    def create_run(self, engine_version: str) -> str | None:
        if not self.client:
            return None
        res = (
            self.client.table("emerging_winner_runs")
            .insert({"engine_version": engine_version})
            .select("id")
            .execute()
        )
        return str(res.data[0]["id"]) if res.data else None

    def save_predictions(self, run_id: str, results: list[EmergingWinnerResult]) -> int:
        """Append predictions to the immutable ledger. Returns the count written (0 in demo mode)."""
        if not self.client or not run_id:
            return 0
        rows = []
        for r in results:
            d = r.to_dict()
            rows.append({
                "run_id": run_id,
                "symbol": r.symbol,
                "engine_version": r.engine_version,
                "winner_similarity": d["winner_similarity"],
                "probability": d["probability"],
                "ordinal_stage": r.ordinal_stage,
                "stage_label": r.stage_label,
                "archetype": r.archetype,
                "archetype_confidence": r.archetype_confidence,
                "confidence": r.confidence,
                "completeness": d["completeness"],
                "domain_composite": d["domain_composite"],
                "risk_verdict": r.risk["verdict"],
                "risk_penalty": r.risk["penalty"],
                "priority_score": d["priority_score"],
                "action": r.action,
                "surfaced": r.surfaced,
                "timing_state": r.timing_state,
                "payload": d,
            })
        # Insert in chunks to stay well under any request-size limit; announce if we ever cap.
        # No echo: each row carries its full payload (several KB), nothing reads the response,
        # and Supabase egress is the quota that has already taken this project down once.
        from postgrest.types import ReturnMethod

        written = 0
        for i in range(0, len(rows), 200):
            chunk = rows[i:i + 200]
            self.client.table("emerging_winner_predictions").insert(
                chunk, returning=ReturnMethod.minimal
            ).execute()
            written += len(chunk)
        return written

    def finish_run(self, run_id: str | None, results: list[EmergingWinnerResult]) -> None:
        if not self.client or not run_id:
            return
        surfaced = sum(1 for r in results if r.surfaced)
        blocked = sum(1 for r in results if not r.surfaced)
        # The runs header is mutable (only the ledger of predictions is immutable).
        from postgrest.types import ReturnMethod

        self.client.table("emerging_winner_runs").update(
            {
                "candidate_count": len(results),
                "surfaced_count": surfaced,
                "blocked_count": blocked,
            },
            returning=ReturnMethod.minimal,
        ).eq("id", run_id).execute()

    def save_outcomes(self, rows: list[dict]) -> int:
        """Upsert matured outcomes (one per prediction x horizon). Returns the count written (0 in
        demo mode). Upsert on (prediction_id, horizon_days): the maturation job may refine a row as
        bars accrue (e.g. the liquidity conjunct fills once the window completes) - once every field
        is final the numbers stop changing forever."""
        if not self.client or not rows:
            return 0
        from postgrest.types import ReturnMethod

        written = 0
        for i in range(0, len(rows), 200):
            chunk = rows[i:i + 200]
            (self.client.table("emerging_winner_outcomes")
             .upsert(chunk, on_conflict="prediction_id,horizon_days", returning=ReturnMethod.minimal)
             .execute())
            written += len(chunk)
        return written

    # --- the marking job's place in its round (outcome_job), kept in the run log every job writes to ---

    def marking_place(self) -> str:
        """The last company an earlier marking run dealt with, whether or not that run got to its end; "" for none."""
        if not self.client:
            return ""
        rows = (
            self.client.table("stock_scanner_runs")
            .select("payload")
            .eq("job_name", MARKING_JOB)
            .not_.is_("payload", "null")
            .order("started_at", desc=True)
            .limit(1)
            .execute()
        ).data
        return str((rows[0]["payload"] or {}).get("after") or "") if rows else ""

    def start_marking(self) -> str | None:
        if not self.client:
            return None
        res = (
            self.client.table("stock_scanner_runs")
            .insert({"job_name": MARKING_JOB, "timeframe": "1d", "status": "running"})
            .select("id")
            .execute()
        )
        return str(res.data[0]["id"]) if res.data else None

    def keep_marking_place(self, run_id: str | None, after: str) -> None:
        self._update_marking(run_id, {"payload": {"after": after}})

    def finish_marking(self, run_id: str | None, status: str) -> None:
        self._update_marking(run_id, {"status": status, "finished_at": datetime.now(timezone.utc).isoformat()})

    def _update_marking(self, run_id: str | None, values: dict) -> None:
        if not self.client or not run_id:
            return
        from postgrest.types import ReturnMethod

        self.client.table("stock_scanner_runs").update(values, returning=ReturnMethod.minimal).eq("id", run_id).execute()

    # --- reads (monitoring + training-dataset assembly) -------------------------------------------

    def fetch_predictions(self, limit: int = 1000) -> list[dict]:
        """Most-recent predictions from the immutable ledger (for monitoring + PIT training rows). []
        in demo mode. Includes id + payload so features@T can be rebuilt."""
        if not self.client:
            return []
        from workers.stock_scanner.supabase_repo import every_row

        return every_row(
            lambda: self.client.table("emerging_winner_predictions")
            .select("id, symbol, predicted_at, probability, winner_similarity, ordinal_stage, "
                    "stage_label, completeness, payload")
            .order("predicted_at", desc=True)
            .order("id"),
            limit,
        )

    def fetch_predictions_before(self, cutoff_iso: str) -> list[dict]:
        """Every prediction made on or before `cutoff_iso`, oldest first, WITHOUT the heavy payload: what
        outcome maturation needs (id, symbol, predicted_at). Paged, so it sees the whole ledger."""
        if not self.client:
            return []
        from workers.stock_scanner.supabase_repo import every_row

        return every_row(
            lambda: self.client.table("emerging_winner_predictions")
            .select("id, symbol, predicted_at")
            .lte("predicted_at", cutoff_iso)
            .order("predicted_at")
            .order("id")
        )

    def fetch_outcomes(self, limit: int = 5000) -> list[dict]:
        """Matured first-touch outcomes (the label side). [] in demo mode."""
        if not self.client:
            return []
        from workers.stock_scanner.supabase_repo import every_row

        return every_row(
            lambda: self.client.table("emerging_winner_outcomes")
            .select("prediction_id, symbol, horizon_days, forward_return_pct, barrier_hit")
            .order("prediction_id")
            .order("horizon_days"),
            limit,
            fail_if_truncated=True,  # a short list of matured outcomes would re-mature (overwrite) them
        )
