/**
 * The circle's words and buttons on Telegram. Plain text unless a renderer escapes its inputs.
 *
 * Tone: a friend who follows markets closely - short, specific, never hype, never advice. The owner
 * is named by their own Telegram first name (from their circle record), never hard-coded here.
 */
import { CHECK_IN_ITEMS, checkInOn } from '@/lib/preferences/check-in';
import { cuesOn } from './cues';
import { noticingOn } from './learning';
import { escapeHtml } from '@/lib/notifications/telegram-templates';
import { RESEARCH_SUFFIX } from '@/lib/notifications/templates';
import { PILOT_OPENING } from '@/lib/pilot';
import { SIZE_TICKS, type CapTier } from '@/lib/preferences/profile';
import type { Tally } from '@/lib/preferences/requests';
import { CIRCLE_TOPICS, type CircleMember, type CircleTopic } from './store';

export const NOT_ADVICE = 'Research, not financial advice.';

/** Said wherever someone chooses what to follow, so a choice never reads as coverage Lyra does not have. */
export const PILOT_LINE =
  `${PILOT_OPENING} It follows a set of US tech names closely, plus news it can source. A size with nothing behind it sends nothing yet. Ask for more with /tickers.`;

/** When the scheduled reads arrive, in Sydney time all year (circle-reads.yml fires for both halves of daylight saving). */
export const READ_TIMES = 'about 8:45am and 7:15pm Sydney';

/**
 * Who sees feedback, by name: every owner gets every note, so a member is told all of them - never
 * one name when there are two.
 */
