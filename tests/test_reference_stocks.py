from datetime import datetime, timezone

from workers.finnhub_http import FinnhubError
from workers.reference_stocks.main import asx_listed, domain_of, listed, order, row_from_profile, run, same_company, symbol_of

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


def test_every_scanned_name_is_read_before_the_rest_of_the_alphabet():
    from workers.reference_stocks.main import known_symbols

    class Scanned(Table):
        """The scan list as stored: one page of 1000 rows at a time, and only the rows the filters keep."""

        def eq(self, column, value):
            return Scanned([row for row in self.rows if row[column] == value])

    on = {"is_active": True, "scan_enabled": True}
    rows = [{"symbol": f"Z{n:04d}", **on} for n in range(1200)]
    rows += [{"symbol": "HAND", "is_active": True, "scan_enabled": False}, {"symbol": "GONE", "is_active": False, "scan_enabled": True}]
    asked = []

    class Database:
        def table(self, name):
            asked.append(name)
            return Scanned(rows)

    known = known_symbols(Database())
    assert {"Z0000", "Z1199", "NVDA"} <= known
    assert not {"HAND", "GONE"} & known  # a name a reader added by hand, and one no longer scanned
    assert set(asked) == {"stock_tickers"}
    assert order({"AAAA": "", "Z1199": "", "HAND": ""}, {}, known) == ["Z1199", "AAAA", "HAND"]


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


class Dated(Table):
    """The table, with the one change that is not a whole row: the date a name was last asked for."""

    def __init__(self, rows):
        super().__init__(rows)
        self.moved = []

    def update(self, values):
        self.values = values
        return self

    def eq(self, column, value):
        self.moved.append((column, value, self.values))
        return self


def no_profile_for(symbol, fails=()):
    answers = finnhub(profile_fails_for=fails)
    return lambda path, params, key, **kw: {} if path == "stock/profile2" and params["symbol"] == symbol else answers(path, params, key, **kw)


def test_a_name_with_no_profile_is_stored_by_name_alone_and_then_waits_its_turn():
    client = Client()
    counts = run(client, "k", set(), get=no_profile_for("NVDA"), batch=10, now=NOW)
    row = {row["symbol"]: row for row in client.t.written}["NVDA"]
    assert row["name"] == "Nvidia Corp" and row["exchange"] == "" and row["profiled_at"] == NOW.isoformat()
    assert [row[key] for key in ("currency", "country", "market_cap_m", "domain", "industry")] == [None] * 5
    assert counts["written"] == 2 and counts["skipped"] == 0
    assert order({"NVDA": "Nvidia", "ZZ": "Never asked"}, {"NVDA": row["profiled_at"]}, set()) == ["ZZ", "NVDA"]


def test_an_empty_profile_keeps_what_is_saved_and_moves_only_the_date():
    client = Client()
    client.t = Dated([{"symbol": "NVDA", "profiled_at": "2026-11-01"}])
    counts = run(client, "k", {"NVDA"}, get=no_profile_for("NVDA"), batch=1, now=NOW)
    assert client.t.written == []
    assert client.t.moved == [("symbol", "NVDA", {"profiled_at": NOW.isoformat()})]
    assert counts["skipped"] == 1 and counts["failed"] == 0


STORED_NVDA = {"symbol": "NVDA", "name": "NVIDIA CORPORATION", "profiled_at": "2026-11-01", "domain": "old.example", "industry": "Chips"}


def nvda_without(*left_out):
    answers = finnhub()

    def get(path, params, key, **kw):
        reply = answers(path, params, key, **kw)
        return {name: value for name, value in reply.items() if name not in left_out} if path == "stock/profile2" else reply

    return get


def test_a_saved_website_and_industry_stay_when_the_answer_leaves_them_out():
    client = Client(stored=[STORED_NVDA])
    run(client, "k", {"NVDA"}, get=nvda_without("weburl", "finnhubIndustry"), batch=1, now=NOW)
    [row] = client.t.written
    assert (row["domain"], row["industry"]) == ("old.example", "Chips")
    assert (row["market_cap_m"], row["currency"], row["profiled_at"]) == (4500000.0, "USD", NOW.isoformat())


def test_case_full_stops_and_the_legal_ending_do_not_make_another_company():
    for one, other in [
        ("NVIDIA CORP", "Nvidia Corporation"), ("A. O. Smith Corporation", "A.O. Smith Corp"), ("Aalberts N.V.", "Aalberts NV"),
        ("Dell Technologies Inc.", "DELL TECHNOLOGIES"), ("BHP Group Ltd", "BHP Group Limited"), ("Abercrombie & Fitch Co.", "Abercrombie and Fitch Company"),
        ("The Coca-Cola Co", "Coca Cola Company"),
    ]:
        assert same_company(one, other), (one, other)
    for one, other in [
        ("Acme Holdings Inc", "Acme Group Inc"), ("First Solar Inc", "First Bank Inc"), ("Alussa Acquisition Corp II", "Alussa Acquisition Corp III"),
        ("Nvidia Corp", ""), (None, "Nvidia Corp"), ("", ""),
    ]:
        assert not same_company(one, other), (one, other)


