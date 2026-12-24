"""The free evening briefing end to end on the runner's side: feeds in, pages opened by the job,
one checked item per page, one signed publish - or a plain reason why not. The writing step and
its guard are tested in test_free_briefing.py; the app's own re-check in the publish route's tests."""
from __future__ import annotations

import json
import logging
import time
from datetime import date, datetime, timedelta, timezone

import pytest

import workers.stock_scanner.free_evening_briefing as feb
import workers.stock_scanner.open_model as om
from workers.scout.providers import ScoutItem
from workers.scout.sources import ScoutSource
from workers.stock_scanner.app_client import AppError, RecentBriefings
from workers.stock_scanner.briefing_guard import BriefingItem, Source
from workers.stock_scanner.free_briefing import ItemOutcome
from workers.stock_scanner.open_model import Completion
from workers.stock_scanner.page_text import PageText, extract_text

NOW = datetime(2026, 11, 19, 9, 25, tzinfo=timezone.utc)  # 20:25 in Sydney, 19 Nov
CHAIN = om.parse_chain("local:gemma-4-e4b-qat")


def source(sid="rss-a", niches=("semiconductors",), name="Example Wire") -> ScoutSource:
    return ScoutSource(id=sid, kind="rss", name=name, target=f"https://{sid}.example/feed", niches=tuple(niches), why="", access="open", cadence="daily")


def entry(title, url, *, hours_old=3.0, summary="", tz=True) -> ScoutItem:
    published = NOW - timedelta(hours=hours_old)
    return ScoutItem(id=url, source_id="x", source_kind="rss", url=url, title=title, summary=summary, published_at=published if tz else published.replace(tzinfo=None))


def page(url, text=None) -> PageText:
    return PageText(final_url=url, title="A title", text=text or ("Nvidia said it would build a data centre in Sydney with 3 partners. " * 12))


def item(headline="Nvidia data centre", url="https://news.example/a") -> BriefingItem:
    return BriefingItem(
        headline=headline,
        theme="agi-infrastructure",
        listed=True,
        what_happened="Nvidia said it would build a data centre in Sydney with 3 partners.",
        why_it_matters="It adds capacity in Australia.",
        risks="Timing and approvals were not given.",
        sources=(Source("Example Wire", url),),
        exchange="NASDAQ",
        ticker="NVDA",
        lyra_symbols=("NVDA",),
        lead="Nvidia plans a Sydney data centre with 3 partners.",
    )


def kept(article, chain, **_kwargs):
    """A stand-in for write_item: keeps every page, and records the covered set it was handed."""
    kept.calls.append((article, _kwargs.get("covered")))
    return ItemOutcome(item(url=article.final_url), "kept", completion=Completion(text="{}", target=chain[0])), [(chain[0].spec, "kept")]


# --- ranking -------------------------------------------------------------------------------------


def test_reader_today_is_the_sydney_date():
    assert feb.reader_today(NOW) == date(2026, 11, 19)
    assert feb.reader_today(datetime(2026, 11, 19, 13, 30, tzinfo=timezone.utc)) == date(2026, 11, 20), "00:30 in Sydney is the next day"


def test_only_open_rss_feeds_are_read():
    feeds = [source("rss-a"), ScoutSource("api-b", "api", "B", "x", (), "", "open", "d"), ScoutSource("rss-c", "rss", "C", "x", (), "", "env:KEY", "d")]
    assert [s.id for s in feb.open_feeds(feeds)] == ["rss-a"]
    assert len(feb.open_feeds()) >= 30, "the registry's open feeds"


def test_score_prefers_fresh_news_on_a_theme_naming_a_scanned_company():
    fresh_named = feb.score_entry(source(), entry("Nvidia unveils a new GPU for inference", "https://a.example/1"), now=NOW)
    old_plain = feb.score_entry(source(niches=("broad",)), entry("A quiet week in gadgets", "https://a.example/2", hours_old=100), now=NOW)
    assert fresh_named is not None and old_plain is not None and fresh_named[0] > old_plain[0]
    assert set(fresh_named[1]) == {"fresh", "specialist", "theme", "universe"}
    assert feb.score_entry(source(), entry("Too old", "https://a.example/3", hours_old=24 * 8), now=NOW) is None
    assert feb.score_entry(source(), entry("No link", ""), now=NOW) is None