export function ownersLabel(ownerNames: readonly string[]): string {
  const names = ownerNames.map((name) => name.trim()).filter(Boolean);
  if (names.length === 0) return ownerNames.length > 1 ? 'the people who run this Lyra' : 'the person who runs this Lyra';
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The line a STOP adds to the route's reply: the circle's own part of stopping. */
export const CIRCLE_STOPPED = 'Your circle reads are paused - send /resume to start them again.';

/**
 * The first message of sign-up, in the approved short shape: you are in, when the reads come and how
 * to stop them, that questions are welcome, and the first question (what to follow), answered on the
 * buttons under it.
 * The pilot line stays above that question, where a choice is made. Who sees feedback and where the
 * privacy note is stay word for word as the close, the last words before the research line. `short` is
 * whether the short read is switched on, so the read is called short only when it is. Sent as HTML:
 * every name is escaped.
 */
export function welcomeText(member: CircleMember, ownerNames: readonly string[], short = false): string {
  const name = member.name.trim();
  return [
    `<b>You're in${name ? `, ${escapeHtml(name)}` : ''} 👋</b>`,
    '',
    `${short ? 'A short market read' : 'A market read'} at 8:45am and 7:15pm, Sydney time. /pause stops them.`,
    'Ask me anything, in your own words.',
    PILOT_OPENING,
    '<b>First: what do you follow?</b>',
    // Word for word as it has always been said: a privacy sentence is never cut to fit a drawing.
    `Feedback goes to ${escapeHtml(ownersLabel(ownerNames))}, with your first name. /privacy explains what we keep.`,
    `<i>${RESEARCH_SUFFIX}</i>`,
  ].join('\n');
}

/**
 * Help, as the 21 Dec mock draws it: ask in your own words, the four things people reach for, and the way out.
 * Telegram HTML. Every other command is one tap deeper, under "All commands" (HELP_TEXT).
 */
export const HELP_HTML = [
  '<b>Just ask, in your own words</b>',
  '"Why is Korea down?"',
  '',
  '/read the latest read · /hold add a share',
  '/pause stop the reads · STOP stop everything',
  '<i>Research, not advice.</i>',
].join('\n');

/** Under Help: the full list, sent in the chat. */
export const HELP_KEYBOARD = { inline_keyboard: [[{ text: 'All commands', callback_data: 'cl:hc' }]] };

/** Every command a member has, in the words Help used before it was shortened. */
export const HELP_TEXT = [
  '🧭 Your Lyra circle',
  'Ask a question here, like “What moved in Asia?”',
  '',
  '/world  Market snapshot',
  '/read  Latest read',
  '/me  Your choices and names',
  '/topics  What to follow',
  '/sizes  Company sizes',
  '/tickers  Request coverage',
  '',
  '🔔 Your messages',
  '/pause  Pause reads',
  '/resume  Resume reads',
  '/feedback  Send a note to the owners',
  '/privacy  What Lyra keeps',
  '',
  'Send STOP to pause reads and disconnect alerts.',
  NOT_ADVICE,
].join('\n');

export function privacyText(ownerNames: readonly string[]): string {
  return [
    'What Lyra keeps about you, and who sees it:',
    '',
    '- Your first name, the topics and company sizes you follow, the tickers you added, which reads you chose and, until you finish signing up, which step you are on. Kept until you /leave.',
    '- Names you mute with the button under a read. Kept until you /leave.',
    '- What you ask for with /tickers. The owners see how many people asked for each, not who. Kept until you /leave.',
    ...(checkInOn() ? ['- What you tick at the one-time check-in (/checkin). Kept until you /leave.'] : []),
    ...(cuesOn() ? ['- Which "take a look" notes you were sent (14 days).'] : []),
    ...(noticingOn() ? ['- Which tickers you ask about (14 days), so one you ask about often can show in your reads (30 days). /me shows it, clears it or switches it off.'] : []),
    '- The last 12 messages of this chat, so I can follow a conversation. Each is used for 7 days at most, and /forget wipes them.',
    "- Your 👍/👎 on each read, kept 90 days. The owners see how many of each a read got, not who gave them - but a reason you tap after a 👎 reaches them with your first name.",
    `- Feedback: what you send with /feedback and a reason you tap under a read - your own words or the reason's label, with your first name. ${ownersLabel(ownerNames)} ${ownerNames.length > 1 ? 'see' : 'sees'} those, and nothing else you write here. A reply to a read is a question for me, and only you see the answer.`,
    '- Your question, our recent messages and the market figures it needs (including your tickers, never your name) are sent to the free AI service that writes the answer (Groq or Cloudflare, running open-source models). Cloudflare says it does not keep them; Groq keeps logs for up to 30 days and does not train on them.',
    '- For the note at the top of your read, the topics you follow and the tickers you hold, with their moves, go to the same service, never your name.',
    '',
    'Other members never see your chat, your tickers or your feedback. /leave deletes your record, your chat, your /tickers requests and your 👍/👎; feedback notes you sent stay with the owners.',
  ].join('\n');
}

export const OWNER_TEXT = [
  '🔑 Owner tools',
  '/invite  Invite a friend',
  '/members  See who joined',
  '/feedbacks  Feedback and ratings',
  '/requests  Coverage requests',
  '',
  'Type /announce with a note to send it to everyone. Use /kick or /demote with a member number.',
].join('\n');

export function sizeKeyboard(selected: readonly CapTier[]): { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } {
  const rows = SIZE_TICKS.map((tier) => [{ text: `${selected.includes(tier.id) ? '✅ ' : ''}${tier.label}`, callback_data: `cl:c:${tier.id}` }]);
  rows.push([{ text: 'Done', callback_data: 'cl:cd' }]);
  return { inline_keyboard: rows };
}

export function sizesLine(selected: readonly CapTier[]): string {
  const labels = SIZE_TICKS.filter((tier) => selected.includes(tier.id)).map((tier) => tier.label);
  return labels.length ? labels.join(', ') : 'any size (none chosen)';
}

/** What a tick changes in a circle read today, said the same way everywhere. */
export function sizesEffect(selected: readonly CapTier[]): string {
  return selected.includes('penny')
    ? 'your reads list the scanned shares under US$5; company sizes do not sort them yet'
    : 'reads are not sorted by size yet';
}

/** The same, as a sentence after "Saved: ...". */
export function savedSizesNote(selected: readonly CapTier[]): string {
  const effect = sizesEffect(selected);
  return `${effect.charAt(0).toUpperCase()}${effect.slice(1)}.`;
}

export const SIZES_QUESTION = `Which company sizes? Tap any, then Done.\n\n${SIZE_TICKS.map((tier) => `${tier.label}: ${tier.plain}`).join('\n')}`;

// --- the rest of sign-up: names, which reads, and what was understood -------------------------------

export function namesQuestion(holdings: readonly string[]): string {
  const now = holdings.length ? `\n\nNow: ${holdings.join(', ')}. A new list replaces it.` : '';
  return `Which names do you hold? Type the tickers, the way Yahoo writes them: NVDA CBA.AX 005930.KS. They come first in your reads.${now}`;
}

export function unknownNames(words: readonly string[]): string {
  return `I did not recognise ${words.join(', ')}, so nothing is saved. Which tickers do you hold? Put a $ in front of one I do not know ($SOFI), or add its exchange (CBA.AX).`;
}

export function skipNamesKeyboard(holdings: readonly string[]) {
  return { inline_keyboard: [[{ text: holdings.length ? 'Keep these' : 'Skip', callback_data: 'cl:sn' }]] };
}

export const READS_QUESTION = `Which reads do you want? Morning is about 8:45am Sydney, evening about 7:15pm.`;

export const READS_KEYBOARD = {
  inline_keyboard: [
    [{ text: 'Both', callback_data: 'cl:sr:b' }],
    [{ text: 'Morning only', callback_data: 'cl:sr:m' }],
    [{ text: 'Evening only', callback_data: 'cl:sr:e' }],
    [{ text: 'Change topics', callback_data: 'cl:ch' }],
  ],
};

export function understoodText(member: CircleMember): string {
  const reads = member.reads.morning && member.reads.evening ? 'morning and evening' : member.reads.morning ? 'morning only' : 'evening only';
  return [
    '📬 Your reads',
    '',
    `Following: ${topicsLine(member.topics)}`,
    ...(member.capTiers?.length ? [`Company sizes: ${sizesLine(member.capTiers)} (${sizesEffect(member.capTiers)})`] : []),
    `Your names: ${member.holdings.length ? member.holdings.join(', ') : 'none added'}`,
    `Reads: ${reads}${member.paused ? ' (paused until /resume)' : ''}`,
  ].join('\n');
}

/** Under a reply that could not be written because the free AI was busy: one tap asks the same question again. */
export const ASK_AGAIN_KEYBOARD = { inline_keyboard: [[{ text: 'Ask again', callback_data: 'cl:aa' }]] };

export const UNDERSTOOD_KEYBOARD = {
  inline_keyboard: [
    [{ text: 'Looks right', callback_data: 'cl:ok' }],
    [{ text: 'Change', callback_data: 'cl:ch' }],
  ],
};

/** What people asked Lyra to cover, for the owners: how many asked, never who. */
export function requestsText(tally: Tally): string {
  const lines = [
    ...tally.symbols.slice(0, 20).map((entry) => `${entry.symbol} - ${entry.readers}`),
    ...tally.tiers.map((entry) => `${SIZE_TICKS.find((tier) => tier.id === entry.tier)?.label ?? entry.tier} (size) - ${entry.readers}`),
  ];
  return lines.length ? `Asked for, by number of people:\n${lines.join('\n')}` : 'Nobody has asked for more coverage yet.';
}

export function topicKeyboard(selected: readonly CircleTopic[]): { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } {
  const buttons = CIRCLE_TOPICS.map((topic) => ({
    text: `${selected.includes(topic.id) ? '✅' : topic.emoji} ${topic.label}`,
    callback_data: `cl:t:${topic.id}`,
  }));
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([{ text: 'Done', callback_data: 'cl:td' }]);
  return { inline_keyboard: rows };
}

/** What a read's buttons become once it is rated. The read id stays on the button, so a reply to the read still says which read it is about. */
export function notedKeyboard(readId: string): { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } {
  return { inline_keyboard: [[{ text: '✓ Noted - thank you', callback_data: `cl:n:${readId}` }]] };
}

type Button = { text: string; callback_data: string } | { text: string; url: string };

/**
 * The buttons under a scheduled read: 👍, then the four every scheduled message carries - Why?, Mute a
 * name, Less like this, Open in Lyra. "Less like this" is the thumbs-down, followed by its reason.
 */
export function rateKeyboard(readId: string, appUrl: string | null = null): { inline_keyboard: Button[][] } {
  const last: Button[] = [{ text: 'Less like this', callback_data: `cl:r:${readId}:d` }];
  if (appUrl) last.push({ text: 'Open in Lyra', url: appUrl });
  return {
    inline_keyboard: [
      [{ text: '👍 Useful', callback_data: `cl:r:${readId}:u` }],
      [{ text: 'Why?', callback_data: `cl:w:${readId}` }, { text: 'Mute a name', callback_data: `cl:m:${readId}` }],
      last,
    ],
  };
}

export function muteKeyboard(readId: string, symbols: readonly string[]): { inline_keyboard: Button[][] } {
  const buttons = symbols.map((symbol) => ({ text: symbol, callback_data: `cl:x:${readId}:${symbol}` }));
  const rows: Button[][] = [];
  for (let i = 0; i < buttons.length; i += 4) rows.push(buttons.slice(i, i + 4));
  return { inline_keyboard: rows };
}

/** Why this read, in this order, for this person - from their own record, nothing guessed. */
export function whyThisText(member: CircleMember, short = false): string {
  const shown = member.holdings.filter((symbol) => !(member.muted ?? []).includes(symbol));
  // The short read (short-reads.ts) has one order of markets for everyone, so it promises no order of the member's own.
  const order = short ? 'It is the short read, with the markets in the same order for everyone.' : member.topics.length ? `Markets you follow (${topicsLine(member.topics)}) come first.` : 'You have not chosen topics, so markets are in the usual order.';
  return [
    "You get this because you are in Lyra's circle with the scheduled reads on.",
    order,
    shown.length ? `Your names priced in it: ${shown.join(', ')}.` : 'It carries none of your names.',
    short ? 'Change it with /hold or /pause.' : 'Change it with /topics, /hold or /pause.',
  ].join('\n');
}

export const WHY_REASONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'long', label: 'Too long' },
  { id: 'short', label: 'Too thin' },
  { id: 'late', label: 'Too late' },
  { id: 'wrong', label: 'Something was wrong' },
  { id: 'more', label: 'Not my markets' },
  { id: 'other', label: 'Something else' },
];

