"""The evening briefing asks Groq first and hands Lyra's own model only the pages Groq could not answer.

FREE_BRIEFING_PASS=hosted writes what the hosted writers can and, when pages were set aside, keeps
them in a file on the runner and says `local_needed`; FREE_BRIEFING_PASS=local finishes from that
file on Lyra's own model alone, then publishes and scores the evening.
"""
from __future__ import annotations

import json
import logging
import time
from datetime import date, datetime, timedelta, timezone

import pytest

import workers.stock_scanner.free_evening_briefing as feb
from workers.scout.providers import ScoutItem
from workers.scout.sources import ScoutSource
from workers.stock_scanner.app_client import RecentBriefings
from workers.stock_scanner.briefing_guard import BriefingItem, Source
from workers.stock_scanner.free_briefing import Article, ItemOutcome
from workers.stock_scanner.open_model import Completion, parse_chain
from workers.stock_scanner.page_text import PageText

NOW = datetime(2026, 11, 19, 9, 25, tzinfo=timezone.utc)  # 20:25 in Sydney, 19 Nov
TODAY = date(2026, 11, 19)
WORKFLOW_CHAIN = "groq:openai/gpt-oss-120b,local:gemma-4-e4b-qat"
SECRET = "s" * 40
PAGE_TEXT = "Nvidia said it would build a data centre in Sydney with 3 partners. " * 12


def source(sid: str) -> ScoutSource:
    return ScoutSource(id=sid, kind="rss", name=f"{sid} wire", target=f"https://{sid}.example/feed", niches=("semiconductors",), why="", access="open", cadence="daily")


def entry(title: str, url: str) -> ScoutItem:
    return ScoutItem(id=url, source_id="x", source_kind="rss", url=url, title=title, summary="", published_at=NOW - timedelta(hours=3))


def item(url: str) -> BriefingItem:
    return BriefingItem(
        headline="Nvidia data centre",
        theme="agi-infrastructure",
        listed=True,
        what_happened="Nvidia said it would build a data centre in Sydney with 3 partners.",
        why_it_matters="It adds capacity in Australia for local customers.",
        risks="Timing and approvals were not given by the company.",
        sources=(Source("Example Wire", url),),
        exchange="NASDAQ",
        ticker="NVDA",
        lyra_symbols=("NVDA",),
        lead="Nvidia plans a Sydney data centre with 3 partners.",
    )


class Writer:
    """A stand-in for write_item. Groq fails on the pages named in `groq_fails`; Lyra's model keeps
    every page. Records which chain was asked for which page."""

    def __init__(self, groq_fails: set[str] = frozenset()):
        self.groq_fails = groq_fails
        self.asked: list[tuple[str, list[str]]] = []

    def __call__(self, article, chain, **_kwargs):
        specs = [target.spec for target in chain]
        self.asked.append((article.final_url, specs))
        target = chain[0]
        if target.provider.name == "groq" and any(article.final_url.startswith(prefix) for prefix in self.groq_fails):
            return ItemOutcome(None, "rate_limited", completion=Completion(text=None, target=target, reason="rate_limited")), [(target.spec, "rate_limited")]
        return ItemOutcome(item(article.final_url), "kept", completion=Completion(text="{}", target=target)), [(target.spec, "kept")]


class Run:
    def __init__(self, monkeypatch, tmp_path, *, env, writer, max_items: int | None = None):
        self.output = tmp_path / "output"
        self.summary = tmp_path / "summary.md"
        self.state = tmp_path / "state.json"
        self.published: list[dict] = []
        for name in ("LYRA_APP_URL", "OPEN_MODEL_CHAIN", "FREE_BRIEFING_SHADOW", "FREE_BRIEFING_REHEARSAL", "FREE_BRIEFING_REPLACE", "FREE_BRIEFING_CHECK", "FREE_BRIEFING_MAX_ITEMS", "FREE_BRIEFING_PASS"):
            monkeypatch.delenv(name, raising=False)
        monkeypatch.setenv("UPDATES_PUBLISH_SECRET", SECRET)
        monkeypatch.setenv("OPEN_MODEL_CHAIN", WORKFLOW_CHAIN)
        monkeypatch.setenv("GITHUB_OUTPUT", str(self.output))
        monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(self.summary))
        monkeypatch.setenv(feb.STATE_ENV, str(self.state))
        if max_items is not None:
            monkeypatch.setenv("FREE_BRIEFING_MAX_ITEMS", str(max_items))
        for name, value in env.items():
            monkeypatch.setenv(name, value)

        def publish(base_url, secret, body):
            self.published.append(body)
            return {"ok": True, "date": body["date"], "items": len(body["items"]), "dropped": 0, "stored": True}

        self.code = feb.main(
            now=NOW,
            recent=lambda base_url, day: RecentBriefings(published=False, covered=(), headlines=(), latest="2026-11-18"),
            feeds=lambda: [source("rss-a"), source("rss-b")],
            fetch_feed=lambda src: [entry("Nvidia GPU news", f"https://{src.id}.example/1")],
            get_page=lambda url: PageText(final_url=url, title="A title", text=PAGE_TEXT),
            write=writer,
            publish_fn=publish,
        )

    @property
    def outputs(self) -> dict[str, str]:
        return dict(line.split("=", 1) for line in self.output.read_text().splitlines()) if self.output.exists() else {}


