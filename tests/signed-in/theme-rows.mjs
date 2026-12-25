/**
 * Made-up recorded closes for Themes this week, for the stand-in database: the last twelve weekdays for every company
 * the real list files under a theme (contracts/world/instruments.json). New York is a session behind, as it is every
 * morning in Sydney, so the card's longest second line is the one the pictures draw. No figure here is real.
 * The recorded commodities have closes too, for the Commodities page and the Charts tab of that name.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { instruments } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../contracts/world/instruments.json'), 'utf8'));
const DAY = 86_400_000;
const SESSIONS = 12;
/** Percent a session. A company in several themes takes the first of these it is in. */
const DRIFT = [['quantum', -0.5], ['cybersecurity', -0.08], ['robotics', 0.12], ['chips', 0.7], ['ai', 0.6]];

/** Made-up first closes: one over a thousand dollars, the rest under. */
const COMMODITIES = { 'GC=F': 4180.4, 'CL=F': 61.2, 'SI=F': 48.35, 'HG=F': 4.92, 'NG=F': 3.41, 'PL=F': 1540.6 };

export function themeRows(now) {
  const days = [];
  for (let at = now - DAY; days.length < SESSIONS; at -= DAY) if (![0, 6].includes(new Date(at).getUTCDay())) days.unshift(new Date(at).toISOString().slice(0, 10));
  const rows = instruments.filter(({ kind, themes }) => kind === 'stock' && themes?.length).flatMap(({ symbol, themes, region }, i) => {
    const drift = DRIFT.find(([theme]) => themes.includes(theme))?.[1] ?? 0.2;
    return (region === 'us' ? days.slice(0, -1) : days).map((session_date, session) => ({ symbol, session_date, close: Number(((40 + (i % 30) * 6) * (1 + drift / 100) ** session).toFixed(4)) }));
  });
  const recorded = instruments.filter(({ kind, symbol }) => kind === 'commodity' && symbol in COMMODITIES)
    .flatMap(({ symbol }) => days.map((session_date, session) => ({ symbol, session_date, close: Number((COMMODITIES[symbol] * 1.003 ** session).toFixed(4)) })));
  return { world_sessions: [...rows, ...recorded] };
}
