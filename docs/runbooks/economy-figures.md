# Economy figures: the daily read, and when the ABS does not answer

`economy-figures.yml` runs once a day at 01:50 UTC (12:50pm Sydney in summer, 11:50am in winter). It asks the app to read every ABS series and keep it in the shared store. Pages read that copy first, so a visitor does not wait on the ABS. The copy stops being the latest at 11:30am Sydney on the day the ABS publishes a new figure, and the first page after that asks the ABS itself.

## What a page shows, in order

1. The ABS's own figure, from the daily read or read just now.
2. The last figure Lyra read from the ABS, with its period and "Last read 24 Dec."
3. For six figures only, the RBA's copy, marked "ABS, through the RBA": inflation, unemployment, jobs growth, GDP, GDP per person, household saving (`src/lib/economy/stand-ins.ts` says how each was checked).
4. "Not available".

A figure from 2 or 3 never shows a change, never gives a verdict, and is not given to Ask, Home or any message.

## The limit: 120 days

A kept copy lasts **120 days from the last good read**, then it is gone and the figure is blank or comes through the RBA. If the job has been red for three months, act before the fourth. Clearing the shared store loses every copy at once; the next good read brings them back.

## When it is red

The run's log prints the status and counts: `series` asked for, `read` today, `held` from before, `throughRba`.

| Status | Meaning | Do |
|---|---|---|
| 502 | The ABS answered nothing | Look for a notice at abs.gov.au. One red day is harmless: the copies stay |
| 401 | The job and the app hold different `NOTIFICATION_DISPATCH_SECRET` values | The founder enters the value again in both places |
| 404 | The app is older than this job | It clears at the next deploy |
| 503 | The app has no shared store | Check the Upstash integration on the app |

`read` lower than `series` on a green run means some series failed or came back in part; their earlier copies stay.

## When the ABS announces a shutdown

Set `ABS_SWITCHED_OFF` in `src/lib/economy/release-dates.ts` to its dates. Until the end date the page says "The ABS has its service switched off until 4 Jan.", the app asks once an hour, and the job is not red for reading nothing. The words stop by themselves at the end date, or earlier when the ABS answers. If the ABS stays off past it, the page goes back to "could not be fetched" and the job goes red.

## Solo

Solo keeps its own copies in the same store under its own names. The job reads for the site with accounts only; Solo reads the ABS itself when a page needs it, keeps what it reads for the same 120 days, and uses the RBA's copies the same way.
