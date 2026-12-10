import { describe, expect, it } from 'vitest';
import { edgarFilingUrl, investorFromFiling } from '@/lib/investor-filings';
import { getInvestors } from '@/lib/world-radar';

describe('the filing link', () => {
  it('builds the EDGAR index page from the CIK and accession number', () => {
    expect(edgarFilingUrl('0001067983', '0000950123-25-011557')).toBe(
      'https://www.sec.gov/Archives/edgar/data/1067983/000095012325011557/0000950123-25-011557-index.htm',
    );
  });

  it('gives no link, never a wrong one, for a missing or malformed value', () => {
    expect(edgarFilingUrl(null, '0000950123-25-011557')).toBeNull();
    expect(edgarFilingUrl('1067983', null)).toBeNull();
    expect(edgarFilingUrl('1067983', '950123-25-11557')).toBeNull();
    expect(edgarFilingUrl('../x', '0000950123-25-011557')).toBeNull();
  });

  it('puts the link on the manager read from a filing', () => {
    const roster = getInvestors()[0];
    const row = { manager_id: roster.id, period_end: '2026-09-30', filing_date: '2026-11-14', form: '13F-HR', cik: '1067983', accession: '0000950123-26-011557', positions: [], options: [] };
    expect(investorFromFiling(roster, row).filingUrl).toContain('/1067983/000095012326011557/');
    expect(investorFromFiling(roster, { ...row, accession: null }).filingUrl).toBeUndefined();
  });
});
