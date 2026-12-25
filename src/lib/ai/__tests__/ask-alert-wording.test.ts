/**
 * A request for a price alert that code did not read reaches a model. Its instructions hand the
 * reader the sentence that code does read, so the two must agree: the form the model is told to
 * give is one alertRequest turns into a level, and an answer that gives it is shown whole.
 */
import { describe, expect, it } from 'vitest';
import { alertRequest } from '../alert-request';
import { numeralsIn } from '../guardrails/prose';
import { CHAT_ANSWER, type ChatInput } from '../prompts/chat';

const input: ChatInput = {
  conversation: [{ role: 'user', content: 'ping me when Nvidia gets under 150 or so' }],
  actionsEnabled: false,
  tone: '',
  limits: '',
  dashboard: 'NVDA: score 54.',
  research: '',
  card: '',
  deviceBook: '',
  history: '',
  docs: '',
};
const rendered = CHAT_ANSWER.render(input);
/** The sentence the instructions tell a model to hand over, as written there. */
const form = rendered.system.match(/"(Tell me if NAME [^"]+ PRICE)"/)?.[1] ?? '';

describe('the price alert sentence a model hands to the reader', () => {
  it('is one that code reads, falling and rising, with or without a dollar sign', () => {
    expect(form).toBe('Tell me if NAME drops below PRICE');
    expect(alertRequest(form.replace('NAME', 'NVDA').replace('PRICE', '$150'))).toMatchObject({ said: 'NVDA', level: 150, side: 'below' });
    expect(alertRequest(form.replace('NAME', 'Nvidia').replace('PRICE', '150'))).toMatchObject({ said: 'Nvidia', level: 150, side: 'below' });
    expect(rendered.system).toContain('(or "rises above")');
    expect(alertRequest(form.replace('NAME', 'AMD').replace('drops below', 'rises above').replace('PRICE', '$95'))).toMatchObject({ said: 'AMD', level: 95, side: 'above' });
  });

  it.each([
    'I cannot set that from here, but Lyra can. Send it as one plain sentence and Lyra will answer it itself: "Tell me if NVDA drops below $150".',
    'Send this as its own message and Lyra will set it up: Tell me if NVDA drops below 150.',
    'Lyra reads a price alert from one plain sentence. Try: "Tell me if NVDA rises above $150".',
  ])('is shown whole when a model gives it: %s', (answer) => {
    const checked = CHAT_ANSWER.check(`${answer}\nFOLLOW_UPS: What is the score for NVDA?`, input, rendered);
    expect(checked.status).toBe('ok');
    expect(checked.value?.text).toBe(answer);
    expect(checked.flags).toEqual([]);
  });

  it('puts no figure of its own in the instructions, so it gives an answer none to repeat', () => {
    // Every numeral in the system prompt is one an answer may state. The figures here are the scan's and the reader's.
    const bare = CHAT_ANSWER.render({ ...input, dashboard: 'none', conversation: [{ role: 'user', content: 'hello' }] }).system;
    const from = bare.indexOf('SEVERAL RECORDS ON ONE NAME');
    const to = bare.indexOf('You cannot take actions');
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    expect(numeralsIn(bare.slice(from, to))).toEqual([]);
  });
});
