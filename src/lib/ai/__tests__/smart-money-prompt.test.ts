import { describe, expect, it } from 'vitest';
import { SMART_MONEY_EXTRACTION } from '@/lib/ai/prompts/smart-money';

const headlines = ['Rocket Lab wins Space Force launch contract', 'IONQ receives federal quantum grant'];
const row = (ticker: string, company: string) => ({ ticker, company, backer: 'government', backerName: 'US', catalyst: 'contract', date: '2026-12-01', source: 'wire' });
const check = (rows: unknown[]) => SMART_MONEY_EXTRACTION.check(JSON.stringify(rows), { headlines }, SMART_MONEY_EXTRACTION.render({ headlines }));

describe('smart money extraction check', () => {
  it('keeps a company the headlines name, by name or by ticker', () => {
    const result = check([row('RKLB', 'Rocket Lab'), row('IONQ', 'IonQ Inc')]);
    expect(result.status).toBe('ok');
    expect(result.status === 'ok' && result.value.map((item) => item.ticker)).toEqual(['RKLB', 'IONQ']);
  });

  it('drops a company the model made up, and says so', () => {
    const result = check([row('RKLB', 'Rocket Lab'), row('NVDA', 'Nvidia')]);
    expect(result.status === 'ok' && result.value.map((item) => item.ticker)).toEqual(['RKLB']);
    expect(result.flags).toEqual(['ungrounded_rows:1']);
  });

  it('refuses when nothing survives', () => {
    expect(check([row('NVDA', 'Nvidia')]).status).toBe('validation_failed');
    expect(SMART_MONEY_EXTRACTION.check('no json here', { headlines }, SMART_MONEY_EXTRACTION.render({ headlines })).status).toBe('validation_failed');
  });
});

describe('with the source articles known (every item shows its link)', () => {
  const articles = [
    { url: 'https://news.example/rklb', source: 'Wire', datetime: 1_764_547_200 },
    { url: 'javascript:alert(1)', source: 'Bad', datetime: 1_764_547_200 },
  ];
  const run = (rows: unknown[]) => SMART_MONEY_EXTRACTION.check(JSON.stringify(rows), { headlines, articles }, SMART_MONEY_EXTRACTION.render({ headlines, articles }));

  it('takes the link, outlet and date from the article, not from the model', () => {
    const result = run([{ ...row('RKLB', 'Rocket Lab'), n: 1, source: 'made up', date: '1999-01-01' }]);
    expect(result.status === 'ok' && result.value[0]).toMatchObject({ url: 'https://news.example/rklb', source: 'Wire', date: '2025-12-01T00:00:00.000Z' });
  });

  it('drops a row with no headline number, a wrong one, an unsafe link, or a headline that does not name it', () => {
    expect(run([row('RKLB', 'Rocket Lab')]).status).toBe('validation_failed');
    expect(run([{ ...row('RKLB', 'Rocket Lab'), n: 9 }]).status).toBe('validation_failed');
    expect(run([{ ...row('IONQ', 'IonQ Inc'), n: 2 }]).status).toBe('validation_failed');
    expect(run([{ ...row('IONQ', 'IonQ Inc'), n: 1 }]).status).toBe('validation_failed');
  });
});
