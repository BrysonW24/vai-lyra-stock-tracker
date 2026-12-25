'use client';

import { useState } from 'react';
import { AI_COMPANIES, type AiCompany } from '@/lib/ai/companies';
import { BROKER_LETTERS, brokerLogoSources, logoLetters, tickerLogoSources, type LogoBroker } from '@/lib/ticker-logos';

/** The four sizes a logo box is drawn at, in pixels. */
export const LOGO_SIZES = { small: 20, tile: 28, row: 36, head: 48 } as const;
export type LogoSize = keyof typeof LOGO_SIZES;

/** Corners at 0.28 of the size, as the renders draw a logo. */
const CORNER: Record<LogoSize, number> = { small: 6, tile: 8, row: 10, head: 13 };

type LogoTileProps = (
  | { symbol: string; broker?: undefined; company?: undefined }
  | { broker: LogoBroker; symbol?: undefined; company?: undefined }
  | { company: AiCompany; symbol?: undefined; broker?: undefined }
) & {
  /** `row` in a list row, `tile` in a holding tile or a mover, `head` on a page about one company, `small` where several sit in a line. */
  size?: LogoSize;
  /** The company's or the broker's name, shown when a mouse rests on the box. */
  name?: string;
};

/**
 * The kit's logo box, for a stock (`symbol`), a broker (`broker`) or a company the AI screens name (`company`).
 *
 * The letters are always in the box and the mark is laid over them, so the box is the same size
 * with a mark, without one, while it loads and after it fails: a row never jumps and never shows a
 * broken picture. A company's letters are its ticker's first two; `small` has room for one.
 *
 * Every mark is one of Lyra's own files (`tickerLogoSources`, `brokerLogoSources`). The browser
 * never asks another site for a logo, because that request would name a stock the reader may hold.
 *
 * The box is decoration: the ticker or the broker's name is printed beside it, so it is hidden from
 * screen readers. `name` gives a mouse the full name on hover.
 */
export function LogoTile({ symbol, broker, company, size = 'row', name }: LogoTileProps) {
  const who = broker ? `broker:${broker}` : company ? `ai:${company}` : `ticker:${symbol}`;
  const held = company ? AI_COMPANIES[company].logo : undefined;
  const sources = broker ? brokerLogoSources(broker) : company ? (held ? [held] : []) : tickerLogoSources(symbol ?? '');
  // How many of this name's files have failed. Kept with the name it belongs to, so a row that is
  // reused for another company starts again at that company's first file.
  const [tried, setTried] = useState({ who, failed: 0 });
  const failed = tried.who === who ? tried.failed : 0;
  const src = sources[failed];
  const next = () => setTried({ who, failed: failed + 1 });

  const px = LOGO_SIZES[size];
  const letters = broker ? BROKER_LETTERS[broker] : logoLetters(company ? AI_COMPANIES[company].name : (symbol ?? ''));

  return (
    <span
      aria-hidden="true"
      data-logo={size}
      // Drawn by the stylesheet, not written into the row: the letters are no part of a row's words,
      // so they are not copied, searched or read with it.
      data-letters={size === 'small' ? letters.slice(0, 1) : letters}
      title={name}
      className={`relative grid shrink-0 place-items-center overflow-hidden border bg-well font-semibold leading-none text-ink-2 before:content-[attr(data-letters)] ${src ? 'border-line-strong' : 'border-transparent'}`}
      style={{ width: `${px}px`, height: `${px}px`, borderRadius: `${CORNER[size]}px`, fontSize: size === 'head' ? '16px' : '12px' }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small file of Lyra's own with a fallback underneath; next/image adds nothing here.
        <img
          key={src}
          // A picture that failed before the page was ready never fires its error here, so it is checked once it is on the page.
          ref={(el) => {
            if (el && el.complete && el.naturalWidth === 0) next();
          }}
          src={src}
          alt=""
          width={px}
          height={px}
          loading="lazy"
          className="absolute inset-0 h-full w-full bg-white object-cover"
          onError={next}
        />
      ) : null}
    </span>
  );
}
