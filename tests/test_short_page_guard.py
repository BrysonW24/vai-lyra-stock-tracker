"""A server whose max rows is set under 1000 must not end a paged read after its first page (row 538, V6-009).

PostgREST answers a range with at most its max-rows setting. The pager asks for 1000 rows a page and used
to take any shorter page as the last one, so a server capped at 300 handed every reader its first 300 rows
and nothing said so. These fakes behave like that server: they honour the range and then apply the cap.
"""

import logging

import pytest

from workers.reference_stocks.main import stored_rows
from workers.stock_scanner import supabase_repo
from workers.stock_scanner.supabase_repo import every_row


class Server:
    """One table behind a PostgREST that returns at most `cap` rows per response."""

    def __init__(self, n_rows, cap=1000, honours_range=True):
        self.rows = [{"symbol": f"S{n:04d}", "profiled_at": "2026-12-01"} for n in range(n_rows)]
        self.cap, self.honours_range, self.requests = cap, honours_range, []

    def table(self, _name):
        return Query(self)


class Query:
    def __init__(self, server):
        self.server, self.window = server, None

    def select(self, *_a, **_k):
        return self

    def order(self, *_a, **_k):
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def execute(self):
        server = self.server
        server.requests.append(self.window)
        start, end = self.window if (self.window and server.honours_range) else (0, len(server.rows) - 1)
        data = server.rows[start:end + 1][: server.cap]
        return type("Result", (), {"data": data})()


@pytest.fixture(autouse=True)
def fresh_process(monkeypatch):
    """Each test starts as a new worker run: nothing yet learned about the server's page size."""
    monkeypatch.setattr(supabase_repo, "_server_gave", 0)


def read_all(server, limit=None):
    return every_row(lambda: server.table("t").select("*").order("symbol"), limit)


def test_a_server_capped_at_300_still_gives_every_row_and_says_so(caplog):
    server = Server(750, cap=300)
    with caplog.at_level(logging.WARNING, logger="stock_scanner.supabase_repo"):
        rows = read_all(server)
    assert [r["symbol"] for r in rows] == [f"S{n:04d}" for n in range(750)]
    assert "max rows is set under 1000" in caplog.text


def test_a_capped_server_with_exactly_one_page_of_rows_stops_cleanly():
    server = Server(300, cap=300)
    assert len(read_all(server)) == 300
    assert server.requests == [(0, 999), (300, 300)]


def test_a_capped_server_respects_the_callers_limit():
    server = Server(2000, cap=300)
    rows = read_all(server, limit=500)
    assert [r["symbol"] for r in rows] == [f"S{n:04d}" for n in range(500)]


def test_a_small_table_on_a_normal_server_costs_one_extra_one_row_read_at_most(caplog):
    server = Server(40)
    with caplog.at_level(logging.WARNING, logger="stock_scanner.supabase_repo"):
        assert len(read_all(server)) == 40
    assert server.requests == [(0, 999), (40, 40)]
    assert caplog.text == ""


def test_once_the_server_has_sent_a_full_page_a_short_page_needs_no_check():
    read_all(Server(1500))  # a full 1000-row page shows the server is not capped under 1000
    server = Server(40)
    assert len(read_all(server)) == 40
    assert server.requests == [(0, 999)]


def test_a_backend_that_ignores_the_offset_ends_instead_of_looping():
    server = Server(25, honours_range=False)
    assert len(read_all(server)) == 25
    assert len(server.requests) == 2


def test_the_reference_list_sees_every_stored_name_behind_a_capped_server():
    server = Server(1250, cap=500)
    assert len(stored_rows(server)) == 1250
