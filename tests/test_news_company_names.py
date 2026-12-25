"""News is tagged to every company Lyra scans, by a rule strict enough that an ordinary word is never a company.

Each of the 84 companies outside the message names has a headline that names it and one that only looks as if it does.
"""

import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from workers.intelligence_worker import main as worker
from workers.intelligence_worker.company_names import MESSAGE_NAMES, companies_from, names_of
from workers.intelligence_worker.relevance_engine import map_news_to_tickers

NOW = datetime.now(timezone.utc)

# symbol, the name on the scanned list (26 Dec 2026), a story that names it, a near miss.
CASES = [
    ("ABNB", "Airbnb", "Airbnb lifts its outlook", "An Airbnb-style start-up raises $5 million"),
    ("ADI", "Analog Devices", "Analog Devices beats estimates", "Makers of analog devices see demand rise"),
    ("ADSK", "Autodesk", "Autodesk to cut jobs", "Analysts weigh the $ADS listing"),
    ("AFRM", "Affirm Holdings", "Affirm (AFRM) jumps on results", "Appeals Judges Affirm Ruling Against Bank"),
    ("AI", "C3.ai", "C3.ai names a new chief", "Artificial intelligence (AI) stocks slide"),
    ("AKAM", "Akamai Technologies", "Akamai buys a security firm", "Technologies to watch next year"),
    ("AMAT", "Applied Materials", "Applied Materials guides higher", "Researchers applied materials science to batteries"),
    ("ANET", "Arista Networks", "Arista gains on cloud orders", "Arista Records signs a new band"),
    ("APP", "AppLovin", "AppLovin joins the index", "The best APP for budgeting"),
    ("ARM", "Arm Holdings", "Arm Holdings raises its forecast", "Bank's Investment Arm Buys Stake"),
    ("ASML", "ASML Holding", "ASML orders beat hopes", "Holding companies face new rules"),
    ("CDNS", "Cadence Design Systems", "Cadence Design wins an order", "Runners find their Cadence"),
    ("COHR", "Coherent", "Coherent Corp. climbs after results", "Investors Want a Coherent Plan"),
    ("COIN", "Coinbase Global", "Coinbase adds new tokens", "A rare COIN sells for $2 million"),
    ("CRWV", "CoreWeave", "CoreWeave signs a data centre lease", "A core weave of suppliers"),
    ("CSCO", "Cisco Systems", "Cisco raises its dividend", "San Francisco systems fail"),
    ("CTSH", "Cognizant", "Cognizant Technology Solutions wins a contract", "Boards Must Be Cognizant of Risk"),
    ("DASH", "DoorDash", "DoorDash expands in Europe", "Shoppers DASH to the sales"),
    ("DBX", "Dropbox", "Dropbox buys back shares", "Couriers use a drop box"),
    ("DELL", "Dell Technologies", "Dell lifts its server forecast", "Michael Dell gives $1 billion to charity"),
    ("DOCN", "DigitalOcean", "DigitalOcean raises prices", "A digital ocean of data"),
    ("DOCU", "DocuSign", "Docusign beats estimates", "How to sign a document online"),
    ("ENTG", "Entegris", "Entegris sells a unit", "The entire register was audited"),
    ("ESTC", "Elastic", "Elastic N.V. falls on guidance", "Elastic Demand Helps Airlines"),
    ("FTNT", "Fortinet", "Fortinet fixes a flaw", "Fort Knox net holdings rise"),
    ("GFS", "GlobalFoundries", "GlobalFoundries wins a grant", "Global foundries run at capacity"),
    ("GTLB", "GitLab", "GitLab posts a loss", "A lab in Gitega opens"),
    ("HOOD", "Robinhood Markets", "Robinhood adds prediction markets", "A modern Robin Hood of the HOOD"),
    ("HUBS", "HubSpot", "HubSpot slips after results", "Airlines add new HUBS"),
    ("IBM", "IBM", "IBM buys a data firm", "ICBM test worries markets"),
    ("INTC", "Intel", "Intel wins a foundry customer", "US intel agencies warn on chips"),
    ("INTU", "Intuit", "Intuit raises its outlook", "Traders intuit a turn"),
    ("KLAC", "KLA", "KLA Corp. beats estimates", "Former KLA commander goes on trial"),
    ("LRCX", "Lam Research", "Lam Research climbs on orders", "Research on lamb prices"),
    ("MAR", "Marriott International", "Marriott International adds hotels", "Firm to present at the Marriott Marquis"),
    ("MCHP", "Microchip Technology", "Microchip Technology (NASDAQ: MCHP) cuts costs", "New Microchip Technology Could Halve Power Use"),
    ("MDB", "MongoDB", "MongoDB soars on guidance", "Mongolia's DB bank lends more"),
    ("MRVL", "Marvell Technology", "Marvell rallies on custom chips", "Marvel film tops the box office"),
    ("MU", "Micron Technology", "Micron made record profit", "A 5 Micron Filter Recall"),
    ("NBIS", "Nebius Group", "Nebius signs a deal with a cloud group", "Group of lenders meets"),
    ("NET", "Cloudflare", "Cloudflare outage hits sites", "NET income doubles at a lender"),
    ("NFLX", "Netflix", "Netflix raises prices", "New drama now streaming on Netflix"),
    ("NTAP", "NetApp", "NetApp lifts its dividend", "The net app store fee falls"),
    ("NXPI", "NXP Semiconductors", "NXP warns on car demand", "Semiconductors rally"),
    ("OKTA", "Okta", "Okta beats estimates", "Oktoberfest sales rise"),
    ("ON", "ON Semiconductor", "Onsemi cuts its forecast", "Analysts Weigh In On Semiconductor Stocks"),
    ("ORCL", "Oracle", "Oracle borrows to build data centres", "The Oracle of Omaha buys more"),
    ("P", "Everpure", "Everpure raises guidance", "The S&P 500 and P/E ratios"),
    ("PATH", "UiPath", "UiPath turns a profit", "The PATH to lower rates"),
    ("PINS", "Pinterest", "Pinterest slides on ad sales", "Lawmaker PINS blame on banks"),
    ("PLTR", "Palantir Technologies", "Palantir wins an army contract", "Palantir-backed start-up raises money"),
    ("PTC", "PTC", "PTC Inc. raises its outlook", "PTC Therapeutics wins approval"),
    ("PYPL", "PayPal", "PayPal names a new chief", "How to pay a pal back"),
    ("QCOM", "Qualcomm", "Qualcomm settles a case", "The Q commerce boom"),
    ("QLYS", "Qualys", "Qualys grows its cash", "Quality stocks lead"),
    ("RBLX", "Roblox", "Roblox adds age checks", "Rob Lox joins a board"),
    ("RDDT", "Reddit", "Reddit's ad sales jump", "Reddit users pile into a penny stock"),
    ("ROP", "Roper Technologies", "Roper Technologies buys a software firm", "Elmo Roper poll finds gloom"),
    ("RPD", "Rapid7", "Rapid7 explores a sale", "A rapid 7 per cent fall"),
    ("S", "SentinelOne", "SentinelOne raises its forecast", "U.S. stocks and the S&P 500"),
    ("SHOP", "Shopify", "Shopify hits a record", "Where to SHOP for a bargain"),
    ("SMCI", "Super Micro Computer", "Supermicro delays its filing", "Super microcap rally"),
    ("SNAP", "Snap", "Snap Inc. cuts staff", "Stocks Snap a Losing Streak"),
    ("SNPS", "Synopsys", "Synopsys closes its purchase", "A synopsis of the week"),
    ("SOFI", "SoFi Technologies", "SoFi raises its outlook", "Super Bowl returns to SoFi Stadium"),
    ("SPOT", "Spotify Technology", "Spotify raises prices", "Follow the show on Apple Podcasts and Spotify"),
    ("SWKS", "Skyworks Solutions", "Skyworks merges with a rival", "Sky works begin at the airport"),
    ("TEAM", "Atlassian", "Atlassian buys a browser maker", "The TEAM behind the fund"),
    ("TENB", "Tenable Holdings", "Tenable (NASDAQ:TENB) beats", "Is the Deficit Tenable?"),
    ("TER", "Teradyne", "Teradyne jumps on test demand", "The EU's TER rail fund"),
    ("TSLA", "Tesla", "Tesla recalls cars", "Hospital buys a 7 Tesla scanner"),
    ("TSM", "Taiwan Semiconductor", "TSMC lifts spending", "Taiwan semiconductor exports rise"),
    ("TWLO", "Twilio", "Twilio rises on guidance", "Twilight of the dollar"),
    ("TXN", "Texas Instruments", "Texas Instruments warns on demand", "Texas issues new instruments"),
    ("UBER", "Uber", "Uber starts robotaxi rides", "Why This Fund Is Uber Bullish"),
    ("VRNS", "Varonis Systems", "Varonis moves to the cloud", "Verona's systems fail"),
    ("VRT", "Vertiv Holdings", "Vertiv orders surge", "Vertical farms close"),
    ("WDAY", "Workday", "Workday (WDAY:NASDAQ) added to a list", "The Eight-Hour Workday Turns 100"),
    ("WDC", "Western Digital", "Western Digital splits in two", "Western digital rules tighten"),
    ("WOLF", "Wolfspeed", "Wolfspeed leaves bankruptcy", "The WOLF of Wall Street"),
    ("XYZ", "Block", "Block, Inc. grows its profit", "Senators Move to Block a Merger"),
    ("ZM", "Zoom Communications", "Zoom Communications lifts its forecast", "Zoom In on These Five Charts"),
    ("ZS", "Zscaler", "Zscaler grows its billings", "Scalers of Everest"),
    ("GOOG", "Alphabet Class C", "Google opens a data centre", "Alphabet soup of new funds"),
]
SCANNED = [SimpleNamespace(symbol=symbol, company_name=name) for symbol, name, _, _ in CASES]
SCANNED += [SimpleNamespace(symbol=symbol, company_name=name.title()) for symbol, name in MESSAGE_NAMES.items()]
COMPANIES = companies_from(SCANNED)


