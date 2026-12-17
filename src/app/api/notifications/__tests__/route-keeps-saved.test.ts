/**
 * PATCH /api/notifications - a missing, null or unrecognised value is ignored. It never becomes a default or
 * 'live': a muted account stays muted on a null alertMode, and a saved voice, cap or quiet time survives a blank.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const upserts: Array<Record<string, unknown>> = [];

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({
      upsert: (payload: Record<string, unknown>) => {
        upserts.push(payload);
        return Promise.resolve({ error: null });
      },
    }),
  })),
  createSupabaseServiceClient: vi.fn(() => null),
}));

import { PATCH } from '../route';

const patch = (preferences: Record<string, unknown>) =>
  PATCH(new NextRequest('http://localhost/api/notifications', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ preferences }),
  }));

beforeEach(() => { upserts.length = 0; });

describe('PATCH /api/notifications keeps what is saved', () => {
  it.each([null, 'loud', 42, ''])('an alertMode of %j is ignored, never mapped to live', async (mode) => {
    await patch({ alertMode: mode, instantAlerts: true });
    expect(upserts[0]).not.toHaveProperty('alert_mode');
    expect(upserts[0].alerts_enabled).toBe(true);
  });

  it('a recognised alertMode is still written, including live', async () => {
    await patch({ alertMode: 'muted' });
    expect(upserts[0].alert_mode).toBe('muted');
    await patch({ alertMode: 'live' });
    expect(upserts[1].alert_mode).toBe('live');
  });

  it('a null or blank voice, quiet time, cap, score or mute is left out of the write', async () => {
    await patch({ voice: null, quietStart: '', quietEnd: null, maxAlertsPerHour: null, minRelevanceScore: null, muteAll: null });
    for (const key of ['voice_preset', 'quiet_start', 'quiet_end', 'max_alerts_per_hour', 'min_signal_score', 'mute_all']) {
      expect(upserts[0], key).not.toHaveProperty(key);
    }
  });

  it('real values are still written', async () => {
    await patch({ quietStart: '22:00', quietEnd: '07:00', maxAlertsPerHour: 3, minRelevanceScore: 60, muteAll: false });
    expect(upserts[0]).toMatchObject({ quiet_start: '22:00', quiet_end: '07:00', max_alerts_per_hour: 3, min_signal_score: 60, mute_all: false });
  });
});
