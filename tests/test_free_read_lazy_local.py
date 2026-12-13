"""The market read asks Groq first and starts Lyra's own model only when Groq wrote nothing usable.

The workflow runs the writer twice at most: FREE_READ_PASS=hosted asks the hosted writers and either
publishes or says `local_needed`; only then is Gemma started and FREE_READ_PASS=local asks it alone.
"""
from __future__ import annotations

import json
import logging
import re
from pathlib import Path

import pytest

import workers.stock_scanner.daily_read as dr
import workers.stock_scanner.free_daily_read as fdr
from workers.stock_scanner.app_client import AppError, Facts

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts" / "updates"
FIXTURE = json.loads((CONTRACTS / "facts-fixture.json").read_text(encoding="utf-8"))
FACTS = Facts(session=FIXTURE["session"], rows=FIXTURE["rows"], hash=FIXTURE["hash"], listed=FIXTURE["listed"], published=False)
PROSE = "A split session: AMD became a strong setup while CRM dropped out of strong setup.\n\nNVDA joined the watchlist on 1.8x its usual volume."
SECRET = "s" * 40
# The chain the workflow names when the repository variable is unset.
WORKFLOW_CHAIN = "groq:openai/gpt-oss-120b,local:gemma-4-e4b-qat"


def narration(text, *, reason="ok", provider="groq", model="openai/gpt-oss-120b", removed=0):
    return dr.Narration(text=text, model=model, effort="", reason=reason, provider=provider, guard_removed=removed)


class Run:
    """One run of the writer with the app, the publish and the models stood in for."""

    def __init__(self, monkeypatch, tmp_path, *, env, answer, publish_error=None):
        self.asked: list[list[str]] = []
        self.published: list[dict] = []
        self.output = tmp_path / "output"
        self.summary = tmp_path / "summary.md"
        for name in ("LYRA_APP_URL", "OPEN_MODEL_CHAIN", "FREE_READ_PASS", "FREE_READ_REHEARSAL", "FREE_READ_REPLACE", "FREE_READ_CHECK"):
            monkeypatch.delenv(name, raising=False)
        monkeypatch.setenv("UPDATES_PUBLISH_SECRET", SECRET)
        monkeypatch.setenv("GITHUB_OUTPUT", str(self.output))
        monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(self.summary))
        monkeypatch.setenv("OPEN_MODEL_CHAIN", WORKFLOW_CHAIN)
        for name, value in env.items():
            monkeypatch.setenv(name, value)

        def narrate_open(sheet, chain, **_):
            self.asked.append([target.spec for target in chain])
            return answer, [(target.spec, answer.reason if answer else "no_model") for target in chain]

        def publish(base_url, secret, read):
            if publish_error:
                raise publish_error
            self.published.append(read)
            return {"session": read["session"], "prose": read["prose"] is not None}

        monkeypatch.setattr(fdr, "fetch_facts", lambda base_url, session=None: FACTS)
        monkeypatch.setattr(fdr, "publish", publish)
        monkeypatch.setattr(fdr, "narrate_open", narrate_open)
        self.code = fdr.main()

    @property
    def outputs(self) -> dict[str, str]:
        if not self.output.exists():
            return {}
        return dict(line.split("=", 1) for line in self.output.read_text().splitlines())

    @property
    def summary_text(self) -> str:
        return self.summary.read_text() if self.summary.exists() else ""


def test_the_hosted_pass_publishes_groqs_read_and_never_starts_lyras_own_model(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(PROSE))
    assert run.code == 0
    assert run.asked == [["groq:openai/gpt-oss-120b"]]
    assert [read["prose"] for read in run.published] == [PROSE]
    assert run.outputs == {"local_needed": "false"}


@pytest.mark.parametrize("reason", ["unavailable", "rate_limited", "guard_blocked", "no_key"])
def test_when_groq_writes_nothing_usable_the_hosted_pass_publishes_nothing_and_asks_for_lyras_model(monkeypatch, tmp_path, reason):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(None, reason=reason))
    assert run.code == 0
    assert run.published == []
    assert run.outputs == {"local_needed": "true"}
    assert run.summary_text == ""  # nothing went out, so nothing is scored yet