def tagged(headline: str, summary: str = "", companies=COMPANIES) -> list[str]:
    return sorted(symbol for symbol, _, _ in map_news_to_tickers(headline, summary, "example.test", NOW, companies=companies))


def test_the_cases_cover_the_84_companies_outside_the_message_names():
    assert len({symbol for symbol, *_ in CASES}) == 84
    assert not MESSAGE_NAMES.keys() & {symbol for symbol, *_ in CASES}


@pytest.mark.parametrize(("symbol", "name", "story", "near_miss"), CASES)
def test_a_story_that_names_the_company_is_tagged_and_a_near_miss_is_not(symbol, name, story, near_miss):
    assert symbol in tagged(story)
    assert symbol not in tagged(near_miss)
    # Written as a ticker, every one of them counts.
    if symbol != "GOOG":
        assert symbol in tagged(f"Shares in focus (NASDAQ: {symbol})")


def test_the_words_of_everyday_headlines_name_nobody():
    for headline in ("Target Block Snap Gap", "ON AI NET TEAM PATH SHOP SPOT PINS COIN HOOD ARM APP", "Oracle Networks of the Ancient World"):
        assert tagged(headline) == []


@pytest.mark.parametrize(("headline", "symbol"), [
    ("2026 Tesla sales rise in China", "TSLA"), ("3 Tesla rivals to watch", "TSLA"), ("Top 10 Micron customers named", "MU"),
])
def test_a_number_before_a_name_is_not_a_measure(headline, symbol):
    assert symbol in tagged(headline)


