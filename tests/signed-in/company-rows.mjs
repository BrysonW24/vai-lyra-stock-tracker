/**
 * What Lyra stores about the companies in the made-up scan, so the stock page's cards are drawn in its pictures: where
 * each sits and its industry, twelve months of insiders' trades, a big investor's filing and US government contracts.
 *
 * One company has all of it (WHOLE). Its contracts and the filing are public records of that company, dated by the run so
 * they stay recent. The insiders' amounts are made up, and no person is named.
 */
export const WHOLE = 'PLTR';
/** The first names of the scan are chips and software; they share one industry, so there is a place by size to draw. */
const IN_ONE_INDUSTRY = 9;
const DAY_MS = 86_400_000;

/** The newest quarter end whose filings are all due: 45 days after it. */
function filedQuarter(now) {
  const year = new Date(now).getUTCFullYear();
  const ends = [year - 1, year].flatMap((y) => ['03-31', '06-30', '09-30', '12-31'].map((end) => `${y}-${end}`));
  return ends.filter((end) => Date.parse(end) + 45 * DAY_MS <= now).at(-1);
}

export function companyRows(scan, now) {
  const ago = (days) => new Date(now - days * DAY_MS);
  const day = (days) => ago(days).toISOString().slice(0, 10);
  const month = (back) => {
    const at = new Date(now);
    return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
  };
  const names = scan?.names ?? [];
  const page = (cik) => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}`;
  const fact = (symbol, cik, name, value) => ({ symbol, fact: name, value, source_url: page(cik), as_of: day(2), read_at: ago(2).toISOString() });
  const sits = names.map(([symbol], at) => fact(symbol, 1000 + at, 'sits', {
    cik: 1000 + at,
    ...(at < IN_ONE_INDUSTRY ? { sic: '7372', industry: 'Services-Prepackaged Software' } : { sic: '9995', industry: 'Other' }),
    town: 'Denver', state: 'CO', country: 'United States',
  }));
  const cik = 1000 + names.findIndex(([symbol]) => symbol === WHOLE);
  const insiders = fact(WHOLE, cik, 'insiders', {
    from: month(11), to: month(0),
    months: { [month(1)]: { o: [0, 330_000, 0] }, [month(4)]: { d: [120_000, 0, 0] } },
    latest: [['o', 's', day(30), 330_000, 1_900, '0000001000-26-000050', 1], ['d', 'b', day(125), 120_000, 800, '0000001000-26-000040', 0]],
  });
  const quarter = filedQuarter(now);
  const award = (agency, summary, amount_usd, days, id) => ({
    id, kind: 'new_contract', agency, recipient: 'PALANTIR TECHNOLOGIES INC.', tickers: [WHOLE], amount_usd, award_date: day(days), summary,
    source_url: `https://www.usaspending.gov/award/${id}`, read_at: ago(1).toISOString(),
  });
  return {
    company_facts: [...sits, insiders],
    investor_filings: [{
      manager_id: 'ark-invest', period_end: quarter, filing_date: new Date(Date.parse(quarter) + 44 * DAY_MS).toISOString().slice(0, 10), form: '13F-HR',
      cik: '1697748', accession: '0001104659-26-126785', options: [],
      positions: [{ cusip: '69608A108', symbol: WHOLE, name: 'Palantir Technologies', action: 'reduce', shares: 2_607_717, prev_shares: 3_212_286, weight_pct: 2.808 }],
    }],
    gov_awards: [
      award('Department of Homeland Security', "Support the U.S. Citizenship and Immigration Services' Office of Information Technology", 28_755_983.45, 3, 'CONT_AWD_70SBUR27F00000016_7003_70RTAC26A00000001_7001'),
      award('Department of Transportation', 'Procurement of proprietary commercial software configuration, data integration and analytical tools', 14_599_876.4, 700, 'CONT_AWD_693JJ427F00002N_6953_47QTCA24D004L_4732'),
    ],
  };
}
