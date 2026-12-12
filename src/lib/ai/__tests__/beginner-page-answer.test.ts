import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { buildGrounding, deriveTone } from '../chat-context';
import { CHAT_ANSWER, type ChatInput } from '../prompts/chat';

const dashboard = buildGrounding(demoDashboardData, new Date('2026-12-11T01:00:00Z'), undefined, { screen: '/trades' });
const input: ChatInput = {
  conversation: [{ role: 'user', content: "I'm new. What is this screen?" }],
  actionsEnabled: false,
  tone: deriveTone({ experienceLevel: 'beginner' }),
  limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '',
};

describe('beginner page answer wording', () => {
  it('removes the promotional conclusion from the observed Trade log style reply', () => {
    const rendered = CHAT_ANSWER.render(input);
    const reply = CHAT_ANSWER.check('The trade log records your trades. The scan shows the most compelling stock ideas.', input, rendered);
    expect(reply.status).toBe('ok');
    expect(reply.value?.text).toBe('The trade log records your trades. The scan shows the names Lyra tracks.');
    expect(reply.flags).toContain('beginner_page_hype');
  });

  it('rephrases both terms and leaves ordinary page explanations alone', () => {
    const rendered = CHAT_ANSWER.render(input);
    const reply = CHAT_ANSWER.check('These are compelling stock ideas. The Trade log records your buys and sells.', input, rendered);
    expect(reply.value?.text).not.toMatch(/compelling|stock ideas/i);
    const ordinary = CHAT_ANSWER.check('The Trade log records your buys and sells.', input, rendered);
    expect(ordinary.value?.text).toBe('The Trade log records your buys and sells.');
    expect(ordinary.flags).not.toContain('beginner_page_hype');
  });

  it('keeps the page specific scope and mature tone separate', () => {
    const rendered = CHAT_ANSWER.render(input);
    const mature = CHAT_ANSWER.check('A compelling case.', { ...input, tone: deriveTone({ experienceLevel: 'advanced' }) }, rendered);
    expect(mature.value?.text).toBe('A compelling case.');
    const noPage = CHAT_ANSWER.check('A compelling case.', { ...input, dashboard: '' }, rendered);
    expect(noPage.value?.text).toBe('A compelling case.');
  });
});