def test_a_measure_is_still_not_a_company():
    assert tagged("Hospital buys a 7 Tesla scanner") == []
    assert tagged("5-Micron Filters Sell Out") == []


@pytest.mark.parametrize(("headline", "symbols"), [
    ("PLTR stock falls after results", ["PLTR"]),
    ("Snapchat adds a new tab", ["SNAP"]),
    ("Pure Storage changes its name", ["P"]),
    ("Dell Curry on his son's record", []),
    ("Cisco, Texas votes on a new water plant", []),
    ("Cisco and Dell plan servers", ["CSCO", "DELL"]),
])
def test_other_ways_a_headline_prints_a_name_or_only_seems_to(headline, symbols):
    assert tagged(headline) == symbols


def test_a_bare_ticker_counts_only_when_it_is_no_word_and_stands_alone():
    from workers.intelligence_worker.company_names import BARE_TICKERS

    assert BARE_TICKERS <= {symbol for symbol, *_ in CASES}
    for symbol in ("AI", "ON", "NET", "TEAM", "PATH", "S", "P", "SNAP", "COIN", "HOOD", "PTC", "MAR"):
        assert symbol not in BARE_TICKERS
        assert tagged(f"Shares {symbol} the move") == []
    assert tagged("The XPLTR index and pltr") == []


def test_the_company_finnhub_was_asked_about_is_not_enough():
    assert tagged("Three software names to watch", "Growth stocks fell on Tuesday.") == []


def test_a_law_firms_advert_is_not_news_about_the_company():
    assert tagged("INVESTOR ALERT: Class action filed against Fortinet, Inc. (NASDAQ: FTNT)") == []


def test_both_of_alphabets_shares_take_the_same_stories():
    assert tagged("Google opens a data centre") == ["GOOG", "GOOGL"]
    without = {symbol: names for symbol, names in COMPANIES.items() if symbol != "GOOG"}
    assert tagged("Google opens a data centre", companies=without) == ["GOOGL"]


