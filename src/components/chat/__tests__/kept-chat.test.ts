import { beforeEach, describe, expect, it } from 'vitest';
import { rememberPage, rememberedPage } from '@/components/chat/ask-from';
import { cameFrom } from '@/components/chat/came-from';
import { cardChatReader, forgetCardChats } from '@/components/chat/card-answers';
import { answerReady, askPageOpen, forgetChat, joinChat, keepChat, keptChat, newChatId, settleChat, type KeptChat } from '@/components/chat/kept-chat';

const chat = (words: string[], more: Partial<KeptChat> = {}): KeptChat => ({
  id: newChatId(),
  messages: words.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content })),
  suggestions: [], codeNext: {}, nextLink: null, failed: null, bookInChat: false, reading: false, startedAt: 1, sendFrom: 0, signedIn: true, ...more,
});
const words = () => keptChat()?.messages.map((m) => m.content);

beforeEach(() => forgetChat());

describe('the conversation kept for the Ask page', () => {
  it('takes an answer that comes after the reader has left, and says it is ready until the page is opened', () => {
    const asked = chat(['What is RSI?'], { reading: true });
    keepChat(asked, cardChatReader());
    expect(answerReady()).toBe(false);
    settleChat(asked.id, { role: 'assistant', content: 'A measure of recent moves.' });
    expect(words()).toEqual(['What is RSI?', 'A measure of recent moves.']);
    expect(answerReady()).toBe(true);
    const close = askPageOpen();
    expect(answerReady()).toBe(false);
    close();
    expect(answerReady()).toBe(false);
  });

  it('says nothing is ready when the answer came with the page open', () => {
    const asked = chat(['What is RSI?'], { reading: true });
    keepChat(asked, cardChatReader());
    const close = askPageOpen();
    settleChat(asked.id, { role: 'assistant', content: 'A measure.' });
    close();
    expect(answerReady()).toBe(false);
  });

  it('drops an answer to a chat the reader has since replaced', () => {
    const first = chat(['One'], { reading: true });
    keepChat(first, cardChatReader());
    keepChat(chat(['Two'], { reading: true }), cardChatReader());
    settleChat(first.id, { role: 'assistant', content: 'For one' });
    expect(words()).toEqual(['Two']);
  });

  it('is gone after a sign-out, with the answer still on its way and the page it was opened from', () => {
    rememberPage('/tickers/QZXW');
    const asked = chat(['How is my portfolio?'], { reading: true });
    const reader = cardChatReader();
    keepChat(asked, reader);
    forgetCardChats();
    settleChat(asked.id, { role: 'assistant', content: 'You hold QZXW.' });
    keepChat(asked, reader);
    expect(keptChat()).toBeNull();
    expect(answerReady()).toBe(false);
    expect(rememberedPage()).toBeNull();
  });

  it('joins a panel chat to the end, and marks where the turns to send begin', () => {
    keepChat(chat(['One', 'First answer']), cardChatReader());
    const panel = chat(['Two', 'Second answer']);
    joinChat(panel, cardChatReader());
    joinChat(panel, cardChatReader());
    expect(words()).toEqual(['One', 'First answer', 'Two', 'Second answer']);
    expect(keptChat()!.sendFrom).toBe(2);
  });

  it('does not join a chat given while signed in to one from someone signed out', () => {
    keepChat(chat(['Mine', 'You hold QZXW.']), cardChatReader());
    joinChat(chat(['Two', 'Second answer'], { signedIn: false }), cardChatReader());
    expect(words()).toEqual(['Two', 'Second answer']);
  });
});

describe('the page Ask was opened from', () => {
  it('is named as the reader knows it, with the stock when it is a stock page', () => {
    rememberPage('/tickers/QZXW');
    expect(cameFrom()).toMatchObject({ path: '/tickers/QZXW', name: 'QZXW', symbol: 'QZXW' });
    rememberPage('/calendar');
    expect(cameFrom()).toMatchObject({ name: 'Calendar', symbol: null });
    rememberPage('/ask');
    expect(cameFrom()).toMatchObject({ name: 'Calendar' });
  });

  it('is nothing for Home and for an address with no page', () => {
    rememberPage('/');
    expect(cameFrom()).toBeNull();
    rememberPage('/no-such-page');
    expect(cameFrom()).toBeNull();
  });
});
