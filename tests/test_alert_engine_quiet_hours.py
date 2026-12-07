"""Quiet-hours timezone regression: the window is stored as wall-clock in the user's zone,
so it must be evaluated there, not in server UTC (which inverted it for the AU founder)."""
from datetime import datetime, timezone

from workers.stock_scanner.alert_engine import should_send_alert_to_user


def test_quiet_hours_evaluated_in_user_timezone_not_utc():
    # 02:00 UTC == 12:00 noon in Sydney (AEST, UTC+10, no June DST). Window 22:00-07:00.
    instant = datetime(2026, 6, 18, 2, 0, tzinfo=timezone.utc)

    sydney = {"alerts_enabled": True, "quiet_start": "22:00", "quiet_end": "07:00", "timezone": "Australia/Sydney"}
    can_send, _ = should_send_alert_to_user(sydney, {}, "strong_setup", current_time=instant)
    assert can_send is True  # midday in Sydney -> NOT quiet

    utc = {"alerts_enabled": True, "quiet_start": "22:00", "quiet_end": "07:00", "timezone": "UTC"}
    can_send_utc, reason = should_send_alert_to_user(utc, {}, "strong_setup", current_time=instant)
    assert can_send_utc is False  # 02:00 UTC -> inside the overnight window
    assert "quiet" in reason.lower()


def test_quiet_hours_overnight_window_in_sydney_evening():
    # 13:00 UTC == 23:00 in Sydney -> inside the 22:00-07:00 window there.
    evening = datetime(2026, 6, 18, 13, 0, tzinfo=timezone.utc)
    sydney = {"alerts_enabled": True, "quiet_start": "22:00", "quiet_end": "07:00", "timezone": "Australia/Sydney"}
    can_send, _ = should_send_alert_to_user(sydney, {}, "strong_setup", current_time=evening)
    assert can_send is False


def test_signal_type_toggle_gates_strong_setup():
    # The toggle maps to the strong_setup_enabled column (not a non-existent enable_* key).
    prefs = {"alerts_enabled": True, "quiet_hours_enabled": False, "strong_setup_enabled": False}
    can_send, reason = should_send_alert_to_user(prefs, {}, "strong_setup")
    assert can_send is False
    assert "strong-setup" in reason.lower()


def test_ignore_quiet_hours_defers_to_the_js_router():
    # Delivery through the JS notification router must NOT be gated on quiet hours here:
    # the router holds the event and releases it when the window ends. Gating in the
    # worker would drop the alert forever (signal alerts fire on state transitions).
    inside_quiet = datetime(2026, 6, 18, 2, 0, tzinfo=timezone.utc)
    prefs = {"alerts_enabled": True, "quiet_start": "22:00", "quiet_end": "07:00", "timezone": "UTC"}

    gated, reason = should_send_alert_to_user(prefs, {}, "strong_setup", current_time=inside_quiet)
    assert gated is False
    assert "quiet" in reason.lower()

    can_send, _ = should_send_alert_to_user(
        prefs, {}, "strong_setup", current_time=inside_quiet, ignore_quiet_hours=True
    )
    assert can_send is True


def test_ignore_quiet_hours_still_respects_type_toggles():
    prefs = {"alerts_enabled": True, "strong_setup_enabled": False, "quiet_start": "22:00", "quiet_end": "07:00"}
    can_send, reason = should_send_alert_to_user(prefs, {}, "strong_setup", ignore_quiet_hours=True)
    assert can_send is False
    assert "strong-setup" in reason.lower()


def _sends(prefs, hour, minute):
    instant = datetime(2026, 6, 18, hour, minute, tzinfo=timezone.utc)
    return should_send_alert_to_user({"alerts_enabled": True, "timezone": "UTC", **prefs}, {}, "strong_setup", current_time=instant)[0]


def test_quiet_hours_switched_off_never_holds():
    prefs = {"quiet_hours_enabled": False, "quiet_start": "22:00:00", "quiet_end": "07:00:00"}
    assert _sends(prefs, 2, 0) is True
    assert _sends({**prefs, "quiet_hours_enabled": True}, 2, 0) is False


def test_the_minutes_of_the_window_count():
    prefs = {"quiet_start": "22:30:00", "quiet_end": "07:15:00"}
    assert _sends(prefs, 22, 29) is True
    assert _sends(prefs, 22, 30) is False
    assert _sends(prefs, 7, 14) is False
    assert _sends(prefs, 7, 15) is True


def test_a_window_across_midnight_holds_both_sides_and_nothing_between():
    prefs = {"quiet_start": "22:00", "quiet_end": "07:00"}
    assert _sends(prefs, 23, 59) is False
    assert _sends(prefs, 0, 0) is False
    assert _sends(prefs, 12, 0) is True


def test_a_window_that_starts_when_it_ends_is_empty():
    assert _sends({"quiet_start": "08:00", "quiet_end": "08:00"}, 12, 0) is True


def test_a_reader_with_nothing_saved_is_held_overnight_in_sydney_like_the_router():
    def sends(hour):  # June: Sydney is UTC+10
        return should_send_alert_to_user({}, {}, "strong_setup", current_time=datetime(2026, 6, 18, hour, 0, tzinfo=timezone.utc))[0]

    assert sends(13) is False  # 23:00 Sydney
    assert sends(20) is False  # 06:00 Sydney
    assert sends(2) is True  # midday Sydney
