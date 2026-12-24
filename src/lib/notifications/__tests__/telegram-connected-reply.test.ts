/**
 * What a chat is told the moment it is connected to an account: the approved short message, with the
 * safety line main always sent kept as its last words before the research line.
 */
import { describe, expect, it } from 'vitest';
import { CONNECT_SAFETY_LINE, connectedReply } from '../telegram-account-replies';

describe('the chat-connected message', () => {
  it('reads as the approved message, with the safety line closing it', () => {
    expect(connectedReply('https://lyra.example', false).text).toBe(
      [
        '<b>Telegram is connected ✅</b>',
        '',
        'You get a message when a price crosses a level you set.',
        'Summaries follow your settings.',
        'Your account can download and delete what Lyra holds under this chat.',
        'If you did not just tap Connect Telegram in your own Lyra account, reply STOP now.',
        '<i>Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('keeps the safety line word for word, after everything else the reader is told', () => {
    for (const reads of [true, false]) {
      const lines = connectedReply('https://lyra.example', reads).text.split('\n');
      expect(lines.at(-2)).toBe(CONNECT_SAFETY_LINE);
      expect(lines.at(-1)).toBe('<i>Research, not advice.</i>');
    }
    expect(CONNECT_SAFETY_LINE).toMatch(/reply STOP now\.$/);
  });

  it('says the morning and evening reads when they are switched on for accounts', () => {
    const text = connectedReply('https://lyra.example', true).text;
    expect(text).toContain('\n\nA morning and an evening read arrive at your message times, with alerts on your names.\nSummaries follow your settings.\n');
    expect(text).not.toContain('crosses a level');
  });

  it('promises no alert to an account that is sent none, with reads on or off', () => {
    for (const reads of [true, false]) {
      const text = connectedReply('https://lyra.example', reads, 'briefs').text;
      expect(text).toContain('\n\nYour account gets the daily reads only, so no alert will be sent.\nSummaries follow your settings.\n');
      expect(text).not.toMatch(/crosses a level|alerts on your names/);
    }
  });

  it('with only level alerts off, still says the two reads that come', () => {
    const text = connectedReply('https://lyra.example', true, 'off').text;
    expect(text).toContain('\n\nA morning and an evening read arrive at your message times.\nYour price level alerts are off.\nSummaries follow your settings.\n');
    expect(text).not.toMatch(/no alert will be sent|crosses a level/);
    expect(connectedReply('https://lyra.example', false, 'off').text).toContain('\n\nYour price level alerts are off.\nSummaries follow your settings.\n');
  });

  it('carries one button to the alert settings', () => {
    expect(connectedReply('https://lyra.example', false).keyboard).toEqual({
      inline_keyboard: [[{ text: 'Choose your alerts', url: 'https://lyra.example/account/notifications' }]],
    });
  });

  it('says the way to the settings in words when no button can be made', () => {
    const reply = connectedReply('http://localhost:3000', false);
    expect(reply.keyboard).toBeUndefined();
    expect(reply.text).toContain('Summaries follow your settings.\nChoose your alerts under Account > Notifications.\nYour account can download');
  });

  it('is well-formed markup with nothing from outside in it', () => {
    const text = connectedReply('https://lyra.example', true).text;
    expect(text.match(/<[^>]+>/g)).toEqual(['<b>', '</b>', '<i>', '</i>']);
  });
});
