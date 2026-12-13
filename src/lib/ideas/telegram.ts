/**
 * /idea on Telegram: a friend suggests a change and, if they say yes to the exact words, it becomes a
 * public GitHub issue. Nothing is stored between the two steps: the preview message itself holds the
 * words, and only the bot's own buttons carry `idea:` data. Inert until the founder sets the token.
 */
import { deliverFeedback, issuesOn } from '@/lib/feedback';
import { rateLimitShared } from '@/lib/ratelimit';
import { publicFirstName, publicText, type Personal } from './public-text';

export const IDEA_PREFIX = 'idea:';
export const IDEAS_PER_DAY = 3;
const RULE = '———';

type Keyboard = { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> };

export const ideaRow = (): Array<{ text: string; callback_data: string }> => [{ text: 'Suggest a change', callback_data: `${IDEA_PREFIX}ask` }];

/** The keyboard with "Suggest a change" under it, once suggestions can be posted. */
export function withIdeaRow<T extends { inline_keyboard: unknown[][] }>(keyboard: T): T {
  return issuesOn() ? ({ ...keyboard, inline_keyboard: [...keyboard.inline_keyboard, ideaRow()] } as T) : keyboard;
}

export const IDEA_HOW = [
  'Write it after the command, like:',
  '/idea show the week ahead in the morning read',
  'You see exactly what would be posted before anything is.',
].join('\n');

export interface IdeaReply {
  text: string;
  keyboard?: Keyboard;
}

/** The words after /idea, or null when the message is not that command. */
export function ideaWords(text: string): string | null {
  const match = /^\/idea(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  return match ? (match[1] ?? '').trim() : null;
}

export function previewIdea(words: string, personal: Personal, firstName: string): IdeaReply {
  const clean = publicText(words, personal);
  if (!clean.replace(/\[[a-z]+ removed\]/g, '').trim()) return { text: IDEA_HOW };
  const name = publicFirstName(firstName);
  return {
    text: [
      'This would be posted on GitHub, where anyone can read it.',
      'Lyra cannot spot every name, so read it first.',
      ...(personal.privateRoute ? ['To send it only to the owners instead, use /feedback.'] : []),
      RULE,
      clean,
      RULE,
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [{ text: 'Post without my name', callback_data: `${IDEA_PREFIX}post` }],
        ...(name ? [[{ text: `Post as ${name}`, callback_data: `${IDEA_PREFIX}named` }]] : []),
        [{ text: 'Cancel', callback_data: `${IDEA_PREFIX}no` }],
      ],
    },
  };
}

/** The words between the two rules of a preview message. */
export function previewedWords(message: string): string | null {
  const from = message.indexOf(`${RULE}\n`);
  const to = message.lastIndexOf(`\n${RULE}`);
  return from >= 0 && to > from ? message.slice(from + RULE.length + 1, to).trim() || null : null;
}

export interface IdeaTap {
  data: string;
  chatId: string;
  messageId: number;
  messageText: string;
  firstName: string;
}

/** A tap on a preview button. `done` says the buttons should come off the message. */
export async function ideaTap(tap: IdeaTap, nowMs: number = Date.now()): Promise<IdeaReply & { done: boolean }> {
  const what = tap.data.slice(IDEA_PREFIX.length);
  if (what === 'ask') return { text: IDEA_HOW, done: false };
  if (what === 'no') return { text: 'Cancelled.\nNothing was posted.', done: true };
  const words = previewedWords(tap.messageText);
  if ((what !== 'post' && what !== 'named') || !words || !issuesOn()) return { text: 'That could not be posted.\nSend /idea again.', done: false };
  // One preview posts once, however fast it is tapped.
  const once = await rateLimitShared(`${tap.chatId}:${tap.messageId}`, { scope: 'idea_once', capacity: 1, windowMs: 7 * 86_400_000 }, nowMs);
  if (!once.allowed) return { text: 'That one has already been sent.', done: true };
  const daily = await rateLimitShared(`chat:${tap.chatId}`, { scope: 'idea_day', capacity: IDEAS_PER_DAY, windowMs: 86_400_000 }, nowMs);
  if (!daily.allowed) return { text: `That is ${IDEAS_PER_DAY} suggestions today, the daily limit.\nSend it again tomorrow.`, done: true };
  const delivery = await deliverFeedback({
    type: 'idea',
    message: words,
    publicMessage: words,
    signedBy: what === 'named' ? publicFirstName(tap.firstName) : '',
    email: '',
    fromFriend: true,
  });
  return delivery.url
    ? { text: `Posted.\nThank you.\n${delivery.url}`, done: true }
    : { text: 'GitHub did not take it.\nSend /idea again in a minute.', done: true };
}
