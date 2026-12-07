# World sessions - Europe, Asia and the US stored (board row 134)

2026-12-07, lane A.

## How it works

- `contracts/world/instruments.json` is the one list: 67 instruments and each exchange's hours. The
  app and the worker both read it.
- `world-sessions.yml` runs at 07:30, 10:45, 17:15 and 21:35 UTC on weekdays. Each run reads the
  whole list and records only sessions that have closed (close time plus 30 minutes). FX, futures,
  commodities and crypto have no close, so only their earlier days are recorded.
- The world board and the circle reads take a recorded session when it is the newest there can be,
  and read live otherwise. If the live read fails, the last recorded session is shown under its date.

## Coverage added (28)

- Europe: Euro Stoxx 50, AEX, SMI, IBEX 35, FTSE MIB, ASM International, BE Semiconductor,
  STMicroelectronics, Nokia, Ericsson, Capgemini.
- Asia: TOPIX (through the 1306 fund), KOSDAQ, CSI 300 (through the 510300 fund), Nifty 50,
  Straits Times, MediaTek, Hon Hai, Lasertec, Sony, SMIC, Infosys, Tata Consultancy.
- Currencies against the US dollar: EUR, JPY, KRW, CNY, TWD.

Yahoo has no usable daily history for the TOPIX and CSI 300 indices themselves (checked
2026-12-07), so a fund that tracks each is used and labelled as a fund.

## Themes (0.153.1)

105 more names, tagged `themes` in the contract: AI, chips, robotics, quantum, cybersecurity and eight
layers of the AI supply chain. A company already in `content/theme-companies.jsonl` carries at least
the themes that file gives it (a test holds this). They are `themeOnly`:

- recorded by the job, and read by the app **from the record only**, never live, so the live board
  read stays at 67 requests (1.3 to 4.4 seconds from the build machine; all 172 live took 9 to 11);
- off the regional board, Telegram region lines and tech pulse;
- one line a theme in the circle AI's context (about 1,000 characters on top of about 9,300), and the
  names themselves only when a question asks for the theme or the company (up to about 3,100 more).

Until migration 063 is applied and the job has run, no theme figures exist.

**Board grouping (proposed, not built):** keep the regional board as it is and add one "By theme"
section under it: a row per theme (average over five sessions, how many fell, the theme's fund) that
opens to its names grouped by region. `snapshot.themes` already carries the rows.

## Size

About 172 rows a weekday: roughly 45,000 a year, about 13 MB, inside the 500 MB budget. The first
run writes about 22,000 (six months of history).

## What breaks if Yahoo changes

The chart address is unofficial: no key, no contract, no notice of change.

- If it stops answering or changes shape, the job turns red once more than a quarter of the list is
  unread, and nothing new is recorded.
- The live fallback uses the same address, so it stops at the same time. The board then shows the
  last recorded sessions, each under its own date. After three weekdays behind the rest of its
  region an instrument drops off the board and is named as missing.
- A single renamed or delisted symbol is named in the run warning and in the run record.
- A second source would replace `fetch_chart` in the worker and `fetchDailyBars` in the app. The
  table does not change.

## Limits

- Exchange holidays are not listed. On a holiday the app finds no recorded session for the day and
  reads live, which returns the earlier session under its own date.
- Early closes are recorded at the normal time, which is later and therefore safe.
- The circle AI prompt's market section is about 10,300 characters with the theme lines.

## To apply (founder's approval needed)

```bash
supabase db query --linked -f supabase/migrations/063_world_sessions.sql
```

Until then the job prints a notice and skips, and the board reads live as before.
