/**
 * The picture above the daily goal message: where the reader stands, and a bar for each past setup like the
 * company's. SERVER-ONLY.
 *
 * Drawn by the image maker that ships inside Next.js, on this server: no outside service, and no key.
 * It is handed to Telegram as a file and never put at a web address, because it shows one person's own money.
 *
 * Every word in it is plain ASCII. The image maker fetches a font from the web for a character its own font
 * lacks, and an emoji from a picture host: neither may happen with a reader's figures in the request.
 *
 * Always the light look: Telegram does not say whether a reader uses dark.
 */
import type { ReactElement } from 'react';
import { isPng } from '@/lib/notifications/telegram-photo';
import { barsLayout } from './goal-bars';
import type { GoalPicture } from './goal-note';

/** Drawn three times the size it is shown at on a phone, so it stays sharp. */
const U = 3;
export const PICTURE_WIDTH = 360 * U;
const PAD = 18 * U;
const GUTTER = 40 * U;
const PLOT_HEIGHT = 96 * U;
const PLOT_WIDTH = PICTURE_WIDTH - 2 * PAD - GUTTER;
const DRAW_WITHIN_MS = 4_000;

const INK = '#0f172a';
const MUTED = '#475569';
const LINE = '#cbd5e1';
const TONE = { good: '#166534', bad: '#b91c1c', plain: INK } as const;
const BAR = { rose: '#15803d', fell: '#dc2626', flat: '#94a3b8' } as const;

/** A currency sign the built-in font may lack is written as its code, with a plain space. */
const SIGNS: Array<[RegExp, string]> = [[/\u00a3/g, 'GBP '], [/\u20ac/g, 'EUR '], [/\u00a5/g, 'JPY ']];
/** Only what the built-in font has, so that nothing is fetched. A space of any kind becomes a plain one. */
const ascii = (text: string) =>
  SIGNS.reduce((said, [sign, code]) => said.replace(sign, code), text.replace(/[\u00a0\u2007\u202f]/g, ' '))
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/ +/g, ' ')
    .trim();
const percent = (n: number) => `${Math.round(n)}%`;

export const pictureHeight = (picture: GoalPicture) => (picture.setups ? 354 : 140) * U;

/** What is drawn, as plain elements. Every box with more than one thing in it says how they sit, as the image maker requires. */
export function goalPictureElement(picture: GoalPicture): ReactElement {
  const { standing, setups } = picture;
  const chart = setups && barsLayout({ moves: setups.moves, cost: setups.cost, width: PLOT_WIDTH, height: PLOT_HEIGHT });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: PICTURE_WIDTH, height: pictureHeight(picture), padding: PAD, backgroundColor: '#ffffff', color: INK, fontSize: 12 * U }}>
      <div style={{ display: 'flex', fontSize: 13 * U, color: MUTED }}>{ascii(standing.words)}</div>
      {standing.figure ? <div style={{ display: 'flex', fontSize: 34 * U, fontWeight: 700, color: TONE[standing.tone], marginTop: 2 * U }}>{ascii(standing.figure)}</div> : null}
      <div style={{ display: 'flex', fontSize: 10 * U, color: MUTED, marginTop: 4 * U }}>{ascii(standing.from)}</div>
      {setups && chart ? (
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 14 * U, paddingTop: 14 * U, borderTop: `${U}px solid ${LINE}` }}>
          <div style={{ display: 'flex', fontSize: 12 * U, color: MUTED }}>{ascii(`${setups.symbol}, setups like this`)}</div>
          <div style={{ display: 'flex', fontSize: 22 * U, fontWeight: 700, marginTop: 2 * U }}>{`${setups.rose} of ${setups.of} rose`}</div>
          <div style={{ display: 'flex', fontSize: 10 * U, color: MUTED, marginTop: 2 * U }}>{ascii(`${setups.days} trading days later, after costs`)}</div>
          <div style={{ display: 'flex', fontSize: 10 * U, color: MUTED, marginTop: 2 * U }}>{ascii(setups.from)}</div>
          <div style={{ display: 'flex', flexDirection: 'row', marginTop: 10 * U }}>
            <div style={{ display: 'flex', position: 'relative', width: GUTTER, height: PLOT_HEIGHT, fontSize: 10 * U, color: MUTED }}>
              {chart.top > 0 ? <div style={{ display: 'flex', position: 'absolute', left: 0, top: 0 }}>{percent(chart.top)}</div> : null}
              <div style={{ display: 'flex', position: 'absolute', left: 0, top: Math.min(Math.max(chart.zero - 6 * U, chart.top > 0 ? 13 * U : 0), PLOT_HEIGHT - (chart.bottom < 0 ? 26 : 13) * U) }}>0%</div>
              {chart.bottom < 0 ? <div style={{ display: 'flex', position: 'absolute', left: 0, top: PLOT_HEIGHT - 13 * U }}>{percent(chart.bottom)}</div> : null}
            </div>
            <div style={{ display: 'flex', position: 'relative', width: PLOT_WIDTH, height: PLOT_HEIGHT }}>
              <div style={{ display: 'flex', position: 'absolute', left: 0, top: chart.zero, width: PLOT_WIDTH, height: 1, backgroundColor: MUTED }} />
              {chart.bars.map((bar, i) => (
                <div key={i} style={{ display: 'flex', position: 'absolute', left: bar.x, top: bar.y, width: bar.width, height: bar.height, backgroundColor: BAR[bar.kind] }} />
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', marginLeft: GUTTER, marginTop: 4 * U, fontSize: 10 * U, color: MUTED }}>
            <div style={{ display: 'flex' }}>Worst</div>
            <div style={{ display: 'flex' }}>Best</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The picture as a PNG file, or null when it could not be drawn in time: the words then go alone. Never throws. */
export async function drawGoalPicture(picture: GoalPicture, withinMs = DRAW_WITHIN_MS): Promise<Uint8Array | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // No time at all is no picture. Once the drawing engine is loaded a drawing can finish before any timer fires,
  // so the time allowed is also checked against the clock.
  if (!(withinMs > 0)) return null;
  const startedAt = Date.now();
  try {
    const drawn = (async () => {
      const { ImageResponse } = await import('next/og');
      const image = new ImageResponse(goalPictureElement(picture), { width: PICTURE_WIDTH, height: pictureHeight(picture) });
      return new Uint8Array(await image.arrayBuffer());
    })();
    // A drawing that is given up on must not fail later with nobody listening.
    drawn.catch(() => undefined);
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), withinMs);
    });
    const bytes = await Promise.race([drawn, late]);
    return bytes && isPng(bytes) && Date.now() - startedAt <= withinMs ? bytes : null;
  } catch {
    // Counts and outcomes only: this log is public.
    console.warn(JSON.stringify({ at: 'goal_message', event: 'picture_not_drawn' }));
    return null;
  } finally {
    clearTimeout(timer);
  }
}
