from datetime import datetime, timezone

from workers.finnhub_http import FinnhubError
from workers.reference_stocks.main import asx_listed, domain_of, listed, row_from_profile, run, symbol_of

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
    assert counts == {"listed": 2, "written": 2, "skipped": 0, "failed": 1, "refused": 0}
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


ASX_CSV = (
    "ASX listed companies as at Fri Dec 11 00:30:03 AEDT 2026\n\n"
    "Company name,ASX code,GICS industry group\n"
    '"1414 DEGREES LIMITED","14D","Capital Goods"\n'
    '"3P LEARNING LIMITED..","3PL","Consumer Services"\n'
    '"BAD ROW","TOOLONGCODE","x"\n'
)


def refusing(*exchanges):
    inner = finnhub()

    def get(path, params, key, **kw):
        if path == "stock/symbol" and params["exchange"] in exchanges:
            raise FinnhubError(f"stock/symbol: HTTP 401")
        return inner(path, params, key, **kw)

    return get


def test_the_asx_file_is_read_from_its_header_row():
    assert asx_listed(lambda url: ASX_CSV) == {"14D.AX": "1414 Degrees Limited", "3PL.AX": "3P Learning Limited"}


def test_a_refused_exchange_is_named_and_the_others_still_fill():
    refused = {}
    out = listed("k", refusing("AX"), refused, asx=lambda: {"14D.AX": "1414 Degrees Limited"}, asx_fallback=True)
    assert out == {"NVDA": "Nvidia Corp", "14D.AX": "1414 Degrees Limited"}
    assert "AX" in refused and "HTTP 401" in refused["AX"]


def test_us_still_fills_when_au_is_refused_and_the_asx_file_is_down():
    def down():
        raise OSError("no network")

    refused = {}
    assert listed("k", refusing("AX"), refused, asx=down, asx_fallback=True) == {"NVDA": "Nvidia Corp"}
    assert list(refused) == ["AX"]


def test_it_fails_only_when_every_exchange_is_refused():
    import pytest

    with pytest.raises(FinnhubError, match="no exchange answered: US: .*AX: "):
        listed("k", refusing("US", "AX"), {}, asx=lambda: {})


def test_run_stores_asx_names_without_spending_profile_calls_on_them():
    calls = []
    inner = refusing("AX")

    def get(path, params, key, **kw):
        calls.append((path, params.get("symbol") or params.get("exchange")))
        return inner(path, params, key, **kw)

    client = Client()
    counts = run(client, "k", {"NVDA"}, get=get, batch=10, now=NOW, asx=lambda: {"14D.AX": "1414 Degrees Limited"}, asx_fallback=True)
    assert ("stock/profile2", "14D.AX") not in calls
    by = {row["symbol"]: row for row in client.t.written}
    assert by["14D.AX"]["exchange"] == "ASX" and by["14D.AX"]["market_cap_m"] is None
    assert counts["refused"] == 1 and counts["failed"] == 0 and by["NVDA"]["market_cap_m"] == 4500000.0


def test_the_asx_fallback_is_off_unless_switched_on():
    assert listed("k", refusing("AX"), {}, asx=lambda: {"14D.AX": "x"}) == {"NVDA": "Nvidia Corp"}


def test_a_refused_key_stops_the_run_and_writes_nothing():
    import pytest
    from workers.finnhub_http import FinnhubKeyRefused

    def get(path, params, key, **kw):
        raise FinnhubKeyRefused("stock/symbol: HTTP 401 - the Finnhub key was refused")

    client = Client()
    with pytest.raises(FinnhubKeyRefused):
        run(client, "k", set(), get=get, batch=5, now=NOW)
    assert client.t.written == []


def test_a_401_on_one_exchange_does_not_discard_data_from_the_other():
    from workers.finnhub_http import FinnhubKeyRefused

    calls = []

    def get(path, params, key, **kwargs):
        calls.append(path)
        if path == "news":
            return []
        if params["exchange"] == "US":
            raise FinnhubKeyRefused("stock/symbol: HTTP 401")
        return [{"symbol": "CBA.AX", "description": "Commonwealth Bank", "type": "Common Stock"}]

    refused = {}
    assert listed("k", get, refused, asx_fallback=False) == {"CBA.AX": "Commonwealth Bank"}
    assert calls == ["stock/symbol", "news", "stock/symbol"]
    assert "key accepted on general news" in refused["US"]