export function whyKeyboard(readId: string): { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> } {
  const buttons = WHY_REASONS.map((reason) => ({ text: reason.label, callback_data: `cl:y:${readId}:${reason.id}` }));
  return { inline_keyboard: [buttons.slice(0, 3), buttons.slice(3)] };
}

export function topicsLine(topics: readonly CircleTopic[]): string {
  const labels = CIRCLE_TOPICS.filter((topic) => topics.includes(topic.id)).map((topic) => topic.label);
  return labels.length ? labels.join(', ') : 'everything (no topics chosen)';
}

export const CHECK_IN_TEXT = 'One question, asked once: what would be useful from Lyra? Tap any, then Done. It decides what I report on, never what to buy or sell. /checkin changes it any time.';

export function checkInKeyboard(ticks: readonly string[]) {
  const rows = CHECK_IN_ITEMS.map((item) => [{ text: `${ticks.includes(item.id) ? '✅ ' : ''}${item.label}`, callback_data: `cl:k:${item.id}` }]);
  rows.push([{ text: 'Done', callback_data: 'cl:kd' }]);
  return { inline_keyboard: rows };
}

export function offerNoticedText(symbol: string): string {
  return `You have asked about ${symbol} a few times lately, so your reads now show it under "You have been asking about" for 30 days. Add it to your names?`;
}