def test_the_local_pass_asks_only_lyras_own_model_so_groq_is_never_asked_twice(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "local"}, answer=narration(PROSE, provider="local", model="gemma-4-e4b-qat"))
    assert run.code == 0
    assert run.asked == [["local:gemma-4-e4b-qat"]]
    assert run.published[0]["writer"] == {"provider": "local", "model": "gemma-4-e4b-qat"}


def test_the_local_pass_still_publishes_the_figures_when_lyras_model_fails_too(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "local"}, answer=narration(None, reason="unavailable", provider="local", model="gemma-4-e4b-qat"))
    assert run.code == 0
    (read,) = run.published
    assert read["prose"] is None and read["proseNote"] == fdr.NO_MODEL_NOTE and read["figures"]


def test_a_chain_with_no_local_model_publishes_the_figures_in_the_hosted_pass(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted", "OPEN_MODEL_CHAIN": "groq:openai/gpt-oss-120b"}, answer=narration(None, reason="unavailable"))
    assert run.code == 0
    assert run.outputs == {"local_needed": "false"}
    assert run.published[0]["prose"] is None


def test_a_chain_of_only_lyras_model_skips_the_hosted_pass_without_asking_anyone(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted", "OPEN_MODEL_CHAIN": "local:gemma-4-e4b-qat"}, answer=narration(PROSE))
    assert run.code == 0
    assert run.asked == [] and run.published == []
    assert run.outputs == {"local_needed": "true"}


def workflow_steps(name: str) -> dict[str, str]:
    """Each step of a workflow's job, by its name: the step's own lines (no YAML parser on the worker)."""
    text = (Path(__file__).resolve().parents[1] / ".github" / "workflows" / name).read_text(encoding="utf-8")
    blocks = re.split(r"\n      - (?=name: |uses: )", text)[1:]
    return {match.group(1).strip(): block for block in blocks for match in [re.match(r"name: (.+)", block)] if match}


def test_the_workflow_asks_groq_first_and_starts_lyras_own_model_only_when_the_hosted_pass_says_so():
    steps = workflow_steps("free-daily-read.yml")
    hosted = steps["Write and publish the read (hosted writers)"]
    start = steps["Start Lyra's own model"]
    local = steps["Write and publish the read (Lyra's own model)"]
    chain = "OPEN_MODEL_CHAIN: ${{ vars.OPEN_MODEL_CHAIN || '" + WORKFLOW_CHAIN + "' }}"
    assert chain in hosted and chain in local
    assert "id: hosted" in hosted and "FREE_READ_PASS: hosted" in hosted and "FREE_READ_PASS: local" in local
    needed = "if: steps.check.outputs.needed == 'true' && steps.hosted.outputs.local_needed == 'true'"
    assert needed in start and needed in local
    assert "GROQ_API_KEY" in hosted and "GROQ_API_KEY" not in local, "Groq is asked once, in the hosted pass"
    names = list(steps)
    assert names.index("Write and publish the read (hosted writers)") < names.index("Start Lyra's own model") < names.index("Write and publish the read (Lyra's own model)")


def test_with_no_pass_set_the_whole_chain_is_asked_in_one_go(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={}, answer=narration(PROSE))
    assert run.asked == [["groq:openai/gpt-oss-120b", "local:gemma-4-e4b-qat"]]
    assert run.outputs == {}
    assert len(run.published) == 1


def test_an_unknown_pass_is_refused_before_anything_is_asked(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "both"}, answer=narration(PROSE))
    assert run.code == 2
    assert run.asked == [] and run.published == []


def test_a_published_read_is_scored_in_the_summary_and_the_log_with_counts_only(monkeypatch, tmp_path, caplog):
    caplog.set_level(logging.INFO)
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(PROSE, removed=1))
    summary = run.summary_text
    assert "Market read: this run's score" in summary
    assert "| Writer | `groq:openai/gpt-oss-120b` |" in summary
    assert "| Sentences kept | 2 |" in summary and "| Sentences the guard cut | 1 |" in summary
    assert "score market_read: writer=groq:openai/gpt-oss-120b sentences kept=2 cut=1 zest=" in caplog.text
    assert "AMD became" not in summary and "AMD became" not in caplog.text


def test_a_read_the_app_refused_is_not_scored(monkeypatch, tmp_path):
    run = Run(monkeypatch, tmp_path, env={"FREE_READ_PASS": "hosted"}, answer=narration(PROSE), publish_error=AppError("bad_signature", 401))
    assert run.code == 1
    assert run.summary_text == ""
