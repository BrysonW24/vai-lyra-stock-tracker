# Independent Nightly schedule watch (build only)

`workers/stock_scanner/schedule_watch.py` runs inside GitHub's Nightly Maintenance workflow. It catches missing scanner and guide runs when that workflow starts, but cannot observe a GitHub scheduler outage. The Delivery Canary is also scheduled by GitHub, so it has the same blind spot.

`scripts/external_schedule_watch.py` is the other half of the contract. Run it from a scheduler **outside GitHub Actions**. It reads the public GitHub Actions API for `nightly-maintenance.yml` and checks the newest due Monday to Friday 22:05 UTC slot. A scheduled run must have been created since that slot. A manual dispatch does not count. The script sends nothing and needs no token for this public repository.

The external operator should schedule it after the two-hour grace, for example at **00:35 UTC Tuesday to Saturday**. Treat exit `0` as observed, `1` as a missed scheduled run, and `2` as unknown because the API or evidence could not be read. Alert on both nonzero exits. The operator must choose the independent scheduler and alert destination and test that destination before relying on it. No external scheduler, destination, credential, or alert is configured by this repository change.

```sh
python3 scripts/external_schedule_watch.py
```

An offline rehearsal can use saved API-shaped JSON without any network request:

```sh
python3 scripts/external_schedule_watch.py --runs-file /path/to/workflow-runs.json --now 2026-12-15T00:35:00Z
```

The input is an object with a `workflow_runs` list; each scheduled run needs `event: "schedule"` and an ISO `created_at`. The live mode requests the same fields from GitHub's public workflow runs endpoint. The two-hour grace tolerates ordinary start delays, but a longer GitHub delay will be reported as missed until the run appears. This checker answers whether GitHub created Nightly's scheduled run; it does not prove that the job succeeded or that a digest arrived. Existing workflow failure checks cover those later stages.