def test_naive_and_aware_feed_dates_rank_together():
    entries = [(source(), entry("Nvidia chip news one", "https://a.example/1", tz=False)), (source("rss-b"), entry("Nvidia chip news two", "https://b.example/2"))]
    ranked = feb.rank_candidates(entries, now=NOW, covered=set(), max_pages=5)
    assert {candidate.url for candidate in ranked} == {"https://a.example/1", "https://b.example/2"}


def test_ranking_drops_what_a_recent_briefing_cited_repeats_and_caps_each_feed():
    busy = source("rss-busy")
    entries = [(busy, entry(f"Nvidia chip story {i}", f"https://busy.example/{i}")) for i in range(5)]
    entries += [(source("rss-b"), entry("Nvidia chip story again", "https://busy.example/0?utm_source=feed"))]  # the same story, tracking stripped
    entries += [(source("rss-c"), entry("Nvidia GPU deal covered last week", "https://c.example/covered"))]
    ranked = feb.rank_candidates(entries, now=NOW, covered={"https://c.example/covered"}, max_pages=10)
    urls = [candidate.url for candidate in ranked]
    assert "https://c.example/covered" not in urls
    assert sum(1 for url in urls if url.startswith("https://busy.example/")) == feb.PER_SOURCE_CAP
    assert len(feb.rank_candidates(entries, now=NOW, covered=set(), max_pages=1)) == 1


def test_a_dead_feed_counts_as_failed_and_prints_nothing(caplog):
    caplog.set_level(logging.DEBUG)

    def fetch(src):
        if src.id == "rss-dead":
            raise RuntimeError("https://rss-dead.example/feed refused")
        return [entry("Nvidia chip news", f"https://{src.id}.example/1")]

    tally = feb.Tally()
    got = feb.fetch_feeds([source("rss-a"), source("rss-dead")], fetch=fetch, tally=tally)
    assert len(got) == 1 and (tally.feeds, tally.feeds_failed, tally.entries) == (2, 1, 1)
    assert "rss-dead.example" not in caplog.text


# --- writing -------------------------------------------------------------------------------------


def _candidates(n, *, base="https://news.example/"):
    return [feb.Candidate(entry(f"Story {i}", f"{base}{i}"), source(), 5.0, ("fresh",)) for i in range(n)]


def test_items_are_written_from_pages_the_job_opened_until_the_briefing_is_full():
    kept.calls = []
    tally = feb.Tally()
    opened = []

    def get_page(url):
        opened.append(url)
        return None if url.endswith("/1") else page(url)

    written = feb.write_items(_candidates(6), CHAIN, covered=set(), universe=["NVDA"], max_items=3, deadline=1e12, tally=tally, get_page=get_page, write=kept)
    assert len(written) == 3 and tally.opened == 3 and tally.not_opened == 1, "page 1 would not open and is dropped, never replaced"
    assert opened == [f"https://news.example/{i}" for i in range(4)]
    assert written[0].grounding.startswith("A title\n\nNvidia said"), "the grounding is exactly what the model was shown"
    assert written[0].writer is not None and written[0].writer.spec == "local:gemma-4-e4b-qat"


def test_the_same_story_reached_twice_is_written_once_and_each_page_counts_what_came_before():
    kept.calls = []
    tally = feb.Tally()
    same = "https://news.example/the-story"
    feb.write_items(_candidates(3), CHAIN, covered={"https://old.example/x"}, universe=[], max_items=5, deadline=1e12, tally=tally, get_page=lambda url: page(same), write=kept)
    assert tally.outcomes["kept"] == 1 and tally.outcomes["duplicate"] == 2
    (_article, covered), = kept.calls
    assert covered == {"old.example/x"}, "what came before, in the one spelling the guard compares"


