import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { client } = vi.hoisted(() => ({ client: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: client, createSupabaseServiceClient: () => null }));
vi.mock('@/lib/notifications/chat-proof', () => ({ withProvenTelegram: async (_: unknown, _user: string, rows: { channel_type: string; destination: string }[]) => rows.filter((row) => row.channel_type !== 'telegram' || row.destination === 'proven') }));

const { alertsNow, getHomeAccount, getLevelHold, getTelegramConnected } = await import('@/lib/home-account');
const { alertsLine, SimpleAlerts } = await import('@/components/simple/SimpleAlerts');
const { demoDashboardData } = await import('@/lib/demo-data');

const row = (symbol: string, over: Partial<{ target_price: number | null; movement_alert_pcts: number[] | null; move_steps_already_past: number[] | null }> = {}) => ({
  symbol,
  target_price: null,
  movement_alert_pcts: [],
  ...over,
});
const now = new Date('2026-12-15T00:00:00Z');

describe('Your alerts: the names an alert would go out for now', () => {
  it('keeps a name with the default 20% move still ahead after the smaller sizes have passed', () => {
    const watched = row('AMD', { movement_alert_pcts: null, move_steps_already_past: [-15, -10, -5, 5, 10, 15] });
    expect(alertsNow([watched], null, [], now, true)).toEqual({ state: 'on', names: 1 });
  });

  it('counts each name once, by a level or a move step, with no saved steps meaning the default ones', () => {
    const rows = [
      row('TXN', { target_price: 170 }),
      row('NVDA', { movement_alert_pcts: [-5, 5] }),
      row('NVDA', { target_price: 100 }),
      row('DEFAULT', { movement_alert_pcts: null }),
      row('NONE'),
      row('PAST', { movement_alert_pcts: [5], move_steps_already_past: [5] }),
    ];
    expect(alertsNow(rows, null, [], now, true)).toEqual({ state: 'on', names: 3 });
  });

  it('says it counts price levels while the scanner sends no moves, never that no alerts are on', () => {
    const rows = [row('TXN', { target_price: 170 }), row('NVDA', { movement_alert_pcts: null }), row('AMD', { movement_alert_pcts: [5] })];
    expect(alertsLine(alertsNow(rows, null, [], now))).toBe('Price levels on 1 name');
    expect(alertsLine(alertsNow([...rows, row('MSFT', { target_price: 400 })], null, [], now))).toBe('Price levels on 2 names');
    // Holdings and strong setups still send to this reader.
    expect(alertsLine(alertsNow(rows.slice(1), null, [], now))).toBe('No price levels set');
  });

  it('says why no price level is on: switched off, or on a muted name', () => {
    const rows = [row('TXN', { target_price: 170 })];
    expect(alertsLine(alertsNow(rows, { level_alerts: false }, [], now))).toBe('Price level alerts are off');
    expect(alertsLine(alertsNow([], { level_alerts: false }, [], now))).toBe('No price levels set');
    const mutes = [{ symbol: 'TXN', is_muted: true, muted_until: '2026-12-20T00:00:00Z' }];
    expect(alertsLine(alertsNow(rows, null, mutes, now))).toBe('Price levels are muted');
  });

  it('keeps the words for every alert once moves are sent', () => {
    const rows = [row('NVDA', { movement_alert_pcts: [5] })];
    expect(alertsLine(alertsNow(rows, null, [], now, true))).toBe('On for 1 name');
    expect(alertsLine(alertsNow([], null, [], now, true))).toBe('No alerts on yet');
  });

  it('follows the reader switching a kind off, and a name muted until later', () => {
    const rows = [row('TXN', { target_price: 170 }), row('NVDA', { movement_alert_pcts: [5] })];
    expect(alertsNow(rows, { level_alerts: false }, [], now, true)).toEqual({ state: 'on', names: 1 });
    expect(alertsNow(rows, { level_alerts: false, watchlist_movement_alerts: false }, [], now, true)).toEqual({ state: 'on', names: 0 });
    const mutes = [
      { symbol: 'TXN', is_muted: true, muted_until: '2026-12-20T00:00:00Z' },
      { symbol: 'NVDA', is_muted: true, muted_until: '2026-12-01T00:00:00Z' },
    ];
    expect(alertsNow(rows, null, mutes, now, true)).toEqual({ state: 'on', names: 1 });
  });

  it('leaves out a name the reader turned off, however its letters were saved', () => {
    const rows = [row('TXN', { target_price: 170 }), row('NVDA', { movement_alert_pcts: [5] }), row('AMD', { target_price: 90 })];
    expect(alertsLine(alertsNow(rows, { muted_symbols: ['NVDA'] }, [], now, true))).toBe('On for 2 names');
    expect(alertsLine(alertsNow(rows, { muted_symbols: [' txn ', 'nvda'] }, [], now, true))).toBe('On for 1 name');
    expect(alertsLine(alertsNow(rows, { muted_symbols: ['TXN', 'NVDA', 'AMD'] }, [], now, true))).toBe('No alerts on yet');
    // A name turned off that is not watched changes nothing, and an account with no such column counts every name.
    expect(alertsLine(alertsNow(rows, { muted_symbols: ['TSLA'] }, [], now, true))).toBe('On for 3 names');
    expect(alertsLine(alertsNow(rows, { muted_symbols: null }, [], now, true))).toBe('On for 3 names');
    // While the scanner sends no moves the count is of price levels, less the names turned off.
    expect(alertsLine(alertsNow(rows, { muted_symbols: [' txn '] }, [], now))).toBe('Price levels on 1 name');
    expect(alertsLine(alertsNow(rows, { muted_symbols: ['TXN', 'AMD'] }, [], now))).toBe('Price levels are muted');
  });

  it('counts from where a turned-off name is really saved: the reader\'s own alert settings row', async () => {
    /** One table's answer, whichever way the read ends: awaited as it is, or through limit or maybeSingle. */
    const answer = (result: { data: unknown; error?: unknown }) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        limit: async () => result,
        maybeSingle: async () => result,
        then: (done: (value: typeof result) => unknown) => Promise.resolve(result).then(done),
      };
      return chain;
    };
    const tables: Record<string, { data: unknown; error?: unknown }> = {
      notification_channels: { data: [{ id: 'chat' }] },
      watchlist_items: { data: [row('TXN', { target_price: 170 }), row('NVDA', { target_price: 120 }), row('AMD', { movement_alert_pcts: [5] })] },
      // What /api/notifications saves when a name is turned off on the Watchlist.
      user_alert_preferences: { data: { alerts_enabled: true, muted_symbols: ['NVDA'] } },
      // The older table the count used to read. Nothing writes it, so it has no row for NVDA.
      ticker_alert_preferences: { data: [] },
    };
    const asked: string[] = [];
    const session = {
      auth: { getUser: async () => ({ data: { user: { id: 'reader' } } }) },
      from: (table: string) => {
        asked.push(table);
        return answer(tables[table] ?? { data: null, error: { message: `unexpected table ${table}` } });
      },
    };
    client.mockResolvedValueOnce(session);
    const account = await getHomeAccount();
    // AMD has only a move step, which is not sent, so TXN's level is the one that counts.
    expect(account.alerts).toEqual({ state: 'on', names: 1, levels: 'on' });
    expect(alertsLine(account.alerts!)).toBe('Price levels on 1 name');
    expect(asked).toContain('user_alert_preferences');

    // The same account with nothing turned off counts both levels, so the row above is what took NVDA out.
    tables.user_alert_preferences = { data: { alerts_enabled: true, muted_symbols: [] } };
    client.mockResolvedValueOnce(session);
    expect((await getHomeAccount()).alerts).toEqual({ state: 'on', names: 2, levels: 'on' });
  });

  it('says off or muted for the whole account, never a count that is not sent', () => {
    const rows = [row('TXN', { target_price: 170 })];
    expect(alertsLine(alertsNow(rows, { alerts_enabled: false }, [], now))).toBe('Off for every name');
    expect(alertsLine(alertsNow(rows, { mute_all: true }, [], now))).toBe('Muted for every name');
    expect(alertsLine(alertsNow(rows, { alert_mode: 'muted' }, [], now))).toBe('Muted for every name');
    expect(alertsLine(alertsNow(rows, null, [], now))).toBe('Price levels on 1 name');
    expect(alertsLine(alertsNow([row('NONE')], null, [], now))).toBe('No price levels set');
    expect(alertsLine(alertsNow([], null, [], now))).toBe('No price levels set');
  });

  it('is left out only when nothing is added at all; holdings alone keep it, as on the first day', () => {
    const book = { ...demoDashboardData, mode: 'supabase' as const, unavailable: false };
    const nothing = { ...book, portfolio: [], watchlist: [] };
    expect(SimpleAlerts({ alerts: alertsNow([], null, [], now), data: nothing })).toBeNull();
    expect(SimpleAlerts({ alerts: alertsNow([], null, [], now), data: { ...nothing, portfolio: demoDashboardData.portfolio } })).not.toBeNull();
    expect(SimpleAlerts({ alerts: alertsNow([], null, [], now), data: { ...nothing, watchlist: demoDashboardData.watchlist } })).not.toBeNull();
    // A book that was not read says nothing about what was added, so the widget stays.
    expect(SimpleAlerts({ alerts: alertsNow([], null, [], now), data: { ...nothing, unavailable: true } })).not.toBeNull();
    expect(SimpleAlerts({ alerts: null })).toBeNull();
  });

  it('counts only after an account snooze ends, using the send time even across time zones', () => {
    const rows = [row('TXN', { target_price: 170 })];
    const prefs = { muted_until: '2026-12-15T11:01:00+11:00' };
    expect(alertsLine(alertsNow(rows, prefs, [], now))).toBe('Muted for every name');
    expect(alertsLine(alertsNow(rows, prefs, [], new Date('2026-12-15T00:01:00Z')))).toBe('Price levels on 1 name');
    expect(alertsLine(alertsNow(rows, { muted_until: 'bad' }, [], now))).toBe('Price levels on 1 name');
  });

  it('reads only the verified Telegram channel for Updates, withholding the offer on failure', async () => {
    const result = vi.fn().mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ id: 'chat' }] }).mockResolvedValueOnce({ error: {} });
    const eq = vi.fn().mockReturnThis();
    const from = vi.fn().mockReturnValue({ select: vi.fn().mockReturnThis(), eq, limit: result });
    const session = { auth: { getUser: async () => ({ data: { user: { id: 'reader' } } }) }, from };
    client.mockResolvedValueOnce(session).mockResolvedValueOnce(session).mockResolvedValueOnce(session);
    expect(await getTelegramConnected()).toBe(false);
    expect(await getTelegramConnected()).toBe(true);
    expect(await getTelegramConnected()).toBeNull();
    expect(from.mock.calls).toEqual(Array(3).fill(['notification_channels']));
    expect(eq.mock.calls.slice(0, 4)).toEqual([['user_id', 'reader'], ['channel_type', 'telegram'], ['is_active', true], ['is_verified', true]]);
  });

  // The reads Ask makes before it promises an alert at a level. Rows are shaped as the live tables.
  const chat = (over = {}) => ({ channel_type: 'telegram', destination: 'proven', is_verified: true, ...over });
  const NO_ANSWER = { data: null, error: { code: '57014' } };
  it.each([
    ['a proven Telegram chat', {}, { data: [chat()] }, { data: [] }, null],
    ['Slack alone, from before chats were verified', {}, { data: [chat({ channel_type: 'slack', destination: 'hook', is_verified: null })] }, { data: [] }, null],
    ['only this phone', {}, { data: [] }, { data: [{ id: 'p1' }] }, null],
    ['no place at all', {}, { data: [] }, { data: [] }, 'nowhere'],
    ['a chat the reader never confirmed', {}, { data: [chat({ destination: 'other' })] }, { data: [] }, 'nowhere'],
    ['a WhatsApp number not verified yet', {}, { data: [chat({ channel_type: 'whatsapp', is_verified: false })] }, { data: [] }, 'nowhere'],
    ['alerts paused, whatever is connected', { mute_all: true }, { data: [] }, { data: [] }, 'paused'],
    ['level alerts off', { level_alerts: false }, { data: [chat()] }, { data: [] }, 'off'],
    ['places that could not be read', {}, NO_ANSWER, { data: [] }, null],
  ])('knows why a level sends no alert: %s', async (_name, prefs, chats, phones, hold) => {
    const answers: Record<string, unknown> = { user_alert_preferences: { data: { muted_symbols: ['nvda'], ...prefs } }, notification_channels: chats, push_subscriptions: phones };
    const from = (table: string) => {
      const query = { select: () => query, eq: () => query, limit: () => query, maybeSingle: () => query, then: (done: (value: unknown) => unknown) => Promise.resolve(answers[table]).then(done) };
      return query;
    };
    client.mockResolvedValueOnce({ auth: { getUser: async () => ({ data: { user: { id: 'reader' } } }) }, from });
    expect(await getLevelHold()).toEqual({ hold, off: ['NVDA'] });
  });

  it('claims nothing without an account to read', async () => {
    expect(await getLevelHold()).toEqual({ hold: null, off: [] });
    expect(await getHomeAccount()).toEqual({ telegramConnected: null, alerts: null });
    expect(await getTelegramConnected()).toBeNull();
  });
});
