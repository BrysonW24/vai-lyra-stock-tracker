#!/usr/bin/env node
/**
 * Copy the circle's member records from Redis into circle_members (board row 102). Run once after
 * migrations 069 and 070; safe to repeat, and it repairs any record marked as behind.
 *
 *   node scripts/backfill-circle-members.mjs            # count only, writes nothing
 *   node scripts/backfill-circle-members.mjs --write
 *
 * Env: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY. Prints counts only - never a name, a chat id or a holding.
 */
import { pathToFileURL } from 'node:url';

export async function backfill({ redis, save, write }) {
  const ids = (await redis(['SMEMBERS', 'lyra:circle:members'])) ?? [];
  const counts = { members: ids.length, unreadable: 0, copied: 0, failed: 0 };
  for (const id of ids) {
    let record = null;
    try {
      record = JSON.parse(await redis(['GET', `lyra:circle:member:${id}`]));
    } catch {
      // counted below
    }
    if (!record?.chatId) {
      counts.unreadable += 1;
      continue;
    }
    if (!write) continue;
    const { dbBehind, ...member } = record;
    if (!(await save(member))) {
      counts.failed += 1;
      continue;
    }
    counts.copied += 1;
    if (dbBehind) await redis(['SET', `lyra:circle:member:${id}`, JSON.stringify(member)]);
  }
  return counts;
}

async function post(url, token, body) {
  return fetch(url, { method: 'POST', headers: { apikey: token, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function main() {
  const { UPSTASH_REDIS_REST_URL: redisUrl, UPSTASH_REDIS_REST_TOKEN: redisToken, NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  const write = process.argv.includes('--write');
  if (!redisUrl || !redisToken || (write && (!url || !key))) {
    console.error('backfill: set UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN and, to write, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }
  const redis = async (command) => {
    const response = await post(redisUrl, redisToken, command);
    if (!response.ok) throw new Error(`redis ${response.status}`);
    return (await response.json()).result;
  };
  const save = async (member) => (await post(`${url}/rest/v1/rpc/save_circle_member`, key, { p: member })).ok;
  const counts = await backfill({ redis, save, write });
  console.log(`${write ? 'wrote' : 'dry run'}: ${JSON.stringify(counts)}`);
  if (counts.failed) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