def test_the_deadline_stops_opening_pages_and_keeps_what_was_written():
    kept.calls = []
    ticks = iter([0, 10, 20, 9999, 9999])
    written = feb.write_items(_candidates(5), CHAIN, covered=set(), universe=[], max_items=6, deadline=100, tally=feb.Tally(), get_page=page, write=kept, clock=lambda: next(ticks))
    assert len(written) == 3


def test_removed_and_skipped_pages_are_counted_with_their_reasons():
    def removed(article, chain, **_):
        return ItemOutcome(None, "removed", ("figure not in source: 3", "advice: directive")), [(chain[0].spec, "removed")]

    tally = feb.Tally()
    written = feb.write_items(_candidates(2), CHAIN, covered=set(), universe=[], max_items=5, deadline=1e12, tally=tally, get_page=page, write=removed)
    assert written == [] and tally.removed == 2
    assert dict(tally.reasons) == {"figure not in source": 2, "advice": 2}


# --- the body ------------------------------------------------------------------------------------


def test_the_body_carries_each_item_with_the_text_its_model_was_shown_and_the_evenings_fun_fact():
    tally = feb.Tally(feeds=36, feeds_failed=2, opened=8, candidates=14)
    tally.outcomes["removed"] = 3
    written = [feb.Written(item(), "A title\n\nthe page", CHAIN[0])]
    body = feb.compose_briefing(date(2026, 11, 19), written, tally, rehearsal=True, replace=False)
    assert body["kind"] == "briefing" and body["date"] == "2026-11-19"
    assert body["items"][0]["grounding"] == "A title\n\nthe page" and body["items"][0]["ticker"] == "NVDA"
    assert body["writer"] == {"provider": "local", "model": "gemma-4-e4b-qat"}
    assert (body["removed"], body["pagesOpened"], body["candidates"], body["feeds"]) == (3, 8, 14, 34)
    assert body["funFact"] and set(body["funFact"]) == {"id", "text", "source", "url"} and body["funFact"]["url"].startswith("https://")
    assert body["rehearsal"] is True and body["replace"] is False
    json.dumps(body)  # serialisable as sent


def test_the_writer_named_is_the_one_that_wrote_most_items():
    groq = om.parse_chain("groq:openai/gpt-oss-120b")[0]
    written = [feb.Written(item(), "g", groq), feb.Written(item(), "g", CHAIN[0]), feb.Written(item(), "g", groq)]
    assert feb.main_writer(written) == {"provider": "groq", "model": "openai/gpt-oss-120b"}
    assert feb.main_writer([]) is None


# --- main ----------------------------------------------------------------------------------------


class Published:
    def __init__(self, answer=None, error=None):
        self.answer, self.error, self.calls = answer or {"ok": True, "date": "2026-11-19", "items": 2, "dropped": 0, "stored": True}, error, []

    def __call__(self, base_url, secret, body):
        self.calls.append((base_url, secret, body))
        if self.error:
            raise self.error
        return self.answer


def _main(monkeypatch, *, held=None, recent_error=None, feeds=None, publish=None, write=kept, env=None):
    for name in (
        "LYRA_APP_URL",
        "UPDATES_PUBLISH_SECRET",
        "OPEN_MODEL_CHAIN",
        "FREE_BRIEFING_SHADOW",
        "FREE_BRIEFING_REHEARSAL",
        "FREE_BRIEFING_REPLACE",
        "FREE_BRIEFING_CHECK",
        "FREE_BRIEFING_MAX_ITEMS",
        "GITHUB_OUTPUT",
        "GITHUB_STEP_SUMMARY",
    ):
        monkeypatch.delenv(name, raising=False)
    for name, value in (env or {}).items():
        monkeypatch.setenv(name, value)
    asked = []

    def recent(base_url, day):
        asked.append((base_url, day))
        if recent_error:
            raise recent_error
        return held or RecentBriefings(published=False, covered=("https://c.example/covered",), headlines=(), latest="2026-11-18")

    publish = publish or Published()
    kept.calls = []
    feed_list = feeds if feeds is not None else [source("rss-a"), source("rss-b")]
    code = feb.main(
        now=NOW,
        recent=recent,
        feeds=lambda: feed_list,
        fetch_feed=lambda src: [entry("Nvidia GPU news", f"https://{src.id}.example/1"), entry("Nvidia GPU deal covered", "https://c.example/covered")],
        get_page=page,
        write=write,
        publish_fn=publish,
    )
    return code, asked, publish


