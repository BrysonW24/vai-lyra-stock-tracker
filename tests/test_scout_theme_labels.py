"""A story is filed under a theme by whole names and phrases, never by an everyday word."""

import json
from types import SimpleNamespace

import pytest

from tests.test_scout_worker import FakeLiveRepo, item
from workers.scout import main as scout_main
from workers.scout.attach import GENERATED, LABEL_RULE, attach, why
from workers.scout.theme_phrases import BROAD_COMPANIES, THEME_PHRASES


def test_every_theme_has_phrases_and_no_phrase_list_is_left_over():
    themes = {t["slug"] for t in json.loads((GENERATED / "themes.json").read_text())}
    assert set(THEME_PHRASES) == themes
    assert all(THEME_PHRASES.values())


def test_every_broad_company_is_on_the_map():
    symbols = {c["symbol"] for c in json.loads((GENERATED / "theme-companies.json").read_text())}
    assert BROAD_COMPANIES <= symbols


@pytest.mark.parametrize(
    "headline",
    [
        "Casino operator prices public offering of stock to raise capital",
        "American plant closes as steel company cuts space and power costs",
        "Carmaker buys sensor fusion software",  # fusion of data, not of atoms
        "New laptop from Microsoft gets a brighter screen",  # a company far wider than its theme
        "Shareholder Alert: class action filed against Rocket Lab investors",
    ],
)
def test_everyday_words_and_adverts_file_nothing_under_a_theme(headline):
    assert attach(headline, "").matched_themes == ()


@pytest.mark.parametrize(
    ("headline", "theme"),
    [
        ("Tokamak passes first plasma test", "fusion-energy"),
        ("Rare-earth magnets run short", "critical-minerals"),
        ("Regulator clears two small modular reactors", "nuclear-uranium"),
        ("Utilities race to build substations", "power-grid"),
        ("Rocket Lab delays its next launch", "space-economy"),
    ],
)
def test_a_real_phrase_in_the_headline_is_enough(headline, theme):
    assert theme in attach(headline, "").matched_themes


def test_rare_earths_belong_to_one_theme():
    assert attach("Rare earths prices climb", "").matched_themes == ("critical-minerals",)


def test_a_summary_must_say_so_twice():
    headline = "Regional firm reports a good year"
    assert attach(headline, "It also sells parts to a uranium miner.").unmapped
    assert "nuclear-uranium" in attach(headline, "It enriches uranium into nuclear fuel.").matched_themes


def test_a_link_address_is_not_what_the_story_says():
    assert attach("Local bakery wins", '<a href="https://example.com/uranium/nuclear-fuel">Read more</a>').unmapped


def test_why_names_the_words_that_did_it():
    assert why("Tokamak passes first plasma test", "")["fusion-energy"] == ("tokamak",)


def test_a_story_with_no_label_can_still_touch_the_map():
    """The ideas board looks for a missing theme only in stories that touch nothing at all."""
    mentions = attach("Fusion cooking wins over the city", "")
    assert mentions.unmapped and not mentions.uncovered
    assert attach("Local bakery wins pie contest", "The crust was praised by judges.").uncovered


def test_a_night_is_stored_with_the_rule_that_counted_it(monkeypatch):
    story = item("Tokamak passes first plasma test", source_id="live-src")
    monkeypatch.setattr(scout_main, "active_sources", lambda registry=None: [SimpleNamespace(id="live-src")])
    monkeypatch.setattr(scout_main, "fetch_source", lambda source: [story])
    monkeypatch.setattr(scout_main, "_persist_items", lambda repo, items, attachments: len(items))
    monkeypatch.setattr(scout_main, "_prune_old_items", lambda repo: 0)
    monkeypatch.setattr(scout_main, "_load_recent_unmapped", lambda repo, days=14: [])
    stored: list[dict] = []
    monkeypatch.setattr(scout_main, "_record_run", lambda repo, summary, counts, beats: stored.append(counts))
    scout_main.run_scout_worker(object(), FakeLiveRepo())
    assert stored == [{"rule": LABEL_RULE, "fusion-energy": 1}]
