import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicFirstName, publicText } from '../public-text';
import { ideaTap, ideaWords, previewIdea, previewedWords, withIdeaRow } from '../telegram';

const posted: Array<{ title: string; body: string; labels: string[] }> = [];
let chat = 0;

beforeEach(() => {
  posted.length = 0;
  vi.stubEnv('GITHUB_FEEDBACK_TOKEN', 'test-token');
  vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
  vi.stubEnv('SLACK_FEEDBACK_WEBHOOK_URL', '');
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    posted.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ html_url: 'https://github.example/issues/1' }), { status: 201 });
  });
  chat += 1;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const tap = (data: string, messageText: string, messageId = 1) => ideaTap({ data, chatId: `c${chat}`, messageId, messageText, firstName: 'Sam' });

describe('what a suggestion looks like in public', () => {
  it('takes out links, addresses, amounts, long numbers, held tickers and known names', () => {
    const out = publicText('Sam here, mail sam@example.com or https://t.me/x?start=abc - I put $12,500 in NVDA, 300 shares, call 0412 345 678, chat 123456789', {
      names: ['Sam'],
      tickers: ['NVDA'],
    });
    for (const gone of ['Sam', 'example.com', 't.me', '12,500', 'NVDA', '300 shares', '0412', '123456789']) expect(out).not.toContain(gone);
  });

  it('leaves ordinary words alone, including ones that are also short tickers', () => {
    expect(publicText('Show it on one line for all of us', { tickers: ['ON', 'IT', 'ALL'] })).toBe('Show it on one line for all of us');
  });

  it('keeps only letters of a first name', () => {
    expect(publicFirstName('Sam 🚀 Lee')).toBe('Sam');
    expect(publicFirstName('<@123>')).toBe('');
  });
});

describe('/idea', () => {
  it('reads the command and nothing else', () => {
    expect(ideaWords('/idea  show the week ahead')).toBe('show the week ahead');
    expect(ideaWords('/idea')).toBe('');
    expect(ideaWords('/ideas')).toBeNull();
    expect(ideaWords('I have an idea')).toBeNull();
  });

  it('shows the exact words first and posts nothing until a yes, with no name unless chosen', async () => {
    const preview = previewIdea('put the week ahead in the morning read', {}, 'Sam');
    expect(posted).toHaveLength(0);
    expect(preview.keyboard!.inline_keyboard.flat().map((button) => button.text)).toEqual(['Post without my name', 'Post as Sam', 'Cancel']);
    expect(previewedWords(preview.text)).toBe('put the week ahead in the morning read');
    const reply = await tap('idea:post', preview.text);
    expect(reply.text).toContain('https://github.example/issues/1');
    expect(posted).toHaveLength(1);
    expect(posted[0]!.body).toContain('put the week ahead in the morning read');
    expect(posted[0]!.body).not.toContain('Sam');
    expect(posted[0]!.labels).toContain('from-a-friend');
  });

  it('adds the first name only on that button, and one preview posts once', async () => {
    const preview = previewIdea('a darker chart', {}, 'Sam');
    await tap('idea:named', preview.text);
    expect((await tap('idea:post', preview.text)).text).toContain('already been sent');
    expect(posted).toHaveLength(1);
    expect(posted[0]!.body).toContain('by Sam');
  });

  it('stops at three a day', async () => {
    const preview = previewIdea('one more thing', {}, 'Sam');
    for (const id of [1, 2, 3]) await tap('idea:post', preview.text, id);
    expect((await tap('idea:post', preview.text, 4)).text).toContain('daily limit');
    expect(posted).toHaveLength(3);
  });

  it('cancels without posting', async () => {
    expect((await tap('idea:no', 'x')).text).toContain('Nothing was posted');
    expect(posted).toHaveLength(0);
  });

  it('is inert until the token exists', async () => {
    vi.stubEnv('GITHUB_FEEDBACK_TOKEN', '');
    const keyboard = { inline_keyboard: [[{ text: 'Why?' }]] };
    expect(withIdeaRow(keyboard)).toBe(keyboard);
    const reply = await tap('idea:post', previewIdea('anything', {}, 'Sam').text);
    expect(reply.text).toContain('could not be posted');
    expect(posted).toHaveLength(0);
  });
});