def test_main_publishes_tonights_briefing_once_with_lyras_own_model_by_default(monkeypatch, caplog):
    caplog.set_level(logging.INFO)
    code, asked, published = _main(monkeypatch, env={"UPDATES_PUBLISH_SECRET": "s" * 40})
    assert code == 0 and asked == [(feb.DEFAULT_APP_URL, "2026-11-19")]
    ((base_url, secret, body),) = published.calls
    assert (base_url, secret) == (feb.DEFAULT_APP_URL, "s" * 40)
    assert body["date"] == "2026-11-19" and len(body["items"]) == 2
    assert all(i["sources"][0]["url"] != "https://c.example/covered" for i in body["items"]), "a page a recent briefing cited is never opened again"
    assert body["writer"] == {"provider": "local", "model": "gemma-4-e4b-qat"}
    for secret_or_text in ("s" * 40, "https://", "Nvidia said", "data centre"):
        assert secret_or_text not in caplog.text, "the log is public: counts and reasons only"


def test_no_checked_item_leaves_the_evening_open_for_a_later_attempt(monkeypatch):
    def rejected(article, chain, **_):
        return ItemOutcome(None, "removed", ("figure not in source",)), [(chain[0].spec, "removed")]

    code, _asked, published = _main(monkeypatch, env={"UPDATES_PUBLISH_SECRET": "s" * 40}, write=rejected)
    assert code == 1
    assert published.calls == []


def test_app_dropping_every_item_reports_an_unpublished_evening(monkeypatch):
    published = Published(answer={"ok": True, "date": "2026-11-19", "items": 0, "dropped": 2, "stored": False})
    code, _asked, published = _main(monkeypatch, env={"UPDATES_PUBLISH_SECRET": "s" * 40}, publish=published)
    assert code == 1
    assert len(published.calls) == 1
    already = Published(answer={"ok": True, "date": "2026-11-19", "already": True})
    code, _asked, _published = _main(monkeypatch, env={"UPDATES_PUBLISH_SECRET": "s" * 40}, publish=already)
    assert code == 0


def test_main_does_nothing_when_tonight_has_its_briefing_unless_rehearsing_or_replacing(monkeypatch):
    done = RecentBriefings(published=True, covered=(), headlines=(), latest="2026-11-19")
    code, _asked, published = _main(monkeypatch, held=done, env={"UPDATES_PUBLISH_SECRET": "s" * 40})
    assert code == 0 and published.calls == []
    code, _asked, published = _main(monkeypatch, held=done, env={"UPDATES_PUBLISH_SECRET": "s" * 40, "FREE_BRIEFING_REHEARSAL": "1"})
    assert code == 0 and published.calls[0][2]["rehearsal"] is True
    code, _asked, published = _main(monkeypatch, held=done, env={"UPDATES_PUBLISH_SECRET": "s" * 40, "FREE_BRIEFING_REPLACE": "1"})
    assert code == 0 and published.calls[0][2]["replace"] is True