export function offerNoticedKeyboard(symbol: string) {
  return {
    inline_keyboard: [
      [{ text: 'Yes, add it', callback_data: `cl:ly:${symbol}` }, { text: 'No', callback_data: `cl:ln:${symbol}` }],
      [{ text: 'Stop noticing', callback_data: 'cl:lo' }],
    ],
  };
}

export function meKeyboard(member: CircleMember) {
  if (member.learning === false) return { inline_keyboard: [[{ text: 'Notice what I ask about', callback_data: 'cl:li' }]] };
  const clear = member.noticed?.length || member.asked?.length ? [[{ text: 'Clear what you noticed', callback_data: 'cl:lc' }]] : [];
  return { inline_keyboard: [...clear, [{ text: 'Stop noticing', callback_data: 'cl:lo' }]] };
}

export function meText(member: CircleMember, noticed: readonly string[] = []): string {
  return [
    `Name: ${member.name || '(none)'}${member.role === 'owner' ? ' (owner)' : ''}`,
    `Following: ${topicsLine(member.topics)}`,
    `Company sizes: ${sizesLine(member.capTiers ?? [])}`,
    `Holdings: ${member.holdings.length ? member.holdings.join(', ') : 'none yet - add them with /hold NVDA CBA.AX'}`,
    `Twice-daily reads: ${member.paused ? 'paused (/resume)' : 'on (/pause to stop)'}`,
    ...(noticingOn() ? [`Noticed from your questions: ${member.learning === false ? 'off' : noticed.length ? noticed.join(', ') : 'nothing yet'}`] : []),
  ].join('\n');
}

