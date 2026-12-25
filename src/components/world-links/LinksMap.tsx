'use client';

import { kitChipOnClass } from '@/components/ScreenKit';
import type { Links, MapLink } from '@/lib/world-links/links';
import type { View } from '@/lib/world-links/read';
import { strengthWord } from '@/lib/world-links/words';

const NODE = 'grid min-h-[44px] place-items-center rounded-control px-[4px] text-center text-small font-medium leading-[1.2]';
const other = (link: MapLink, of: string) => (link.a === of ? link.b : link.a);

/** What stands beside a pair: its strength, or why it has no line. */
export function pairWord(link: MapLink, view: View): string {
  const shown = link.views[view];
  if (shown.state === 'linked') return link.apart ? 'Apart' : strengthWord(shown.value);
  return shown.state === 'none' ? 'No link' : shown.state === 'early' ? 'Too early' : 'Not read';
}

const opposite = (link: MapLink, view: View) => { const shown = link.views[view]; return shown.state === 'linked' && shown.value < 0 && !link.apart; };

/** The whole sentence for a screen reader: the lines are drawings, so each says itself in words. */
export function pairSentence(link: MapLink, view: View, names: Links['charts']): string {
  const pair = `${names[link.a]!.name} and ${names[link.b]!.name}`;
  const shown = link.views[view];
  if (shown.state === 'linked') return `${pair}: ${strengthWord(shown.value).toLowerCase()} link, ${shown.value > 0 ? 'together' : 'opposite'}${link.apart ? ', apart now' : ''}`;
  return `${pair}: ${shown.state === 'none' ? 'no link' : shown.state === 'early' ? 'too early to say' : 'not read this time'}`;
}

type Point = { x: number; y: number };

/** One line between two points (x in percent, y in px), with a + or - on it so colour is never the only sign. */
function Line({ from, to, value, apart, mark = 0.5 }: { from: Point; to: Point; value: number; apart: boolean; mark?: number }) {
  const tone = value > 0 ? 'stroke-blue-info' : 'stroke-accent';
  const at = { x: from.x + (to.x - from.x) * mark, y: from.y + (to.y - from.y) * mark };
  return (
    <g className={tone} data-line={value > 0 ? 'together' : 'opposite'}>
      <line x1={`${from.x}%`} y1={from.y} x2={`${to.x}%`} y2={to.y} strokeWidth={1 + Math.abs(value) * 6} strokeDasharray={apart ? '7 6' : undefined} />
      <svg x={`${at.x}%`} y={at.y} overflow="visible">
        <circle r="8" className="fill-panel" strokeWidth="1.5" />
        <path d={value > 0 ? 'M-3.5 0h7M0 -3.5v7' : 'M-3.5 0h7'} strokeWidth="2" fill="none" />
      </svg>
    </g>
  );
}

const ROW = 48;
const GAP = 8;