def test_another_companys_website_and_industry_never_stay_under_a_new_name():
    client = Client(stored=[{**STORED_NVDA, "name": "Old Mining Co"}])
    run(client, "k", {"NVDA"}, get=nvda_without("weburl", "finnhubIndustry"), batch=1, now=NOW)
    [row] = client.t.written
    assert (row["name"], row["domain"], row["industry"]) == ("Nvidia Corp", None, None)


def test_a_new_website_and_industry_replace_the_saved_ones():
    client = Client(stored=[STORED_NVDA])
    run(client, "k", {"NVDA"}, get=finnhub(), batch=1, now=NOW)
    [row] = client.t.written
    assert (row["domain"], row["industry"]) == ("nvidia.com", "Semiconductors")


def test_a_size_left_out_goes_blank_with_its_currency():
    client = Client(stored=[{**STORED_NVDA, "market_cap_m": 4400000.0, "currency": "USD"}])
    run(client, "k", {"NVDA"}, get=nvda_without("marketCapitalization"), batch=1, now=NOW)
    [row] = client.t.written
    assert row["market_cap_m"] is None and row["currency"] is None
    assert (row["domain"], row["country"]) == ("nvidia.com", "US")


def test_nothing_is_written_when_the_saved_rows_cannot_be_read():
    import pytest

    class Unreadable(Table):
        def execute(self):
            raise RuntimeError("the table could not be read")

    client = Client()
    client.t = Unreadable([])
    with pytest.raises(RuntimeError, match="could not be read"):
        run(client, "k", {"NVDA"}, get=nvda_without("weburl"), batch=1, now=NOW)
    assert client.t.written == []


def test_a_failed_call_saves_nothing_for_a_new_us_name_or_a_stored_one():
    for stored in ([], [{"symbol": "NVDA", "profiled_at": "2026-11-01"}]):
        client = Client()
        client.t = Dated(stored)
        counts = run(client, "k", {"NVDA"}, get=finnhub(profile_fails_for={"NVDA"}), batch=1, now=NOW)
        assert client.t.written == [] and client.t.moved == []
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


def test_us_still_fills_when_the_asx_is_refused_and_the_asx_file_is_down():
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


class Reply:
    def __init__(self, status, body=None):
        self.status_code, self.body = status, body

    def json(self):
        return self.body


def through_the_real_helper(answer):
    """The real Finnhub helper with only the network replaced, so a 401 becomes what it really becomes.

    The fakes above raise a plain FinnhubError for a refused list. The real helper turns every 401 into
    FinnhubKeyRefused, which is how every 10 Dec 2026 run died after the US list had answered.
    """
    from workers.finnhub_http import BASE_URL, finnhub_get, reset_throttle

    reset_throttle()
    calls = []

    def http_get(url, params=None, timeout=None):
        path, subject = url.removeprefix(BASE_URL + "/"), params.get("exchange") or params.get("symbol")
        calls.append((path, subject))
        return Reply(*answer(path, subject))

    def get(path, params, key, **kw):
        return finnhub_get(path, params, key, sleep=lambda _s: None, http_get=http_get, **kw)

    return get, calls


US_LIST = [{"symbol": "NVDA", "description": "NVIDIA CORP", "type": "Common Stock"}]
NVDA_PROFILE = {"ticker": "NVDA", "name": "Nvidia Corp", "exchange": "NASDAQ", "currency": "USD", "country": "US",
                "marketCapitalization": 4500000.0, "weburl": "https://www.nvidia.com/", "finnhubIndustry": "Semiconductors"}


def test_the_asx_plan_401_no_longer_throws_away_the_us_list():
    def answer(path, subject):
        if path == "stock/symbol":
            return (200, US_LIST) if subject == "US" else (401, {"error": "You don't have access to this resource."})
        return 200, NVDA_PROFILE

    get, calls = through_the_real_helper(answer)
    client = Client()
    counts = run(client, "k", {"NVDA"}, get=get, batch=10, now=NOW, asx_fallback=False)
    assert ("stock/symbol", "AX") in calls  # Finnhub's code for the ASX
    assert [row["symbol"] for row in client.t.written] == ["NVDA"]
    assert client.t.written[0]["market_cap_m"] == 4500000.0
    assert counts == {"listed": 1, "written": 1, "skipped": 0, "failed": 0, "refused": 1}


def test_a_401_on_the_first_list_is_a_plan_refusal_when_a_later_list_answers():
    def answer(path, subject):
        if path == "stock/symbol":
            return (401, {}) if subject == "US" else (200, [{"symbol": "CBA.AX", "description": "COMMONWEALTH BANK", "type": "Common Stock"}])
        return 200, {}

    get, _calls = through_the_real_helper(answer)
    refused = {}
    assert listed("k", get, refused, asx_fallback=False) == {"CBA.AX": "Commonwealth Bank"}
    assert list(refused) == ["US"] and "not on this Finnhub plan" in refused["US"]


def test_a_401_on_every_list_is_still_a_refused_key_and_writes_nothing():
    import pytest
    from workers.finnhub_http import FinnhubKeyRefused

    get, calls = through_the_real_helper(lambda path, subject: (401, {"error": "Invalid API key"}))
    client = Client()
    with pytest.raises(FinnhubKeyRefused):
        run(client, "k", set(), get=get, batch=5, now=NOW, asx=lambda: {"14D.AX": "x"}, asx_fallback=True)
    assert client.t.written == []
    assert [path for path, _ in calls] == ["stock/symbol", "stock/symbol"]  # no profile call is spent