def urls(body: dict) -> list[str]:
    return [entry["sources"][0]["url"] for entry in body["items"]]


def test_groq_answers_every_page_so_the_briefing_publishes_and_lyras_model_is_never_started(monkeypatch, tmp_path):
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=writer)
    assert run.code == 0
    assert run.outputs == {"local_needed": "false"}
    assert not run.state.exists()
    assert {tuple(specs) for _url, specs in writer.asked} == {("groq:openai/gpt-oss-120b",)}
    assert len(run.published) == 1 and len(run.published[0]["items"]) == 2


def test_a_page_groq_could_not_answer_is_set_aside_and_nothing_is_published_yet(monkeypatch, tmp_path, caplog):
    caplog.set_level(logging.INFO)
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    assert run.code == 0
    assert run.outputs == {"local_needed": "true"}
    assert run.published == []
    state = feb.load_state(str(run.state))
    assert state is not None and state.day == TODAY
    assert [entry.item.sources[0].url for entry in state.written] == ["https://rss-a.example/1"]
    assert [page.article.final_url for page in state.pages] == ["https://rss-b.example/1"]
    assert state.pages[0].reason == "rate_limited" and state.tally.deferred == 1
    assert "rate_limited" not in state.tally.outcomes, "a set-aside page is not counted until it ends"
    assert "Nvidia said" not in caplog.text and "rss-b.example" not in caplog.text, "the page text stays in the file, never the log"


def test_the_local_pass_finishes_from_the_file_on_lyras_model_alone_and_publishes_the_whole_evening(monkeypatch, tmp_path):
    Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=writer)
    assert run.code == 0
    assert writer.asked == [("https://rss-b.example/1", ["local:gemma-4-e4b-qat"])], "only the set-aside page, only Lyra's model"
    (body,) = run.published
    assert urls(body) == ["https://rss-a.example/1", "https://rss-b.example/1"]
    assert body["items"][1]["grounding"].startswith("A title\n\nNvidia said"), "the page text the model was shown survives the file"


def test_a_chain_with_no_local_model_publishes_what_groq_wrote_and_counts_the_failures(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted", "OPEN_MODEL_CHAIN": "groq:openai/gpt-oss-120b"}, writer=Writer(groq_fails={"https://rss-b."}))
    assert run.code == 0
    assert run.outputs == {"local_needed": "false"}
    assert urls(run.published[0]) == ["https://rss-a.example/1"]


def test_a_full_briefing_does_not_wait_for_lyras_model(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-a."}), max_items=1)
    assert run.outputs == {"local_needed": "false"}
    assert urls(run.published[0]) == ["https://rss-b.example/1"]


def test_a_chain_of_only_lyras_model_skips_the_hosted_pass_without_opening_a_page(monkeypatch, tmp_path):
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted", "OPEN_MODEL_CHAIN": "local:gemma-4-e4b-qat"}, writer=writer)
    assert run.code == 0 and run.outputs == {"local_needed": "true"}
    assert writer.asked == [] and run.published == []


def test_a_local_pass_with_no_file_writes_the_whole_evening_on_lyras_model(monkeypatch, tmp_path):
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=writer)
    assert run.code == 0
    assert {tuple(specs) for _url, specs in writer.asked} == {("local:gemma-4-e4b-qat",)}
    assert len(run.published[0]["items"]) == 2


def test_a_file_from_another_evening_is_ignored(monkeypatch, tmp_path):
    stale = feb.Tally(opened=1, deferred=1)
    page = feb.SetAside(Article("https://old.example/1", "https://old.example/1", "Old", PAGE_TEXT, "Old wire"), (), "rate_limited")
    feb.save_state(str(tmp_path / "state.json"), day=date(2026, 11, 18), started_at=time.time(), written=[], pages=[page], tally=stale, recent_note="")
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=writer)
    assert run.code == 0
    assert "https://old.example/1" not in [url for url, _specs in writer.asked]
    assert len(run.published[0]["items"]) == 2


