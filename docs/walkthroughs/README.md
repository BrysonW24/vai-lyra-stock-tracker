> **Purpose** Choose a setup path and verify it | **Audience** New users and builders | **Status** Active | **Owner** Lyra | **Last updated** 2026-12-21

[Lyra](../../README.md) · [Screens](../screens/README.md) · [Local setup](#run-the-demo-on-your-computer) · [Live data](#add-live-data)

# Your first scan in Lyra

## Start on your phone

Open [Solo](https://solo.lyra.vivacityai.com.au) or [Lyra](https://lyra.vivacityai.com.au) and tap **Look around**. Neither requires an account to explore.

<p align="center">
  <a href="../screens/solo-welcome.png"><img src="../screens/solo-welcome.png" width="318" alt="Solo welcome screen with Set up Lyra and Look around"></a>
  <a href="../screens/lyra-welcome.png"><img src="../screens/lyra-welcome.png" width="318" alt="Lyra welcome screen with Create account, Look around and Sign in"></a>
</p>

- **Solo** saves your watchlist in this browser.
- **Lyra** opens a read-only demo. An account lets you sync across devices and set up background alerts.

[See all fourteen phone screenshots](../screens/README.md#running-apps) from 25 December 2026.

## Find the reason for a score

1. Finish the quick tour or tap **Skip**. On Home, tap **Explore** in the bottom bar.
2. Choose **Today’s scan** under **Discover**. Each row leads with the price and the day’s move.
3. Tap a stock to open its page, then open **Lyra’s score** to see what moved it. Check the date under the price.

<p align="center">
  <a href="../screens/lyra-radar.png"><img src="../screens/lyra-radar.png" width="318" alt="Today’s scan in the Lyra sample: 99 stocks scored at the 24 December close, 4 strong and 13 forming. Each row shows the logo, price and day’s move"></a>
  <a href="../screens/lyra-ticker.png"><img src="../screens/lyra-ticker.png" width="318" alt="Nvidia in the Lyra sample: price $141.83, up 0.7% on Thursday, with a score of 47"></a>
</p>

In this snapshot, Nvidia gained **0.7%** at the 24 December close. Its score of **47** was below the strong setup threshold of **75**. [See how the score works](05-understand-the-score.md).

## Run the demo on your computer

Use Node.js 24.15.0 or later in the 24.x line, npm 10 or later and Git. The [local guide](02-run-it-yourself.md) also covers supported Node 22 releases.

```sh
git clone https://github.com/BrysonW24/lyra-stock-intelligence.git
cd lyra-stock-intelligence
npm ci
npm run dev -- -p 3042
```

Wait for **Ready**, then open [localhost:3042](http://localhost:3042). Choose **Look around**. In a second terminal, from the same folder, check the installation.

```sh
npm run doctor
curl localhost:3042/api/health
```

A fresh checkout without Supabase settings reports **Demo mode**. In the health response, look for these fields. The version and cache fields vary.

```json
{
  "ok": true,
  "mode": "demo",
  "lastScanAt": null
}
```

A missing scan time is expected here. If the server reports live mode, check the environment already configured on your machine. If the page does not load, follow [local troubleshooting](02-run-it-yourself.md#troubleshooting). Stop the server with **Control-C**.

## Add live data

```text
Keyless demo
     |
     +-- connect Supabase
     |         |
     |     run a scan
     |         |
     |    verify saved results
     |         |
     |    deploy your copy
     |         |
     |    opt in to alerts
     |
     +-- or stay in demo mode
```

1. **[Connect a database](03-go-live-supabase.md).** Apply the migrations to your own Supabase project. Configure the app and Python worker separately. Keep the service role key out of browser variables. After a successful non-skipped scan, check for a completed run and signal rows for the same run.
2. **[Deploy your copy](04-deploy-your-own.md).** Open `/api/health` on your host. Check the expected version, live mode and the time of the latest completed scan. A healthy web server alone cannot prove the worker is running.
3. **[Set up alerts](06-alerts-on-your-phone.md).** Pick a channel, check quiet hours and verify a test notification on your own device.

## Reference

[Product tour](01-what-is-lyra.md) · [Data flow](../../DATA-FLOW.md) · [Service costs](../../COSTS.md) · [Coolify](../runbooks/coolify-deploy.md) · [TradingView](../tradingview-copilot.md) · [Security](../../SECURITY.md) · [Guided setup for agents](../../AGENT-ONBOARDING.md)
