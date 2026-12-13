"""Training data for a tuned open model, gathered now for the day prompting stops being enough.

Lyra's free writers (the market read, free_read.py, and the evening briefing items, free_briefing.py)
run on open models. The team's order is prompt work first and tuning only if a held-out test shows
a gain that prompting cannot reach (lyra-evals/FINE-TUNE-PLAN.md). Tuning needs examples, and the
app cannot give them afterwards: it keeps a session's facts for 14 days and drops the page text a
briefing item was written from before it stores the item. So the examples are taken where they
exist - in the worker, at the moment it writes - and this module turns them into training files.

    capture(...)    one line per writing step, appended to the file FINETUNE_CAPTURE_PATH names;
                    nothing happens when it is unset, and it never raises.
    python -m workers.stock_scanner.finetune_export build --out DIR capture.jsonl [...]
                    train.jsonl, valid.jsonl and test.jsonl in the chat format mlx-lm reads
                    ({"messages": [system, user, assistant]}), and manifest.json with counts only.

What may become a training example - every rule is checked again at build time, so an old capture
file cannot carry in what the rules now keep out:
  * only the shared writers: their input is the session's figures or one public page, never a
    reader's book, chat or contact details (an answer or prompt that holds an email address is
    dropped all the same);
  * only an answer the production guard passed with nothing cut: the model is taught what already
    reaches readers, never what the guard had to repair;
  * only open-weight models whose licence lets their output train another model without strings
    (Apache-2.0 by default). A paid provider's output never: its terms forbid training a competing
    model on it. Gemma or Llama output is allowed only when named, because a model trained on it
    takes on that licence;
  * only an answer worth reading: its zest (free_evals.py) at or above the floor.
The split is by day, newest days to test, so a model is never tested on a day it trained on, and an
exact repeat of a prompt is kept once. Nothing here calls a model or trains one.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping

from workers.stock_scanner.free_evals import item_zest, read_zest
from workers.stock_scanner.open_model import parse_json_object

CAPTURE_ENV = "FINETUNE_CAPTURE_PATH"
SCHEMA_VERSION = 1
ROOT = Path(__file__).resolve().parents[2]

# The jobs whose input is shared and public: the session's figures, or one public page.
JOBS = ("market_read", "free_briefing")
# Never train on these providers' output, whatever the model: their terms forbid it.
PAID_PROVIDERS = frozenset({"anthropic", "openai", "gemini", "google"})
# Licence of a model's output, by the model's name. Anything not listed is unknown and kept out.
LICENCES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"gpt-oss", re.I), "apache-2.0"),
    (re.compile(r"qwen3", re.I), "apache-2.0"),
    (re.compile(r"gemma", re.I), "gemma"),
    (re.compile(r"llama", re.I), "llama"),
)
DEFAULT_LICENCES = frozenset({"apache-2.0"})
# Provisional until the free-evals scorecards give a baseline (lyra-evals/FINE-TUNE-PLAN.md).
DEFAULT_ZEST_FLOOR = 60
# Fewer training examples than this and a tuning run would learn noise: the manifest says not ready.
MIN_TRAIN = 200
TEST_SHARE = 0.2
VALID_SHARE = 0.1

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def licence_of(model: str) -> str:
    for pattern, licence in LICENCES:
        if pattern.search(model or ""):
            return licence
    return "unknown"


def capture(
    *,
    job: str,
    prompt_version: str,
    day: str,
    provider: str,
    model: str,
    system: str,
    user: str,
    answer: str | None,
    guard_passed: bool,
    guard_removed: int,
    mode: str = "production",
    env: Mapping[str, str] | None = None,
    now: datetime | None = None,
) -> bool:
    """Append one writing step to the capture file. True when a line was written. Never raises: a
    capture that fails must not stop a read or a briefing, so it only logs nothing and returns False."""
    path = (os.environ if env is None else env).get(CAPTURE_ENV, "").strip()
    if not path or not answer:
        return False
    record = {
        "v": SCHEMA_VERSION,
        "job": job,
        "prompt_version": prompt_version,
        "day": day,
        "provider": provider,
        "model": model,
        "system": system,
        "user": user,
        "answer": answer,
        "guard": {"passed": bool(guard_passed), "removed": int(guard_removed)},
        "mode": mode,
        "captured_at": (now or datetime.now(timezone.utc)).isoformat(),
    }
    try:
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
        return True
    except (OSError, TypeError, ValueError):
        return False


def zest_of(record: Mapping[str, Any]) -> int | None:
    """The answer's zest, 0-100, on what a reader would see; None when a briefing answer is not JSON."""
    if record["job"] == "market_read":
        return read_zest(record["answer"]).score
    item = parse_json_object(record["answer"])
    return None if item is None else item_zest(item).score


