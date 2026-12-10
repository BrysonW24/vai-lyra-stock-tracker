from datetime import datetime, timezone

from workers.finnhub_http import FinnhubError
from workers.reference_stocks.main import domain_of, listed, row_from_profile, run, symbol_of

NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)


class Table:
    def __init__(self, rows):
        self.rows, self.written = rows, []

    def select(self, *_):
        return self

    def limit(self, *_):
        return self

    def order(self, *_):
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def execute(self):
        window, self.window = getattr(self, "window", None), None
        data = self.rows if window is None else self.rows[window[0]:window[1] + 1]
        self.pages = getattr(self, "pages", 0) + 1
        return type("R", (), {"data": data})()

    def upsert(self, row, on_conflict=None):
        self.written.append(row)
        return self


class Client:
    def __init__(self, stored=()):
        self.t = Table(list(stored))

    def table(self, name):
        assert name == "reference_stocks"
        return self.t


def finnhub(profile_fails_for=()):
    def get(path, params, key, **kw):
        if path == "stock/symbol":
            if params["exchange"] == "US":
                return [{"symbol": "NVDA", "description": "NVIDIA CORP", "type": "Common Stock"}, {"symbol": "SPY", "description": "ETF", "type": "ETP"}]
            return [{"symbol": "CBA.AX", "description": "COMMONWEALTH BANK", "type": "Common Stock"}]
        if params["symbol"] in profile_fails_for:
            raise FinnhubError("stock/profile2: HTTP 403")
        return {"ticker": params["symbol"], "name": "Nvidia Corp", "exchange": "NASDAQ", "currency": "USD", "country": "US",
                "marketCapitalization": 4500000.0, "weburl": "https://www.nvidia.com/", "finnhubIndustry": "Semiconductors"}
    return get


def test_a_domain_is_the_hosts_without_www():
    assert domain_of("https://www.commbank.com.au/personal") == "commbank.com.au"
    assert domain_of("nvidia.com") == "nvidia.com"
    assert domain_of(None) is None


def test_only_common_stocks_are_listed_and_asx_names_keep_their_suffix():
    assert listed("k", finnhub()) == {"NVDA": "Nvidia Corp", "CBA.AX": "Commonwealth Bank"}
    assert symbol_of("CBA", ".AX") == "CBA.AX" and symbol_of("CBA.AX", ".AX") == "CBA.AX"


def test_a_profile_becomes_a_row_with_size_and_domain():
    row = row_from_profile("NVDA", "Nvidia", finnhub()("stock/profile2", {"symbol": "NVDA"}, "k"), NOW)
    assert (row["market_cap_m"], row["domain"], row["currency"]) == (4500000.0, "nvidia.com", "USD")
    assert row_from_profile("X", "X", {}, NOW) is None


def test_cba_is_stored_even_when_finnhub_will_not_profile_it():
    client = Client()
    counts = run(client, "k", {"NVDA"}, get=finnhub(profile_fails_for={"CBA.AX"}), batch=10, now=NOW)
    by = {row["symbol"]: row for row in client.t.written}
    assert counts == {"listed": 2, "written": 2, "skipped": 0, "failed": 1}
    assert by["CBA.AX"]["name"] == "Commonwealth Bank" and by["CBA.AX"]["market_cap_m"] is None and by["CBA.AX"]["exchange"] == "ASX"
    assert by["NVDA"]["market_cap_m"] == 4500000.0


def test_known_names_go_first_then_never_profiled_then_stalest():
    client = Client(stored=[{"symbol": "NVDA", "profiled_at": "2026-12-01"}])
    run(client, "k", {"CBA.AX"}, get=finnhub(), batch=1, now=NOW)
    assert [row["symbol"] for row in client.t.written] == ["CBA.AX"]


def test_the_stored_list_is_read_in_pages_so_past_1000_rows_nobody_looks_new():
    stored = [{"symbol": f"S{n:04d}", "profiled_at": "2026-12-09"} for n in range(2500)]
    stored += [{"symbol": "NVDA", "profiled_at": "2026-12-09"}]
    client = Client(stored=stored)
    run(client, "k", {"CBA.AX"}, get=finnhub(), batch=1, now=NOW)
    assert client.t.pages >= 3  # 1000 + 1000 + 501 rows
    # NVDA was profiled yesterday (row 2501), CBA.AX never: only the never-profiled name is chosen.
    assert [row["symbol"] for row in client.t.written] == ["CBA.AX"]


def test_a_failed_call_never_overwrites_a_name_profiled_before():
    client = Client(stored=[{"symbol": "NVDA", "profiled_at": "2026-11-01"}])
    counts = run(client, "k", {"NVDA"}, get=finnhub(profile_fails_for={"NVDA"}), batch=1, now=NOW)
    assert client.t.written == []
    assert counts["failed"] == 1 and counts["skipped"] == 1
