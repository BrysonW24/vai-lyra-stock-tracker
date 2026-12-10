"""Row 366: a briefing rerun where every account reader was deduped is a success, not a red run."""
import logging

from workers.stock_scanner.ai_briefing import already_sent_today
from workers.stock_scanner.notification_dispatch import DispatchResult, log_dispatch_outcome


def test_all_account_readers_deduped_is_success():
    assert already_sent_today(users_attempted=3, users_deduped=3, subscribers_attempted=0, operator_error=None)


def test_a_failed_or_suppressed_reader_keeps_it_red():
    assert not already_sent_today(users_attempted=3, users_deduped=2, subscribers_attempted=0, operator_error=None)


def test_any_other_channel_tried_keeps_it_red():
    assert not already_sent_today(users_attempted=2, users_deduped=2, subscribers_attempted=1, operator_error=None)
    assert not already_sent_today(users_attempted=2, users_deduped=2, subscribers_attempted=0, operator_error="telegram 400")


def test_no_readers_tried_is_not_already_sent():
    assert not already_sent_today(users_attempted=0, users_deduped=0, subscribers_attempted=0, operator_error=None)


def test_failed_dispatch_logs_at_warning_and_routine_at_info(caplog):
    logger = logging.getLogger("t366")
    with caplog.at_level("INFO", logger="t366"):
        log_dispatch_outcome(logger, "x", "u", DispatchResult(attempted=True, ok=False, error_message="boom"))
        log_dispatch_outcome(logger, "x", "u", DispatchResult(attempted=True, ok=True, deduped=True))
    assert [r.levelname for r in caplog.records] == ["WARNING", "INFO"]


def _outcome(**over):
    from workers.stock_scanner.ai_briefing import day_outcome

    base = dict(reason="resend", note=None, briefing_exists=True, briefing_delivered=False, already_sent=False, researched=True, operator_error=None)
    return day_outcome(**{**base, **over})


def test_an_all_deduped_rerun_is_recorded_success_with_the_day_closed():
    assert _outcome(already_sent=True) == ("success", None, True)


def test_a_briefing_that_reached_nobody_is_still_failed_and_open():
    status, error, done = _outcome()
    assert (status, done) == ("failed", False) and error


def test_other_outcomes_are_unchanged():
    assert _outcome(briefing_delivered=True) == ("success", None, True)
    assert _outcome(briefing_exists=False, researched=True, reason="ok") == ("success", None, True)
    assert _outcome(briefing_exists=False, researched=False, reason="budget", note="spent") == ("skipped", "spent", True)
    assert _outcome(briefing_exists=False, researched=False, reason="billing", note="no credit")[2] is False
    # an external failure never closes the day, even with the already-sent flag
    assert _outcome(already_sent=True, reason="billing")[2] is False
