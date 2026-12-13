"""The ASX reference handoff uses one signed app read and never treats silence as deletion."""
from datetime import datetime, timezone

import pytest

from workers.reference_stocks.asx_directory import (
    DirectoryUnavailable, SIGNED_PURPOSE, fetch_directory, persist_directory, validate_directory,
)
from workers.stock_scanner.app_client import SIGNATURE_HEADER, signature_header

SECRET = "reference-directory-fixture-secret-32-chars"
NOW = datetime(2026, 12, 13, tzinfo=timezone.utc)


class Response:
    def __init__(self, payload, status_code=200):
        self.payload, self.status_code = payload, status_code

    def json(self):
        return self.payload


class Table:
    def __init__(self, rows=()):
        self.rows = {row["symbol"]: dict(row) for row in rows}
        self.batches = []
        self.window = None

    def select(self, *_):
        return self

    def like(self, *_):
        return self

    def order(self, *_):
        return self

    def range(self, first, last):
        self.window = first, last
        return self

    def upsert(self, batch, on_conflict=None, returning=None):
        assert on_conflict == "symbol" and returning is not None
        self.batches.append(batch)
        for row in batch:
            self.rows[row["symbol"]] = dict(row)
        return self

    def execute(self):
        window, self.window = self.window, None
        data = list(self.rows.values())
        if window is not None:
            data = data[window[0]:window[1] + 1]
        return type("Result", (), {"data": data})()


class Client:
    def __init__(self, rows=()):
        self.stocks = Table(rows)

    def table(self, name):
        assert name == "reference_stocks"
        return self.stocks


def listing(symbol="BHP.AX", name="BHP Group"):
    return {"symbol": symbol, "name": name, "exchange": "ASX", "currency": "AUD"}


def test_signed_fixed_app_read_returns_only_valid_asx_listings():
    calls = []

    def get(url, **kwargs):
        calls.append((url, kwargs))
        return Response({"ok": True, "status": "ready", "stocks": [listing()]})

    assert fetch_directory("https://app.example/", SECRET, get=get, clock=lambda: 1700000000) == {"BHP.AX": "BHP Group"}
    assert calls[0][0] == "https://app.example/api/reference/asx-directory"
    assert calls[0][1]["headers"] == {SIGNATURE_HEADER: signature_header(SECRET, 1700000000, SIGNED_PURPOSE)}
    assert calls[0][1]["timeout"] == 60
    assert calls[0][1]["allow_redirects"] is False


def test_redirect_is_unavailable_without_a_followed_signed_request():
    calls = []

    def get(url, **kwargs):
        calls.append((url, kwargs))
        return Response({}, 302)

    with pytest.raises(DirectoryUnavailable, match="app_unavailable"):
        fetch_directory("https://app.example", SECRET, get=get)
    assert len(calls) == 1 and calls[0][1]["allow_redirects"] is False


def test_disabled_or_missing_app_read_cannot_change_stored_rows():
    client = Client([{"symbol": "BHP.AX", "name": "Old BHP", "profiled_at": "2026-12-01"}])
    disabled = fetch_directory("https://app.example", SECRET,
                               get=lambda *_a, **_k: Response({"ok": True, "status": "disabled", "stocks": []}))
    assert disabled is None
    with pytest.raises(DirectoryUnavailable, match="app_unavailable"):
        fetch_directory("https://app.example", SECRET,
                        get=lambda *_a, **_k: Response({"ok": False, "status": "unavailable"}, 503))
    assert client.stocks.rows["BHP.AX"]["name"] == "Old BHP"
    assert client.stocks.batches == []


@pytest.mark.parametrize("bad", [
    [], [listing("BHP.US")], [listing(name="")],
    [{**listing(), "currency": "USD"}],
    [listing(), listing(name="Different BHP")],
])
def test_invalid_or_partial_directory_is_refused_before_any_write(bad):
    with pytest.raises(DirectoryUnavailable):
        validate_directory(bad)


def test_upsert_is_bounded_idempotent_and_preserves_profile_fields_and_absent_names():
    old = {
        "symbol": "BHP.AX", "name": "Old BHP", "exchange": "ASX", "currency": "AUD", "country": "AU",
        "market_cap_m": 120000, "domain": "bhp.com", "industry": "Materials", "profiled_at": "2026-12-01",
    }
    absent = {**old, "symbol": "OLD.AX", "name": "Name absent from this week's feed"}
    us = {**old, "symbol": "NVDA", "name": "NVIDIA", "exchange": "NASDAQ", "currency": "USD", "country": "US"}
    client = Client([old, absent, us])
    names = {"BHP.AX": "BHP Group", **{f"S{i:04d}.AX": f"Company {i}" for i in range(201)}}

    assert persist_directory(client, names, NOW) == 202
    assert [len(batch) for batch in client.stocks.batches] == [100, 100, 2]
    bhp = client.stocks.rows["BHP.AX"]
    assert (bhp["name"], bhp["market_cap_m"], bhp["domain"], bhp["industry"], bhp["profiled_at"]) == (
        "BHP Group", 120000, "bhp.com", "Materials", "2026-12-01",
    )
    assert client.stocks.rows["OLD.AX"] == absent and client.stocks.rows["NVDA"] == us
    assert persist_directory(client, names, NOW) == 0
    assert [len(batch) for batch in client.stocks.batches] == [100, 100, 2]


def test_directory_above_bound_is_refused_without_upsert():
    client = Client()
    with pytest.raises(DirectoryUnavailable, match="invalid_size"):
        persist_directory(client, {f"S{i:04d}.AX": "Name" for i in range(5001)})
    assert client.stocks.batches == []