def why_not(record: Any, *, licences: frozenset[str] = DEFAULT_LICENCES, zest_floor: int = DEFAULT_ZEST_FLOOR) -> str | None:
    """Why a captured line may not train a model, or None when it may."""
    if not isinstance(record, dict) or record.get("v") != SCHEMA_VERSION:
        return "malformed"
    text_fields = ("job", "prompt_version", "day", "provider", "model", "system", "user", "answer")
    if not all(isinstance(record.get(name), str) for name in text_fields) or not isinstance(record.get("guard"), dict):
        return "malformed"
    if record["job"] not in JOBS or not _DAY_RE.match(record["day"]):
        return "malformed"
    if not record["answer"].strip() or not record["user"].strip():
        return "empty"
    if record["provider"].lower() in PAID_PROVIDERS:
        return "paid_provider"
    licence = licence_of(record["model"])
    if licence not in licences:
        return f"licence:{licence}"
    if record["guard"].get("passed") is not True:
        return "guard_failed"
    if record["guard"].get("removed") != 0:
        return "guard_cut"
    if any(_EMAIL_RE.search(record[name]) for name in ("system", "user", "answer")):
        return "personal"
    zest = zest_of(record)
    if zest is None:
        return "unparsable"
    if zest < zest_floor:
        return "dull"
    return None


def read_captures(paths: Iterable[str | Path]) -> tuple[list[Any], int]:
    """Every line of the capture files, parsed; and how many lines were not JSON at all."""
    records: list[Any] = []
    broken = 0
    for path in paths:
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError:
                broken += 1
    return records, broken


def _prompt_key(record: Mapping[str, Any]) -> str:
    return hashlib.sha256(json.dumps([record["job"], record["system"], record["user"]], ensure_ascii=False).encode()).hexdigest()


def split_days(days: Iterable[str]) -> dict[str, str]:
    """Each day's split: the newest fifth of the days to test, the tenth before them to valid, the
    rest to train. A day is only ever in one split."""
    ordered = sorted(set(days))
    # Rounded first, so 300 days times 0.2 is 60 days and not 61.
    n_test = math.ceil(round(len(ordered) * TEST_SHARE, 6))
    n_valid = math.ceil(round(len(ordered) * VALID_SHARE, 6)) if len(ordered) > n_test else 0
    split: dict[str, str] = {}
    for index, day in enumerate(reversed(ordered)):
        split[day] = "test" if index < n_test else "valid" if index < n_test + n_valid else "train"
    return split


@dataclass
class Built:
    files: dict[str, list[dict[str, Any]]]
    manifest: dict[str, Any]