def test_check_mode_tells_the_workflow_whether_tonight_is_owed_and_writes_nothing(monkeypatch, tmp_path):
    output = tmp_path / "out"
    code, _asked, published = _main(monkeypatch, env={"UPDATES_PUBLISH_SECRET": "s" * 40, "FREE_BRIEFING_CHECK": "1", "GITHUB_OUTPUT": str(output)})
    assert code == 0 and published.calls == [] and kept.calls == []
    assert output.read_text(encoding="utf-8") == "needed=true\ndate=2026-11-19\n"
    output.write_text("", encoding="utf-8")
    done = RecentBriefings(published=True, covered=(), headlines=(), latest="2026-11-19")
    _main(monkeypatch, held=done, env={"UPDATES_PUBLISH_SECRET": "s" * 40, "FREE_BRIEFING_CHECK": "1", "GITHUB_OUTPUT": str(output)})
    assert output.read_text(encoding="utf-8") == "needed=false\ndate=2026-11-19\n"


def test_main_refuses_to_run_without_the_publish_secret(monkeypatch):
    code, asked, published = _main(monkeypatch, env={})
    assert code == 2 and asked == [] and published.calls == []


@pytest.mark.parametrize("failure", ["recent", "publish", "no_feeds"])
def test_main_fails_with_a_reason_when_the_app_or_the_feeds_give_nothing(monkeypatch, caplog, failure):
    caplog.set_level(logging.ERROR)
    env = {"UPDATES_PUBLISH_SECRET": "s" * 40}
    if failure == "recent":
        code, _asked, published = _main(monkeypatch, recent_error=AppError("not_configured", 503), env=env)
        assert code == 1 and published.calls == [] and "not_configured" in caplog.text
    elif failure == "publish":
        code, _asked, published = _main(monkeypatch, publish=Published(error=AppError("signature_stale", 401)), env=env)
        assert code == 1 and len(published.calls) == 1 and "signature_stale" in caplog.text
    else:
        code, _asked, published = _main(monkeypatch, feeds=[], env=env)
        assert code == 1 and published.calls == [] and "no page worth opening" in caplog.text


# --- free models only ----------------------------------------------------------------------------


def test_the_chain_keeps_free_providers_only():
    chain = om.parse_chain("openrouter:anthropic/claude-opus-4,groq:openai/gpt-oss-120b,cloudflare:@cf/google/gemma-4-26b-a4b-it,local:gemma-4-e4b-qat")
    free, left_out = feb.free_only(chain)
    assert [target.provider.name for target in free] == ["groq", "cloudflare", "local"] and left_out == 1
    assert "openrouter" not in feb.FREE_PROVIDERS, "OpenRouter also resells paid closed models"
    assert set(feb.FREE_PROVIDERS) == {"local", "groq", "cloudflare"}


@pytest.mark.parametrize(
    ("chain_env", "expected"),
    [
        ("openrouter:anthropic/claude-opus-4,groq:openai/gpt-oss-120b", ["groq:openai/gpt-oss-120b"]),
        ("openrouter:openai/gpt-5", ["local:gemma-4-e4b-qat"]),  # nothing free named: Lyra's own model
    ],
)
def test_a_paid_route_named_in_the_chain_is_never_asked(monkeypatch, chain_env, expected):
    asked_with = []

    def recording(article, chain, **kwargs):
        asked_with.append([target.spec for target in chain])
        return kept(article, chain, **kwargs)

    code, _asked, _published = _main(monkeypatch, write=recording, env={"UPDATES_PUBLISH_SECRET": "s" * 40, "OPEN_MODEL_CHAIN": chain_env, "OPENROUTER_API_KEY": "or-key"})
    assert code == 0 and asked_with and all(specs == expected for specs in asked_with)


def test_the_free_briefing_loads_no_paid_client():
    """The job, its writer and the generation record import no Anthropic or OpenAI client. A fresh
    interpreter, because another test in this run may already have imported one."""
    import subprocess
    import sys

    probe = (
        "import sys\n"
        "import workers.stock_scanner.free_evening_briefing, workers.stock_scanner.free_briefing, workers.stock_scanner.generation_record\n"
        "print(sorted(name for name in ('anthropic', 'openai') if name in sys.modules))\n"
    )
    result = subprocess.run([sys.executable, "-c", probe], capture_output=True, text=True, check=True, timeout=120)
    assert result.stdout.strip() == "[]"


