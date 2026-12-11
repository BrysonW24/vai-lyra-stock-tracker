import { describe, expect, it } from 'vitest';
import { SMART_MONEY_EXTRACTION } from '@/lib/ai/prompts/smart-money';

const headlines = ['Rocket Lab (RKLB) wins Space Force launch contract', 'IonQ Inc (IONQ) receives Space Force quantum grant'];
const row = (ticker: string, company: string, catalyst = 'contract') => ({ ticker, company, backer: 'government', backerName: 'Space Force', catalyst, date: '2026-12-01', source: 'wire' });
const check = (rows: unknown[]) => SMART_MONEY_EXTRACTION.check(JSON.stringify(rows), { headlines }, SMART_MONEY_EXTRACTION.render({ headlines }));

describe('smart money extraction check', () => {
  it('keeps a company the headlines name, by name or by ticker', () => {
    const result = check([row('RKLB', 'Rocket Lab'), row('IONQ', 'IonQ Inc', 'grant')]);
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