def build(
    records: list[Any],
    *,
    licences: frozenset[str] = DEFAULT_LICENCES,
    zest_floor: int = DEFAULT_ZEST_FLOOR,
    broken: int = 0,
    now: datetime | None = None,
) -> Built:
    dropped: Counter[str] = Counter()
    if broken:
        dropped["not_json"] = broken
    best: dict[str, tuple[int, str, dict[str, Any]]] = {}
    duplicates = 0
    for record in records:
        reason = why_not(record, licences=licences, zest_floor=zest_floor)
        if reason is not None:
            dropped[reason] += 1
            continue
        key = _prompt_key(record)
        rank = (zest_of(record) or 0, str(record.get("captured_at", "")))
        if key in best:
            duplicates += 1
            if rank <= best[key][:2]:
                continue
        best[key] = (*rank, record)

    kept = [record for *_, record in best.values()]
    split = split_days(record["day"] for record in kept)
    files: dict[str, list[dict[str, Any]]] = {"train": [], "valid": [], "test": []}
    days: dict[str, list[str]] = {"train": [], "valid": [], "test": []}
    for record in sorted(kept, key=lambda r: (r["day"], r["job"], _prompt_key(r))):
        name = split[record["day"]]
        files[name].append(
            {
                "messages": [
                    {"role": "system", "content": record["system"]},
                    {"role": "user", "content": record["user"]},
                    {"role": "assistant", "content": record["answer"]},
                ]
            }
        )
        days[name].append(record["day"])

    manifest = {
        "v": SCHEMA_VERSION,
        "built_at": (now or datetime.now(timezone.utc)).isoformat(),
        "counts": {name: len(rows) for name, rows in files.items()},
        "days": {name: [min(found), max(found)] if found else None for name, found in days.items()},
        "by_job": dict(sorted(Counter(record["job"] for record in kept).items())),
        "by_model": dict(sorted(Counter(f"{record['provider']}:{record['model']}" for record in kept).items())),
        "by_licence": dict(sorted(Counter(licence_of(record["model"]) for record in kept).items())),
        "prompt_versions": sorted({record["prompt_version"] for record in kept}),
        "dropped": dict(sorted(dropped.items())),
        "duplicates": duplicates,
        "licences_allowed": sorted(licences),
        "zest_floor": zest_floor,
        "min_train": MIN_TRAIN,
        "ready": len(files["train"]) >= MIN_TRAIN and len(files["test"]) > 0,
    }
    return Built(files, manifest)


def _inside_repo(path: Path) -> bool:
    try:
        path.resolve().relative_to(ROOT)
        return True
    except ValueError:
        return False


def write(built: Built, out: Path) -> dict[str, str]:
    """Write the three files and the manifest; returns each file's sha256 (also in the manifest)."""
    out.mkdir(parents=True, exist_ok=True)
    hashes: dict[str, str] = {}
    for name, rows in built.files.items():
        body = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows)
        (out / f"{name}.jsonl").write_text(body, encoding="utf-8")
        hashes[f"{name}.jsonl"] = hashlib.sha256(body.encode("utf-8")).hexdigest()
    manifest = {**built.manifest, "files": hashes}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return hashes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="finetune_export", description="Build training files from captured writing steps.")
    commands = parser.add_subparsers(dest="command", required=True)
    build_cmd = commands.add_parser("build", help="captures in, train/valid/test files and a manifest out")
    build_cmd.add_argument("captures", nargs="+", help="capture files (JSON lines)")
    build_cmd.add_argument("--out", required=True, help="a folder outside the repository")
    build_cmd.add_argument("--allow-licence", action="append", default=[], help="also allow this licence (gemma, llama)")
    build_cmd.add_argument("--zest-floor", type=int, default=DEFAULT_ZEST_FLOOR)
    args = parser.parse_args(argv)

    out = Path(args.out)
    if _inside_repo(out):
        print("finetune_export: --out must be outside the repository; training text is never committed", file=sys.stderr)
        return 2
    records, broken = read_captures(args.captures)
    built = build(records, licences=DEFAULT_LICENCES | frozenset(args.allow_licence), zest_floor=args.zest_floor, broken=broken)
    write(built, out)
    counts = built.manifest["counts"]
    print(
        f"finetune_export: train {counts['train']}, valid {counts['valid']}, test {counts['test']}; "
        f"dropped {sum(built.manifest['dropped'].values())}, repeats {built.manifest['duplicates']}; "
        f"ready={built.manifest['ready']} (needs {MIN_TRAIN} to train) -> {out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
