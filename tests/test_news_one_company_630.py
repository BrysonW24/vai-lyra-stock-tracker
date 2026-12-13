"""Row 630: a story about one company is filed under that company only, never under every scanned name."""

from datetime import datetime, timezone

from workers.intelligence_worker.relevance_engine import map_news_to_tickers, mentions_company

NOW = datetime.now(timezone.utc)


def test_a_story_about_one_company_maps_to_that_company_only():
    matches = map_news_to_tickers("Nvidia unveils new data centre chip", "NVIDIA said the part ships next quarter.", "reuters.com", NOW)
    assert [ticker for ticker, _, _ in matches] == ["NVDA"]


def test_a_story_about_an_unscanned_company_maps_to_no_scanned_name():
    matches = map_news_to_tickers(
        "Johnson Outdoors reports fourth-quarter earnings",
        "The maker of fishing and camping gear posted revenue of $120 million.",
        "globenewswire.com",
        NOW,
    )
    assert matches == []


def test_ordinary_words_that_are_also_tickers_do_not_count():
    matches = map_news_to_tickers("Snow now expected to slow shipping", "Retailers say the meta trend is caution.", "apnews.com", NOW)
    assert matches == []


def test_two_named_companies_map_to_both_and_no_others():
    matches = map_news_to_tickers("Snowflake and Datadog partner on monitoring", "The two firms announced an integration.", "forbes.com", NOW)
    assert sorted(ticker for ticker, _, _ in matches) == ["DDOG", "SNOW"]


def test_a_name_inside_another_word_does_not_count():
    assert not mentions_company("Pineapple prices rise", "AAPL", "APPLE")
    assert mentions_company("ServiceNow raises guidance", "NOW", "SERVICENOW")
    assert mentions_company("Shares of $NVDA rose", "NVDA", "NVIDIA")


def test_a_company_named_as_a_name_still_counts_when_its_name_is_also_a_word():
    matches = map_news_to_tickers("Meta cuts prices on its headsets", "The company said demand was slower.", "reuters.com", NOW)
    assert [ticker for ticker, _, _ in matches] == ["META"]


def test_company_names_written_as_ordinary_words_do_not_count():
    assert not mentions_company("Shoppers paid more for apple juice", "AAPL", "APPLE")
    assert not mentions_company("Rain returns to the amazon basin", "AMZN", "AMAZON")
    assert mentions_company("Amazon opens a new warehouse", "AMZN", "AMAZON")
    assert mentions_company("PALO ALTO NETWORKS beats estimates", "PANW", "PALO ALTO")
