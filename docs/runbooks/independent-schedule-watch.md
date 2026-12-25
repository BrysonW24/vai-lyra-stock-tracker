# Independent schedule watch (build only)

`workers/stock_scanner/schedule_watch.py` runs inside GitHub's Nightly Maintenance workflow. It catches missing scanner and guide runs when that workflow starts, but cannot observe a GitHub scheduler outage. The Delivery Canary is also scheduled by GitHub, so it has the same blind spot.

`scripts/external_schedule_watch.py` is the other half of the contract. Run it from a scheduler **outside GitHub Actions**. It reads the public GitHub Actions API and checks that GitHub started each daily job at its newest due time. A manual dispatch does not count. The script sends nothing and needs no token for this public repository.

| `--job` | Workflow | Due | Counts as started |
| --- | --- | --- | --- |
| `nightly` (default) | `nightly-maintenance.yml` | 22:05 UTC, Monday to Friday | any scheduled run since then |
| `goal-message` | `goal-message.yml` | 10am in Sydney, every day | a scheduled run from 10am to noon, the hours the app sends in |
| `walk` | `no-dead-ends.yml` | 16:10 UTC, every day | any scheduled run since then |
| `all` | all three | | |

Each job has a two-hour grace. The goal message follows Sydney's clock, so it stays right when daylight saving changes.

## The one step left for a person

Choose a scheduler outside GitHub, and where its alert goes. Have it run this once a day at **02:35 UTC**, when all three jobs are past their grace in summer and in winter:

```sh
python3 scripts/external_schedule_watch.py --job all
```

It needs Python 3.9 or newer, time zone data on the machine, and no setting or secret. Treat exit `0` as observed, `1` as a missed scheduled run, and `2` as unknown because the API or evidence could not be read. Alert on both nonzero exits. With `all`, a missed job gives `1` even when another could not be read. A Nightly missed on Friday is reported again on Sunday and Monday, until the next one is due. Test the alert before relying on it: `--now` with a time before a job's first run gives a real nonzero exit.

No external scheduler, destination, credential, or alert is configured by this repository change.

## Rehearse it offline

Saved API-shaped JSON for one job, without any network request:

```sh
python3 scripts/external_schedule_watch.py --job walk --runs-file /path/to/workflow-runs.json --now 2026-12-15T00:35:00Z
```

The input is an object with a `workflow_runs` list; each scheduled run needs `event: "schedule"` and an ISO `created_at`. The live mode requests the same fields from GitHub's public workflow runs endpoint.

## What it does not prove

The two-hour grace tolerates ordinary start delays, but a longer GitHub delay will be reported as missed until the run appears. This checker answers whether GitHub created the scheduled run; it does not prove that the job succeeded or that a message or digest arrived. Existing workflow failure checks cover those later stages.
