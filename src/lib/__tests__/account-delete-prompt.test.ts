import { describe, expect, it } from 'vitest';
import { DELETE_ACCOUNT_PROMPT } from '../account-delete-prompt';

describe('the account delete prompt', () => {
  it('says STOP ends the Telegram briefings that deleting leaves running, and names /forget and /leave', () => {
    expect(DELETE_ACCOUNT_PROMPT).toContain('Deleting does not end Telegram briefings signed up for without signing in');
    expect(DELETE_ACCOUNT_PROMPT).toContain('STOP there ends them, and /forget then deletes the sign-up.');
    expect(DELETE_ACCOUNT_PROMPT).toContain('/leave');
  });
});
