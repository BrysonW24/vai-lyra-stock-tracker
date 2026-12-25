/** What the account is asked to lose, as the delete sheet's first line. */
export const DELETE_ACCOUNT_ASK = 'Permanently delete your Lyra account and what it holds (profile, settings, watchlist, practice trade history)?';

/** The sheet's red notice. */
export const DELETE_ACCOUNT_LOSS = 'This cannot be undone.';

/** What deleting leaves behind, one sentence to a line. */
export const DELETE_ACCOUNT_LEAVES = [
  'What is held under a Telegram chat goes too only if that chat was connected with Connect Telegram and you have not sent STOP there since.',
  'Otherwise your circle record stays until you send /leave in that chat.',
  'Deleting does not end Telegram briefings signed up for without signing in, in a chat not connected that way: STOP there ends them, and /forget then deletes the sign-up.',
];

/** What the account screen asks before it deletes. It has to say what deleting leaves behind. */
export const DELETE_ACCOUNT_PROMPT = [`${DELETE_ACCOUNT_ASK} ${DELETE_ACCOUNT_LOSS}`, ...DELETE_ACCOUNT_LEAVES].join(' ');