/** One chart in the middle of its own links, for a phone: the strongest first, and the ones with no link last, with no line. */
export function Star({ of, links, names, view, onPick }: { of: string; links: MapLink[]; names: Links['charts']; view: View; onPick: (id: string) => void }) {
  const size = (link: MapLink) => { const shown = link.views[view]; return shown.state === 'linked' ? Math.abs(shown.value) : -1; };
  const own = links.filter(({ a, b }) => a === of || b === of).sort((a, b) => size(b) - size(a));
  const tall = own.length * (ROW + GAP) - GAP;
  return (
    <div className="grid grid-cols-[68px_minmax(20px,1fr)_minmax(0,auto)] items-center min-[360px]:grid-cols-[88px_minmax(20px,1fr)_minmax(0,auto)]">
      <span className={`${NODE} ${kitChipOnClass} h-[48px]`}>{names[of]!.short}</span>
      <svg aria-hidden width="100%" height={tall} className="block">
        {own.map((link, at) => {
          const shown = link.views[view];
          return shown.state === 'linked' ? <Line key={link.id} from={{ x: 0, y: tall / 2 }} to={{ x: 100, y: at * (ROW + GAP) + ROW / 2 }} value={shown.value} apart={link.apart !== null} mark={0.62} /> : null;
        })}
      </svg>
      <ul aria-label={`What ${names[of]!.name} moves with`} className="grid gap-[8px]">
        {own.map((link) => (
          <li key={link.id}>
            <button type="button" onClick={() => onPick(other(link, of))} aria-label={`${pairSentence(link, view, names)}. Show ${names[other(link, of)]!.name}`} className="flex h-[48px] w-full items-center gap-[8px] text-left">
              <span className={`${NODE} h-full w-[92px] border border-line-strong bg-panel text-ink min-[360px]:w-[104px]`}>{names[other(link, of)]!.short}</span>
              <span className="w-[54px] text-small leading-[1.3] text-ink-3">
                {pairWord(link, view)}
                {/* The lines meet at one point, where a thin one can lie on another: the way it leans is said here too. */}
                {opposite(link, view) ? <span className="block">opposite</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Where each chart sits on the laptop map: column and row. Moved from the drawing, where the line from the Nasdaq to the
 * S&P 500 ran behind the yen and looked like two links of the yen's. Here no line passes behind a chart that is not its own.
 */
const PLACE: Record<string, [number, number]> = {
  BD06: [0, 0], EQ12: [2, 0], EQ26: [3, 0], FX13: [4, 0], AU04: [5, 0],
  EQ27: [0, 1], AU11: [2, 1], EQ02: [3, 1], VI01: [4, 1], AU01: [5, 1],
  CM09: [0, 2], EQ11: [1, 2], AU05: [2, 2], EQ01: [4, 2], EQ30: [5, 2],
  EQ23: [0, 3], CM08: [1, 3], CM10: [2, 3], BD12: [3, 3],
  EQ14: [0, 4], BD13: [1, 4], FX01: [2, 4], VI03: [3, 4], EQ24: [5, 4],
  FX03: [0, 5], FX02: [1, 5], AU18: [2, 5], FX09: [3, 5], BD04: [4, 5], FX05: [5, 5],
  VI04: [0, 6], AU16: [5, 6],
  AU06: [0, 7], CM01: [1, 7], CM04: [2, 7], CM05: [3, 7], BD02: [4, 7], AU14: [5, 7],
  FX07: [0, 8], BD09: [1, 8], EQ17: [2, 8], BD08: [3, 8], CM06: [4, 8],
};
const COLUMNS = 6;
const ROWS = 9;
const STEP = 62;
/** A chart's box: its width in percent of the map, its height in px. */
export const BOX = { wide: 11.6, tall: 44 };

/** Every chart's spot. One added to the list later goes in a row underneath, so it is never left off in silence. */
export function placesFor(ids: string[]): Map<string, Point> {
  const loose = ids.filter((id) => !PLACE[id]);
  return new Map(ids.map((id) => {
    const at = loose.indexOf(id);
    const [column, row] = PLACE[id] ?? [at % COLUMNS, ROWS + Math.floor(at / COLUMNS)];
    return [id, { x: BOX.wide / 2 + (column * (100 - BOX.wide)) / (COLUMNS - 1), y: row * STEP + BOX.tall / 2 }];
  }));
}

/** Every chart and line at once, for a laptop. Pressing a chart leaves only its own lines; pressing it again brings all back. */
export function WholeMap({ of, links, names, view, onPick }: { of: string | null; links: MapLink[]; names: Links['charts']; view: View; onPick: (id: string | null) => void }) {
  const places = placesFor(Object.keys(names));
  const own = links.filter(({ a, b }) => of === null || a === of || b === of);
  const near = new Set(own.flatMap(({ a, b }) => [a, b]));
  const tall = Math.max(...[...places.values()].map(({ y }) => y)) + BOX.tall / 2;
  return (
    <div className="relative" style={{ height: tall }}>
      <svg aria-hidden width="100%" height={tall} className="absolute inset-0">
        {own.map((link) => {
          const shown = link.views[view];
          return shown.state === 'linked' ? <Line key={link.id} from={places.get(link.a)!} to={places.get(link.b)!} value={shown.value} apart={link.apart !== null} /> : null;
        })}
      </svg>
      {Object.entries(names).map(([id, { short, name }]) => {
        const { x, y } = places.get(id)!;
        const on = id === of;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            aria-label={name}
            title={name}
            onClick={() => onPick(on ? null : id)}
            className={`${NODE} absolute -translate-x-1/2 -translate-y-1/2 ${on ? kitChipOnClass : near.has(id) ? 'border border-line-strong bg-panel text-ink' : 'border border-line bg-panel text-ink-3'}`}
            style={{ left: `${x}%`, top: y, width: `${BOX.wide}%` }}
          >
            {short}
          </button>
        );
      })}
    </div>
  );
}

/** A sample of each line. */
export function MapKey({ apart }: { /** Whether any pair is apart now: the dashed line is only explained when one is drawn. */ apart: boolean }) {
  const line = (tone: string, dash?: string) => (
    <svg aria-hidden width="22" height="10" className={tone}><line x1="0" y1="5" x2="22" y2="5" strokeWidth="4" strokeDasharray={dash} /></svg>
  );
  const entry = 'inline-flex items-center gap-[6px]';
  return (
    <p className="flex flex-wrap gap-x-[12px] gap-y-[2px] px-[16px] pb-[12px] text-small text-ink-3">
      <span className={entry}>{line('stroke-blue-info')}+ together</span>
      <span className={entry}>{line('stroke-accent')}- opposite</span>
      {apart ? <span className={entry}>{line('stroke-blue-info', '6 4')}apart now</span> : null}
      <span>Thicker is stronger</span>
    </p>
  );
}