# --- shadow --------------------------------------------------------------------------------------


def _shadow_env(tmp_path, **extra):
    return {"FREE_BRIEFING_SHADOW": "1", "GITHUB_STEP_SUMMARY": str(tmp_path / "summary.md"), **extra}


def test_shadow_writes_the_evening_publishes_nothing_and_reports_the_guard_in_the_summary(monkeypatch, tmp_path, caplog):
    caplog.set_level(logging.INFO)
    code, asked, published = _main(monkeypatch, env=_shadow_env(tmp_path))
    assert code == 0 and published.calls == [], "a shadow never calls the publish route"
    assert asked == [(feb.DEFAULT_APP_URL, "2026-11-19")], "the app is asked only what recent briefings cited"
    assert len(kept.calls) == 2, "the whole evening is written"
    summary = (tmp_path / "summary.md").read_text(encoding="utf-8")
    assert "## Free briefing shadow run - 2026-11-19 (Sydney date)" in summary
    assert "Nothing was published and nothing was sent." in summary
    assert "**Guard pass rate: 100%** (2 of the 2 items a model wrote)" in summary
    assert "| Every figure is printed in its own source | 2 | 0 |" in summary
    assert "| No advice | 2 | 0 |" in summary
    assert "| `local:gemma-4-e4b-qat` | 2 |" in summary
    assert "read, 1 recent sources left out by the repeat check" in summary
    for public in (summary, caplog.text):
        for content in ("https://", "Nvidia said", "data centre", "Nvidia GPU", "c.example"):
            assert content not in public, "the summary and the log are public: counts, check names and model names only"
    assert "shadow for 2026-11-19: judged=2 kept=2 removed=0 skipped=0 opened=2 - nothing published, nothing sent" in caplog.text


def test_shadow_counts_each_check_each_outcome_and_each_model(monkeypatch, tmp_path):
    groq = om.parse_chain("groq:openai/gpt-oss-120b")[0]
    outcomes = iter(
        [
            ItemOutcome(None, "removed", ("figure not in source: 2 figure(s) absent", "advice: directive"), Completion(text="{}", target=groq)),
            ItemOutcome(None, "removed", ("figure not in source: 1 figure(s) absent", "ticker not in source: the page does not print this ticker"), Completion(text="{}", target=CHAIN[0])),
            ItemOutcome(None, "skipped", (), Completion(text="{}", target=CHAIN[0])),
            ItemOutcome(None, "rate_limited", (), Completion(text=None, target=groq, reason="rate_limited")),
        ]
    )
    pages = iter(range(100))

    def mixed(article, chain, **_):
        return next(outcomes), []

    def fetch_feed(src):
        return [entry("Nvidia GPU news", f"https://{src.id}.example/{next(pages)}"), entry("Nvidia GPU chip deal", f"https://{src.id}.example/{next(pages)}")]

    for name in ("LYRA_APP_URL", "UPDATES_PUBLISH_SECRET", "OPEN_MODEL_CHAIN", "FREE_BRIEFING_REHEARSAL", "FREE_BRIEFING_REPLACE", "FREE_BRIEFING_CHECK", "GITHUB_OUTPUT"):
        monkeypatch.delenv(name, raising=False)
    for name, value in _shadow_env(tmp_path).items():
        monkeypatch.setenv(name, value)
    published = Published()
    code = feb.main(
        now=NOW,
        recent=lambda base_url, day: RecentBriefings(published=False, covered=(), headlines=(), latest=None),
        feeds=lambda: [source("rss-a"), source("rss-b")],
        fetch_feed=fetch_feed,
        get_page=page,
        write=mixed,
        publish_fn=published,
    )
    assert code == 0 and published.calls == []
    summary = (tmp_path / "summary.md").read_text(encoding="utf-8")
    assert "**Guard pass rate: 0%** (0 of the 2 items a model wrote)" in summary
    assert "| Every figure is printed in its own source | 0 | 2 |" in summary
    assert "| Its ticker is printed on the source page | 1 | 1 |" in summary
    assert "| No advice | 1 | 1 |" in summary
    assert "| Pages a model skipped as not an item | 1 |" in summary
    assert "| Pages with no answer from any model | 1 (rate_limited 1) |" in summary
    assert "| `local:gemma-4-e4b-qat` | 2 |" in summary and "| `groq:openai/gpt-oss-120b` | 1 |" in summary


