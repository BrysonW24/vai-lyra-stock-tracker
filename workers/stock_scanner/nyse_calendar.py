"""The days New York does not trade, or closes early. A table and nothing else, so any job can read it."""

from __future__ import annotations

from datetime import date

# NYSE full closures and 1:00pm early closes, as nyse.com lists them (read 2026-10-13). Extend
# the table each year; a date past its end is treated as an ordinary weekday.
NYSE_HOLIDAYS: dict[date, str] = {
    date(2026, 1, 1): "New Year's Day", date(2026, 1, 19): "Martin Luther King Jr. Day", date(2026, 2, 16): "Washington's Birthday",
    date(2026, 4, 3): "Good Friday", date(2026, 5, 25): "Memorial Day", date(2026, 6, 19): "Juneteenth", date(2026, 7, 3): "Independence Day",
    date(2026, 9, 7): "Labor Day", date(2026, 11, 26): "Thanksgiving", date(2026, 12, 25): "Christmas Day",
    date(2027, 1, 1): "New Year's Day", date(2027, 1, 18): "Martin Luther King Jr. Day", date(2027, 2, 15): "Washington's Birthday",
    date(2027, 3, 26): "Good Friday", date(2027, 5, 31): "Memorial Day", date(2027, 6, 18): "Juneteenth", date(2027, 7, 5): "Independence Day",
    date(2027, 9, 6): "Labor Day", date(2027, 11, 25): "Thanksgiving", date(2027, 12, 24): "Christmas Day",
    date(2028, 1, 17): "Martin Luther King Jr. Day", date(2028, 2, 21): "Washington's Birthday", date(2028, 4, 14): "Good Friday",
    date(2028, 5, 29): "Memorial Day", date(2028, 6, 19): "Juneteenth", date(2028, 7, 4): "Independence Day", date(2028, 9, 4): "Labor Day",
    date(2028, 11, 23): "Thanksgiving", date(2028, 12, 25): "Christmas Day",
}
NYSE_EARLY_CLOSES: set[date] = {date(2026, 11, 27), date(2026, 12, 24), date(2027, 11, 26), date(2028, 7, 3), date(2028, 11, 24)}