def test_a_company_added_to_the_list_is_looked_for_with_no_change_here():
    added = companies_from([
        SimpleNamespace(symbol="LMT", company_name="Lockheed Martin Corporation"),
        SimpleNamespace(symbol="TGT", company_name="Target Corporation"),
        SimpleNamespace(symbol="GAP", company_name="Gap Inc."),
        SimpleNamespace(symbol="CAT", company_name="Caterpillar Inc."),
    ])
    assert tagged("Lockheed Martin wins an order", companies=added) == ["LMT"]
    assert tagged("Analysts Raise Price Target as Gap Narrows; Caterpillar Spotted", companies=added) == []
    assert tagged("Target Corporation and Gap Inc. report", companies=added) == ["GAP", "TGT"]


def test_a_name_two_companies_share_is_looked_for_by_neither():
    two = companies_from([SimpleNamespace(symbol="AAA", company_name="Liberty Media"), SimpleNamespace(symbol="BBB", company_name="Liberty Media")])
    assert tagged("Liberty Media sells a team", companies=two) == []


def test_the_message_names_are_todays_15_and_are_matched_exactly_as_before():
    listed = json.loads((Path(__file__).resolve().parents[1] / "contracts" / "message-news-names.json").read_text())
    assert sorted(listed) == ["AAPL", "ADBE", "AMD", "AMZN", "AVGO", "CRM", "CRWD", "DDOG", "GOOGL", "META", "MSFT", "NOW", "NVDA", "PANW", "SNOW"]
    assert not listed.keys() & COMPANIES.keys()
    for headline in [story for *_, story, _ in CASES] + [miss for *_, miss in CASES] + ["Nvidia and Micron rally", "NOW is up"]:
        before = [found for found in map_news_to_tickers(headline, "", "example.test", NOW)]
        after = [found for found in map_news_to_tickers(headline, "", "example.test", NOW, companies=COMPANIES) if found[0] in listed]
        assert after == before


class Saved:
    """A stand-in database that keeps what each table was given."""

    def __init__(self):
        self.rows: dict[str, list[dict]] = {}

    def table(self, name):
        def upsert(rows, **_):
            self.rows.setdefault(name, []).extend(rows)
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=rows))

        return SimpleNamespace(upsert=upsert)


def item(headline: str, source: str = "Example Wire"):
    return SimpleNamespace(headline=headline, summary="", source=source, source_domain="example.test", category="News", published_at=NOW, url="https://example.test/a")


def test_a_story_keeps_the_relevance_a_message_name_gives_it():
    saved = Saved()
    stories = [item("NVIDIA NVDA earnings beat as Micron slips")]
    alone = worker._score_news_items(stories)
    worker._persist_news_to_supabase(SimpleNamespace(enabled=True, client=saved), worker._score_news_items(stories, COMPANIES))
    assert [row["relevance"] for row in saved.rows["news_items"]] == [alone[0]["relevance"]]
    assert sorted(row["ticker"] for row in saved.rows["ticker_news_map"]) == ["MU", "NVDA"]


def test_the_count_is_of_stories_and_a_company_read_with_none_is_nought():
    saved = Saved()
    # The same story came back for two companies: it is one story.
    stories = [item("Micron earnings beat"), item("Micron earnings beat"), item("Google earnings beat")]
    worker._compute_and_persist_hype(SimpleNamespace(enabled=True, client=saved), stories, COMPANIES, ["MU", "GOOG", "OKTA"])
    assert {row["ticker"]: row["recent_count"] for row in saved.rows["hype_scores"]} == {"MU": 1, "GOOGL": 1, "OKTA": 0}


def test_names_cut_to_one_word_are_never_trusted_unchecked():
    names = names_of("NEW", "Advanced Technologies")
    assert names.alone == ("Advanced Technologies",) and names.beside == ("Advanced",)


def test_the_published_snapshot_holds_the_message_names_only(monkeypatch):
    sent = {}

    class Client(Saved):
        def rpc(self, name, args):
            sent[name] = args["batch"]
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=len(args["batch"])))

    class News:
        is_live = True

        def fetch_company_news(self, symbol, days=7):
            return [item("Cloudflare outage hits sites"), item("Nvidia ships a chip")]

    monkeypatch.setenv("ENABLE_NEWS_TAG_SNAPSHOT", "true")
    monkeypatch.setattr(worker, "create_news_provider", News)
    tickers = [SimpleNamespace(symbol="NET", company_name="Cloudflare")]
    worker.run_intelligence_worker(None, SimpleNamespace(enabled=True, client=Client(), load_active_tickers=lambda: tickers))
    assert [(row["headline"], row["tickers"]) for row in sent["publish_news_tag_snapshot"]] == [("Nvidia ships a chip", ["NVDA"])]