def test_shadow_ignores_the_secret_rehearsal_and_replace_and_writes_even_a_published_evening(monkeypatch, tmp_path):
    done = RecentBriefings(published=True, covered=(), headlines=(), latest="2026-11-19")
    env = _shadow_env(tmp_path, UPDATES_PUBLISH_SECRET="s" * 40, FREE_BRIEFING_REHEARSAL="1", FREE_BRIEFING_REPLACE="1")
    code, _asked, published = _main(monkeypatch, held=done, env=env)
    # No recent sources to avoid, so the feed's third page is opened too.
    assert code == 0 and published.calls == [] and len(kept.calls) == 3


def test_shadow_runs_when_the_app_cannot_say_what_it_holds(monkeypatch, tmp_path):
    code, _asked, published = _main(monkeypatch, recent_error=AppError("unparsable", 402), env=_shadow_env(tmp_path))
    # With nothing to avoid, the page a recent briefing cited is opened as well.
    assert code == 0 and published.calls == [] and len(kept.calls) == 3
    summary = (tmp_path / "summary.md").read_text(encoding="utf-8")
    assert "not read (unparsable, status 402), so the repeat check ran with no recent sources" in summary


def test_shadow_check_says_needed_without_asking_the_app(monkeypatch, tmp_path):
    output = tmp_path / "out"
    code, asked, published = _main(monkeypatch, env=_shadow_env(tmp_path, FREE_BRIEFING_CHECK="1", GITHUB_OUTPUT=str(output)))
    assert code == 0 and asked == [] and published.calls == [] and kept.calls == []
    assert output.read_text(encoding="utf-8") == "needed=true\ndate=2026-11-19\n"


def test_a_shadow_night_with_nothing_to_open_is_a_result_not_a_failure(monkeypatch, tmp_path):
    code, _asked, published = _main(monkeypatch, feeds=[], env=_shadow_env(tmp_path))
    assert code == 0 and published.calls == []
    summary = (tmp_path / "summary.md").read_text(encoding="utf-8")
    assert "**Guard pass rate: no item reached the guard tonight**" in summary
    assert "| Pages chosen to open | 0 |" in summary and "| (none) | 0 |" in summary


@pytest.mark.parametrize("where", ["window title", "og:title", "feed title"])
def test_a_title_is_one_short_line_wherever_it_came_from(where):
    """However long the title a site or a feed sends, reading the article stays quick."""
    long_title = "Lumen Foundry" + "\n" * 8_000 + "raises $1.2 billion " + "again " * 200
    head = {"window title": f"<title>{long_title}</title>", "og:title": f'<meta property="og:title" content="{long_title}">', "feed title": "<title>\n\n</title>"}[where]
    title, text = extract_text(f"<html><head>{head}</head><body><p>Lumen Foundry announced a Series D today.</p></body></html>")
    candidate = feb.Candidate(entry(long_title, "https://news.example/1"), source(), 5.0, ("fresh",))
    started = time.perf_counter()
    article = feb.article_from_page(candidate, PageText("https://news.example/1", title, text))
    shown = article.shown
    assert time.perf_counter() - started < 1
    assert article.title.startswith("Lumen Foundry raises $1.2 billion again") and len(article.title) <= 300 and "\n" not in article.title
    assert shown == f"{article.title}\n\nLumen Foundry announced a Series D today."
    assert article.shown is shown, "screened once, however often it is read"