def test_with_the_deadline_spent_the_set_aside_pages_are_counted_and_the_hosted_items_publish(monkeypatch, tmp_path):
    Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    state_file = tmp_path / "state.json"
    raw = json.loads(state_file.read_text())
    raw["started_at"] = time.time() - 10 * feb.DEFAULT_DEADLINE_SECONDS
    state_file.write_text(json.dumps(raw))
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=writer)
    assert writer.asked == []
    assert urls(run.published[0]) == ["https://rss-a.example/1"]


def test_an_unknown_pass_is_refused(monkeypatch, tmp_path):
    writer = Writer()
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "both"}, writer=writer)
    assert run.code == 2 and writer.asked == [] and run.published == []


def test_a_published_evening_is_scored_in_the_summary_with_counts_only(monkeypatch, tmp_path, caplog):
    caplog.set_level(logging.INFO)
    Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "hosted"}, writer=Writer(groq_fails={"https://rss-b."}))
    run = Run(monkeypatch, tmp_path, env={"FREE_BRIEFING_PASS": "local"}, writer=Writer())
    summary = run.summary.read_text()
    assert "Evening briefing: this run's score" in summary
    assert "| Items kept | 2 |" in summary and "| Items the guard cut | 0 |" in summary
    assert "`groq:openai/gpt-oss-120b` 1" in summary and "`local:gemma-4-e4b-qat` 1" in summary
    assert "score free_briefing: writer=" in caplog.text and "items kept=2 cut=0" in caplog.text
    for public in (summary, caplog.text):
        assert "Nvidia said" not in public and "https://" not in public


def test_the_state_file_round_trips_items_pages_and_counts(tmp_path):
    tally = feb.Tally(feeds=3, opened=2, deferred=1)
    tally.outcomes["kept"] = 1
    tally.writers["groq:openai/gpt-oss-120b"] = 1
    written = [feb.Written(item("https://a.example/1"), "A title\n\ntext", parse_chain("groq:openai/gpt-oss-120b")[0])]
    page = feb.SetAside(Article("https://b.example/1", "https://b.example/1", "B", "page text", "B wire"), ("a.example/1",), "rate_limited")
    path = str(tmp_path / "state.json")
    feb.save_state(path, day=TODAY, started_at=123.0, written=written, pages=[page], tally=tally, recent_note="read")
    state = feb.load_state(path)
    assert state is not None
    assert state.written[0].item.to_dict() == written[0].item.to_dict() and state.written[0].writer.spec == "groq:openai/gpt-oss-120b"
    assert state.pages == [page]
    assert (state.tally.feeds, state.tally.opened, state.tally.deferred, dict(state.tally.outcomes)) == (3, 2, 1, {"kept": 1})
    assert feb.load_state(str(tmp_path / "missing.json")) is None
    (tmp_path / "broken.json").write_text("{not json")
    assert feb.load_state(str(tmp_path / "broken.json")) is None


def test_the_workflow_asks_groq_first_and_starts_lyras_model_only_when_the_hosted_pass_says_so():
    import re
    from pathlib import Path

    text = (Path(__file__).resolve().parents[1] / ".github" / "workflows" / "free-briefing.yml").read_text(encoding="utf-8")
    blocks = re.split(r"\n      - (?=name: |uses: )", text)[1:]
    steps = {match.group(1).strip(): block for block in blocks for match in [re.match(r"name: (.+)", block)] if match}
    hosted = steps["Research, write and publish the briefing (hosted writers)"]
    start = steps["Start Lyra's own model"]
    local = steps["Write the pages left for Lyra's own model and publish"]
    chain = "OPEN_MODEL_CHAIN: ${{ vars.OPEN_MODEL_CHAIN || '" + WORKFLOW_CHAIN + "' }}"
    assert chain in hosted and chain in local
    assert "id: hosted" in hosted and "FREE_BRIEFING_PASS: hosted" in hosted and "FREE_BRIEFING_PASS: local" in local
    state = "FREE_BRIEFING_STATE: ${{ runner.temp }}/free-briefing-state.json"
    assert state in hosted and state in local
    needed = "if: steps.check.outputs.needed == 'true' && steps.hosted.outputs.local_needed == 'true'"
    assert needed in start and needed in local
    assert "GROQ_API_KEY" in hosted and "GROQ_API_KEY" not in local
    names = list(steps)
    assert names.index("Research, write and publish the briefing (hosted writers)") < names.index("Start Lyra's own model") < names.index("Write the pages left for Lyra's own model and publish")
