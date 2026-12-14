> **Purpose** Choose a setup path and verify it | **Audience** New users and builders | **Status** Active | **Owner** Lyra | **Last updated** 2026-12-14

[Lyra](../../README.md) · [Screens](../screens/README.md) · [Local setup](#run-the-demo-on-your-computer) · [Live data](#add-live-data)

# Your first scan in Lyra

## Start on your phone

Choose the version that fits what you want to try. You can open either without registering.

<p align="center">
  <a href="../screens/solo-welcome.png"><img src="../screens/solo-welcome.png" width="318" alt="Solo welcome page with Set up Lyra and Look around first"></a>
  <a href="../screens/lyra-welcome.png"><img src="../screens/lyra-welcome.png" width="318" alt="Lyra welcome page with Create account, Try the read-only demo and Sign in"></a>
</p>

- **[Solo](https://solo.lyra.vivacityai.com.au)**. Tap **Look around first** to explore. Open Watchlist to see the empty list on a fresh device. Anything you add there stays in that browser.
- **[Lyra](https://lyra.vivacityai.com.au)**. Tap **Try the read-only demo**. Look for **You are looking around** at the top of the screen. Use an account later if you want sync and background alerts.

These are screenshots of the two hosted apps on 14 December 2026. The [full gallery](../screens/README.md) keeps the running apps and design previews separate.

## Find the reason for a score

Open **Explore** and find **Signal Radar**. Pick a company and compare its price change with its score. Check the price date and source. A stock can rise today while its recovery score remains low.

<p align="center">
  <a href="../screens/lyra-radar.png"><img src="../screens/lyra-radar.png" width="318" alt="Read-only demo of Signal Radar showing the completed scan and daily price source"></a>
  <a href="../screens/lyra-ticker.png"><img src="../screens/lyra-ticker.png" width="318" alt="Nvidia in the read-only demo with the price, daily change, score and time of the price"></a>
</p>

In this read-only example, Nvidia gained 1.6% for the day and scored 55 out of 100. Those figures answer different questions. [See how the score works](05-understand-the-score.md).

## Run the demo on your computer

Use Node.js 24.15.0 or later in the 24.x line, npm 10 or later and Git. The [local guide](02-run-it-yourself.md) also covers supported Node 22 releases.

```sh
git clone https://github.com/BrysonW24/vai-lyra-stock-tracker.git
cd vai-lyra-stock-tracker
npm ci
npm run dev -- -p 3042
```

Wait for **Ready**, then open [localhost:3042](http://localhost:3042). Choose **Look around first**. In a second terminal, from the same folder, check the installation.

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
