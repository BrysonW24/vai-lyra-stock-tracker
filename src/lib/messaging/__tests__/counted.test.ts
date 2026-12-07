import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typeForGenerator, typeForNotification } from '@/lib/messaging/ledger';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('the workers count what they send, and the types are named', () => {
  it('no worker sends a message without counting it', () => {
    const folder = 'workers/stock_scanner';
    const senders = readdirSync(join(process.cwd(), folder))
      .filter((file) => file.endsWith('.py') && file !== 'telegram.py')
      .filter((file) => /send_telegram_message\(|= send_email\(/.test(read(`${folder}/${file}`)));
    expect(senders.length).toBeGreaterThan(0);
    expect(senders.filter((file) => !read(`${folder}/${file}`).includes('count_send('))).toEqual([]);
  });

  it('names the type of a routed event and of a rated message', () => {
    expect(typeForNotification('ai_briefing')).toBe('briefing');
    expect(typeForNotification('portfolio_price_move')).toBe('alert');
    expect(typeForNotification('test_notification')).toBeNull();
    expect(typeForGenerator('morning_guide')).toBe('morning_guide');
    expect(typeForGenerator('content_judge')).toBeNull();
  });
});
