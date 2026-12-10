"""The retention script deletes for good, so its guard rails are checked as text on every run."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL = (ROOT / "scripts" / "prune-old-rows.sql").read_text()
WORKFLOW = (ROOT / ".github" / "workflows" / "nightly-maintenance.yml").read_text()


def test_it_deletes_only_from_the_six_audited_tables() -> None:
    assert sorted(re.findall(r"delete from public\.(\w+)", SQL)) == [
        "market_context_snapshots", "market_events", "stock_alerts", "stock_candles", "stock_indicators", "stock_signals",
    ]


def test_every_delete_sits_behind_the_apply_switch() -> None:
    before, _, after = SQL.partition("\\if :apply\n")
    assert "delete from" not in before and "delete from" in after
    assert "\\set apply 0" in before


def test_it_refuses_to_delete_while_an_old_setup_is_unmeasured() -> None:
    after = SQL.partition("\\if :apply\n")[2]
    assert after.index("\\if :blocked") < after.index("raise exception") < after.index("delete from")


def test_it_is_off_unless_switched_on_and_runs_only_after_a_successful_outcome_job() -> None:
    assert WORKFLOW.index("id: outcomes") < WORKFLOW.index("name: Prune rows past retention")
    step = WORKFLOW.split("name: Prune rows past retention", 1)[1].split("\n      #", 1)[0]
    assert "steps.outcomes.outcome == 'success'" in step
    assert "(vars.PRUNE_OLD_ROWS == 'dry-run' || vars.PRUNE_OLD_ROWS == 'on')" in step
    assert "vars.PRUNE_OLD_ROWS == 'on' && '1' || '0'" in step


def test_market_events_is_pruned_at_90_days_and_only_once_its_table_exists() -> None:
    # Migration 080 is applied by hand: a view over a missing table would fail the other five deletes.
    assert "to_regclass('public.market_events') is not null as has_events" in SQL
    assert "session_date < (now() - interval '90 days')::date" in SQL
    delete = SQL.index("delete from public.market_events")
    assert SQL.rindex("\\if :has_events", 0, delete) > SQL.index("\\if :apply\n")
