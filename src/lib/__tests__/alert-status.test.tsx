// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, waitFor } from '@testing-library/react';
import { alertFactsFromRow, alertStatus, levelHold, type AlertStatusFacts } from '@/lib/alert-status';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { alertsNow } from '@/lib/home-account';
import { alertsLine } from '@/components/simple/SimpleAlerts';
import { AlertModeChoice } from '@/components/notifications/AlertModeChoice';
import { TelegramOffer } from '@/components/simple/TelegramOffer';

const on: AlertStatusFacts = {
  briefsOnly: false,
  muted: false,
  stockAlertsOff: false,
  modeChosen: true,
  quietHoursEnabled: false,
  quietStart: '23:00',
  quietEnd: '06:00',
};

describe('a price level the reader set', () => {
  const later = new Date(Date.now() + 3_600_000).toISOString();
  it.each([
    [{ frequency: 'briefings_only', alert_mode: 'live' }, null],
    [{ frequency: 'briefings_only', level_alerts: false }, 'off'],
    [{ frequency: 'briefings_only', alerts_enabled: false }, 'paused'],
    [{ frequency: 'briefings_only', mute_all: true }, 'paused'],
    [{ frequency: 'hourly', muted_until: later }, 'paused'],
    [{ frequency: 'hourly', alerts_enabled: false }, 'paused'],
    [{ frequency: 'hourly', alert_mode: 'live', level_alerts: false }, 'off'],
    [{ frequency: 'hourly', alert_mode: 'balanced' }, null],
    [null, null],
  ] as const)('%j holds it: %s', (row, hold) => {
    expect(levelHold(row, DEFAULT_NOTIFICATION_PREFERENCES)).toBe(hold);
  });

  it('is all Home counts for an account on briefs only', () => {
    const rows = [{ symbol: 'NVDA', target_price: 150 }];
    expect(alertsLine(alertsNow(rows, { frequency: 'briefings_only', alert_mode: 'live' }, []))).toBe('Briefs, and price levels on 1 name');
    for (const row of [{ level_alerts: false }, { muted_symbols: ['NVDA'] }]) expect(alertsLine(alertsNow(rows, { frequency: 'briefings_only', alert_mode: 'live', ...row }, []))).toBe('Briefs only, no stock alerts');
    // A move is not a level, even while the scanner sends moves.
    expect(alertsNow([{ symbol: 'NVDA', target_price: null }], { frequency: 'briefings_only', alert_mode: 'live' }, [], new Date(), true)).toEqual({ state: 'briefs', names: 0 });
    expect(alertsLine(alertsNow(rows, { frequency: 'hourly', alert_mode: 'live' }, []))).toBe('Price levels on 1 name');
  });
});

describe('one word for alerts', () => {
  it('follows the senders: a lasting mute, then briefings only, then the switch, then no mode chosen', () => {
    expect(alertStatus({ ...on, briefsOnly: true, muted: true, stockAlertsOff: true }).word).toBe('Alerts off');
    expect(alertStatus({ ...on, briefsOnly: true, stockAlertsOff: true }).word).toBe('Briefs only');
    expect(alertStatus({ ...on, muted: true, modeChosen: false }).word).toBe('Alerts off');
    expect(alertStatus({ ...on, stockAlertsOff: true }).word).toBe('Alerts off');
    expect(alertStatus({ ...on, modeChosen: false }).word).toBe('Not set');
    expect(alertStatus(on)).toEqual({ word: 'Alerts on', on: true, title: 'Alerts on', briefsOnly: false });
  });

  it('gives the saved quiet times without saying quiet hours are on now', () => {
    const status = alertStatus({ ...on, quietHoursEnabled: true });
    expect(status.word).toBe('Alerts on');
    expect(status.title).toBe('Alerts on, quiet 23:00 to 06:00');
  });

  it('reads the stored row the same way: briefings_only with alerts off is Briefs only, a running snooze is not a mute', () => {
    const later = new Date(Date.now() + 3_600_000).toISOString();
    const word = (row: Parameters<typeof alertFactsFromRow>[0]) => alertStatus(alertFactsFromRow(row, DEFAULT_NOTIFICATION_PREFERENCES)).word;
    expect(word({ frequency: 'briefings_only', alerts_enabled: false, alert_mode: 'live' })).toBe('Briefs only');
    expect(word({ alerts_enabled: false, alert_mode: 'live' })).toBe('Alerts off');
    expect(word({ alert_mode: 'live', mute_all: true, muted_until: later })).toBe('Alerts on');
    expect(word({ alert_mode: 'live', mute_all: true })).toBe('Alerts off');
    expect(word({})).toBe('Not set');
    expect(alertStatus(alertFactsFromRow({ alert_mode: 'live', quiet_hours_enabled: true, quiet_start: '23:00:00', quiet_end: '06:00:00' }, DEFAULT_NOTIFICATION_PREFERENCES)).title).toBe('Alerts on, quiet 23:00 to 06:00');
  });
});

describe('Home and Notifications say the same word', () => {
  it('Home shows the word for the connected account, with no names watched too', async () => {
    const { container } = render(<TelegramOffer connected summary={{ daily: true, weekly: false, instant: false, muted: false, alerts: 'Briefs only' }} />);
    await waitFor(() => expect(container.querySelector('ul')).not.toBeNull());
    const rows = [...container.querySelectorAll('li')].slice(0, 3).map((row) => [row.querySelector('span > span')!.textContent, row.lastElementChild!.textContent]);
    expect(rows).toEqual([['Alerts on your names', 'Briefs only'], ['Daily summary', 'On'], ['Weekly review', 'Off']]);
  });

  it('Notifications presses no choice and names the switch when the alerts switch is off', () => {
    const html = renderToStaticMarkup(
      <AlertModeChoice choice="on" busy={false} onChoose={() => {}} status={alertStatus({ ...on, stockAlertsOff: true })} />,
    );
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).toContain('Turn on Instant alerts in How alerts work, under More alerts, to get them again.');
  });

  it('Notifications still presses On when alerts go out', () => {
    const html = renderToStaticMarkup(<AlertModeChoice choice="on" busy={false} onChoose={() => {}} status={alertStatus(on)} />);
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('Briefs only');
  });
});
