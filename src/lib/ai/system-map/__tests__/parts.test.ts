/**
 * What can be proved by running code: the models, the guards, how the lists hang together, and that a
 * reader is shown no file name or limit. The list against the code itself is scripts/check-ai-map.mjs.
 */
import { describe, expect, it } from 'vitest';
import components from '@/lib/ai/ai-components.json';
import pool from '@/lib/ai/model-pool.json';
import { AI_AGENTS_NOT_WIRED } from '@/lib/ai/policy';
import { CAN_DO, FIRST, MODEL_NAMES, PARTS, allItems, countOf, findItem } from '@/lib/ai/system-map/parts';
import { ROUTES, ROUTE_OF, stepsToday } from '@/lib/ai/system-map/routes';
import { callFields } from '@/lib/ai/usage';

describe('the facts that are counted or named', () => {
  it('names every free model the app asks, and no other', () => {
    const models = pool.freePool.map((target) => target.slice(target.indexOf(':') + 1));
    expect(Object.keys(MODEL_NAMES).sort()).toEqual([...models].sort());
    for (const target of pool.freePool) {
      const by = target.startsWith('cloudflare:') ? 'Cloudflare' : 'Groq';
      expect(MODEL_NAMES[target.slice(target.indexOf(':') + 1)]!.line).toContain(`run by ${by}`);
    }
  });

  it('says free because every job is on open models', () => {
    expect(Object.values(components.components).every((component) => component.mode === 'open')).toBe(true);
  });

  it('counts six guards because there are six', async () => {
    const { STOCK_OPS_GUARDS } = await import('@/lib/ai/guardrails/engine');
    expect(STOCK_OPS_GUARDS).toHaveLength(6);
    expect(findItem(PARTS, 'six-guards')!.item.name).toBe('Six guards');
  });

  it('has nothing writing the reason for an alert', () => {
    expect(AI_AGENTS_NOT_WIRED).toContain('alert_composer');
  });

  it('keeps each id once, and points only at parts that exist', () => {
    for (const groups of [PARTS, CAN_DO]) {
      const ids = allItems(groups).map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const item of allItems(groups)) for (const used of item.uses ?? []) expect(findItem(PARTS, used), used).not.toBeNull();
    }
    // The queue opens a step of a route, not a thing it can do.
    for (const id of Object.keys(FIRST).filter((one) => one !== 'queue')) expect(allItems(CAN_DO).some((item) => item.first === id), id).toBe(true);
    const count = countOf(allItems(CAN_DO));
    expect(count.working + count.partly + count.planned + count.off).toBe(allItems(CAN_DO).length);
  });

  it('joins parts to routes that exist, and says what a route still needs', () => {
    for (const [part, route] of Object.entries(ROUTE_OF)) {
      expect(findItem(PARTS, part), part).not.toBeNull();
      expect(ROUTES.some((one) => one.id === route), route).toBe(true);
    }
    // Every part still to come says which route it changes, but for the two that are on none of the routes shown.
    const onNone = ['your-thumbs', 'what-it-does'];
    for (const id of onNone) expect(ROUTE_OF[id], id).toBeUndefined();
    for (const item of allItems(PARTS).filter((one) => one.later && !onNone.includes(one.id))) expect(ROUTE_OF[item.id], item.id).toBeTruthy();
    for (const route of ROUTES) {
      // A half dot always says what is partial.
      expect(Boolean(route.partial && route.why), route.id).toBe(route.state === 'partly');
      // One short line for every step, so a tap always says something.
      for (const step of route.steps) expect(step.line.length, `${route.id}: ${step.title}`).toBeGreaterThan(0);
      if (route.state === 'planned') {
        expect(stepsToday(route)).toBe(0);
        expect(route.steps.some((step) => step.coming), route.id).toBe(false);
      } else expect(stepsToday(route), route.id).toBeGreaterThan(0);
      expect(Boolean(route.first), route.id).toBe(route.state === 'planned' || route.steps.some((step) => step.coming));
    }
  });

  it('counts a call without its words, as the page says', () => {
    const call = { component: 'chat', provider: 'groq', model: 'm', ok: true, latencyMs: 900, tokensIn: 12, tokensOut: 30 };
    const kept = callFields({ ...call, prompt: 'my question', answer: 'its answer' } as typeof call);
    expect(kept).toEqual(callFields(call));
    for (const value of Object.values(kept)) expect(typeof value).toBe('number');
  });

  it('shows a reader no file name, address, setting, table or number a caller could plan around', () => {
    const words = [...PARTS, ...CAN_DO].flatMap((group) => [group.name, ...group.items.flatMap((item) => [item.name, ...item.today, item.later ?? ''])]);
    words.push(...Object.values(FIRST).flatMap((one) => [one.name, one.line]), ...Object.values(MODEL_NAMES).flatMap((one) => [one.name, one.line]));
    words.push(...ROUTES.flatMap((route) => [route.name, route.why ?? '', route.partial ?? '', ...route.steps.flatMap((step) => [step.title, step.line, step.stop ?? ''])]));
    for (const line of words) {
      expect(line).not.toMatch(/\.(ts|tsx|py|yml|json|sql)\b|\/api\/|https?:|[a-z]+_[a-z]+|[A-Z]{3,}_[A-Z]+/);
      expect(line).not.toMatch(/\d+ (a|per) (day|minute|person)|answers a day/i);
      expect(line).not.toMatch(/\u2014/);
    }
  });
});
