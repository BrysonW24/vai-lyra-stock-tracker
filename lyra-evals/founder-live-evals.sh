#!/usr/bin/env bash
# Paid runs, for the founder only. Nothing in CI or in an agent session runs this.
#
#   ANTHROPIC_API_KEY=... bash lyra-evals/founder-live-evals.sh anthropic:<model>
#   OPENAI_API_KEY=...    bash lyra-evals/founder-live-evals.sh openai:<model> chat,daily_brief
#
# It spends real money on your key: 10 calls in all, one for every case.
set -euo pipefail
target="${1:?usage: founder-live-evals.sh provider:model [sets]}"
cd "$(dirname "$0")/.."
read -r -p "This calls ${target} on your own key and is billed. Type 'spend' to go on: " answer
[ "$answer" = "spend" ] || { echo "Nothing was run."; exit 1; }
args=(--label "paid-$(printf '%s' "$target" | tr -c 'A-Za-z0-9.-' '-')" --target "$target")
[ -n "${2:-}" ] && args+=(--sets "$2")
LYRA_EVAL_CONFIRM_SPEND=true node lyra-evals/run.mjs "${args[@]}"
