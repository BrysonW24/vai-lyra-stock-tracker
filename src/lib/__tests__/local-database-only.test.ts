import { describe, expect, it } from 'vitest';
import { nonLocalAddresses } from '../../../tests/setup/local-database-only';

describe('the test run refuses a hosted database', () => {
  it('names a hosted or unreadable address', () => {
    expect(nonLocalAddresses({ SUPABASE_URL: 'https://abc.supabase.co', DATABASE_URL: 'postgres://u:p@db.example.com:5432/x', KV_REST_API_URL: 'nonsense' })).toEqual([
      'SUPABASE_URL',
      'DATABASE_URL',
      'KV_REST_API_URL',
    ]);
  });

  it('allows this machine, and nothing set at all', () => {
    expect(nonLocalAddresses({ SUPABASE_URL: 'http://127.0.0.1:54321', DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/x' })).toEqual([]);
    expect(nonLocalAddresses({})).toEqual([]);
  });
});