/** Members in the one order /members numbers them and /kick and /demote read the number from: by when they joined. */
export function membersInOrder(members: readonly CircleMember[]): CircleMember[] {
  return [...members].sort((a, b) => (a.joinedAt === b.joinedAt ? (a.chatId < b.chatId ? -1 : 1) : a.joinedAt < b.joinedAt ? -1 : 1));
}

/** A member list for the owner: numbered names and roles only - never anyone's tickers or chat. */
export function membersText(members: readonly CircleMember[]): string {
  if (!members.length) return 'No members yet.';
  return [
    `${members.length} in the circle:`,
    ...membersInOrder(members).map((member, index) => `${index + 1}. ${member.name || 'unnamed'}${member.role === 'owner' ? ' (owner)' : ''}${member.paused ? ' - reads paused' : ''}`),
    '',
    '/kick 3 removes number 3; /demote 2 takes an owner back to a member.',
  ].join('\n');
}

/** A feedback note as the owner receives it, as HTML. */
export function feedbackForOwnerHtml(note: { name: string; text: string; via: string; readId: string | null; about?: string }): string {
  const where = note.via === 'rating' ? 'tapped under a read' : note.via === 'reply' ? 'replied to a read' : note.via === 'conversation' ? 'said in chat' : 'sent with /feedback';
  const about = note.about && note.about !== 'other' ? `, ${escapeHtml(note.about)}` : '';
  return `💬 <b>Feedback from ${escapeHtml(note.name || 'a member')}</b> (${where}${about}${note.readId ? `, read ${escapeHtml(note.readId)}` : ''}):\n${escapeHtml(note.text)}`;
}

/** Telegram's limit is 4,096 characters; the owner's listing stays well inside it, measured after escaping. */
const OWNER_LISTING_CHARS = 3_800;
const LISTED_NOTE_CHARS = 400;

/**
 * The owners' view of feedback: how the recent reads were rated (counts only), then the newest notes
 * that fit - each cut to a few hundred characters, whole notes only, never a cut inside a tag.
 */
export function feedbacksHtml(
  notes: ReadonlyArray<{ name: string; text: string; via: string; readId: string | null }>,
  ratings: ReadonlyArray<{ readId: string; up: number; down: number }>,
  total: number = notes.length,
): string {
  const parts: string[] = [];
  const rated = ratings.filter((entry) => entry.up + entry.down > 0);
  if (rated.length) parts.push(`<b>Recent reads</b>\n${rated.map((entry) => `${escapeHtml(entry.readId)}: 👍 ${entry.up} · 👎 ${entry.down}`).join('\n')}`);
  let length = parts.join('\n\n').length;
  let shown = 0;
  for (const note of notes) {
    const text = note.text.length > LISTED_NOTE_CHARS ? `${note.text.slice(0, LISTED_NOTE_CHARS - 1)}…` : note.text;
    const html = feedbackForOwnerHtml({ ...note, text });
    if (length + html.length + 2 > OWNER_LISTING_CHARS) break;
    parts.push(html);
    length += html.length + 2;
    shown += 1;
  }
  if (!parts.length) return 'No feedback yet.';
  const hidden = Math.max(total, notes.length) - shown;
  if (hidden > 0) parts.push(`<i>${hidden} older note${hidden === 1 ? '' : 's'} not shown.</i>`);
  return parts.join('\n\n');
}
