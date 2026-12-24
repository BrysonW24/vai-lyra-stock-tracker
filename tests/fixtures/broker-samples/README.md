# Broker sample files

Made-up files shaped like the exports of CommSec, Stake and Interactive Brokers, loaded by
`tests/broker-samples.test.ts` with the unit tests on every pull request and each night by
`.github/workflows/broker-samples.yml`, which pages the operator on a red.

- Every name, account, trade and price here is invented. Never add a real person's file, in whole or in part.
- `samples.json` says where each layout came from. None has been set beside a real export, so `verified` is
  false on every one. This run notices Lyra ceasing to load a layout. It cannot notice a broker changing its file.
- `market.json` holds the made-up prices, dividends, splits and index fund closes the checks are worked from.
- A `.pdf.txt` is the lines of a PDF and a `.xlsx.json` the sheets of a workbook: the test builds the real
  file from them, so what is committed can be read in a review.
- Expected figures in the test are worked by hand beside each check. When a figure changes, work it again
  by hand before changing it.
- Layouts that do not load yet sit under "not loaded yet" in the test, held to an honest refusal. When the
  import learns one, move it beside its broker with the figures it should give.

To add a broker or a layout: add the file, declare it in `samples.json`, add its prices to `market.json`,
and write its check with the arithmetic in a comment.
