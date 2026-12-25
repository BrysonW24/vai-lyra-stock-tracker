import { describe, expect, it } from 'vitest';
import { riskLine, risksGiven, withSmallCompanyRisk } from '@/lib/ai/small-company-risk';

const given = [
  { symbol: 'HRWU', name: 'Harrow Uranium', source: "Lyra's notes of June 2026", risk: 'Project money is not secured.' },
  { symbol: 'EU', name: 'Halden Energy', source: "Lyra's notes of June 2026", risk: 'One mine.' },
];
const system = ['CONTEXT', ...given.map(riskLine), riskLine(given[0]!)].join('\n');

describe('a small company never goes without its risk', () => {
  it('reads back the lines it wrote, each company once', () => expect(risksGiven(system)).toEqual(given));

  it('adds the risk an answer left out', () => {
    const { text, added } = withSmallCompanyRisk('HRWU has a new contract.', system);
    expect(added).toEqual(['HRWU']);
    expect(text).toBe("HRWU has a new contract.\n\nRisk for HRWU, from Lyra's notes of June 2026: Project money is not secured.");
  });

  it('leaves an answer that gives the risk as it is', () => {
    for (const answer of ['HRWU has a new contract. The risk: it has not secured its project money.', 'HRWU has a contract. Project money is not secured.']) {
      expect(withSmallCompanyRisk(answer, system)).toEqual({ text: answer, added: [] });
    }
  });

  it('wants a risk for each company named, not one for them all', () => {
    expect(withSmallCompanyRisk('HRWU carries a money risk. Halden Energy has a new mine.', system).added).toEqual(['EU']);
  });

  it('takes the risk from Lyra\'s notes when the model was given none', () => {
    const { text, added } = withSmallCompanyRisk('Redwire scores well today.', 'TOP SIGNALS:');
    expect(added).toEqual(['RDW']);
    expect(text).toMatch(/\n\nRisk for RDW, from Lyra's notes of June 2026: .+/);
  });

  it('is silent when no such company is named', () => {
    for (const answer of ['The EU has new rules.', 'NVDA scores 72.']) expect(withSmallCompanyRisk(answer, system).added).toEqual([]);
  });
});
