import Image from 'next/image';
import { Smartphone, User } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { DataMark } from '@/components/phone/DataLabel';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { OpensSheet } from './OpensSheet';
import type { SourceCard, SourceMark } from './landing-facts';
import { GLASS, H2, INK, SECTION, SheetLines } from './landing-style';

/** A source's mark on its white tile: the stored logo, or its name on its colour. The name is always text. */
function Mark({ mark, size }: { mark: SourceMark; size: 30 | 46 }) {
  const box = size === 30 ? 'h-[30px] min-w-[30px] rounded-[8px]' : 'h-[42px] min-w-[42px] rounded-[12px] lg:h-[46px] lg:min-w-[46px]';
  const shadow = 'shadow-[0_3px_8px_-3px_rgba(14,30,58,0.4)]';
  if (!mark.logo) {
    return (
      <span className={`inline-grid place-items-center overflow-hidden font-bold text-white ${size === 30 ? 'px-2 text-[12px]' : 'px-[10px] text-[14px]'} ${box} ${shadow}`} style={{ background: mark.tile }}>
        {mark.name}
      </span>
    );
  }
  return (
    <span title={mark.name} className={`inline-grid place-items-center overflow-hidden ${box} ${shadow}`} style={{ background: '#fff' }}>
      <Image src={mark.logo} alt={mark.name} width={size} height={size} unoptimized className={size === 30 ? 'h-[30px] w-[30px] object-contain' : 'h-[42px] w-[42px] object-contain p-1 lg:h-[46px] lg:w-[46px]'} />
    </span>
  );
}

/** The small drawing on each source card. Decoration: the card names itself. */
function SourcePicture({ id }: { id: SourceCard['id'] }) {
  const size = 'mx-auto h-[52px] max-w-full';
  switch (id) {
    case 'prices':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          {[
            [14, 8, 38, 9, 12, 18, '#e06a6a'],
            [32, 18, 48, 27, 22, 18, '#e06a6a'],
            [50, 26, 52, 45, 32, 14, '#e06a6a'],
            [68, 22, 48, 63, 26, 16, '#2fa877'],
            [86, 12, 40, 81, 16, 18, '#2fa877'],
            [104, 4, 32, 99, 8, 16, '#2fa877'],
          ].map(([x, top, bottom, left, y, height, colour]) => (
            <g key={x}>
              <path d={`M${x} ${top}V${bottom}`} stroke={colour as string} strokeWidth="2" />
              <rect x={left} y={y} width="10" height={height} rx="2" fill={colour as string} />
            </g>
          ))}
        </svg>
      );
    case 'results':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          <rect x="10" y="38" width="16" height="14" rx="3" fill="#9cc2ff" />
          <rect x="32" y="30" width="16" height="22" rx="3" fill="#6b9bff" />
          <rect x="54" y="22" width="16" height="30" rx="3" fill="#3f7bff" />
          <rect x="76" y="12" width="16" height="40" rx="3" fill="#1E63FF" />
          <rect x="98" y="4" width="16" height="48" rx="3" fill="#1650d0" />
        </svg>
      );
    case 'investors':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          <circle cx="60" cy="28" r="24" fill="#d9ccfb" />
          <path d="M60 28V4A24 24 0 0 1 81 40Z" fill="#8b6be0" />
          <path d="M60 28L81 40A24 24 0 0 1 48 49Z" fill="#b79bff" />
        </svg>
      );
    case 'government':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          <path d="M60 4L98 20H22Z" fill="#e08a1e" />
          <g fill="#f3b566">
            <rect x="30" y="24" width="8" height="20" />
            <rect x="48" y="24" width="8" height="20" />
            <rect x="64" y="24" width="8" height="20" />
            <rect x="82" y="24" width="8" height="20" />
          </g>
          <rect x="22" y="46" width="76" height="7" rx="2" fill="#e08a1e" />
        </svg>
      );
    case 'economy':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          <path d="M8 46C28 46 30 14 52 16S74 40 90 30L112 10" fill="none" stroke="#1f9d66" strokeWidth="4" strokeLinecap="round" />
          <circle cx="112" cy="10" r="5" fill="#1f9d66" />
          <path d="M8 53H112" stroke="#b9d9ca" strokeWidth="2" />
        </svg>
      );
    case 'news':
      return (
        <svg viewBox="0 0 120 56" className={size}>
          <rect x="24" y="4" width="72" height="48" rx="6" fill="#fff" stroke="#9cc2ff" strokeWidth="2" />
          <rect x="32" y="12" width="24" height="18" rx="3" fill="#5BC8FF" />
          <g stroke="#9cb3d6" strokeWidth="3" strokeLinecap="round">
            <path d="M64 14H88M64 22H88M64 29H80M32 38H88M32 45H72" />
          </g>
        </svg>
      );
  }
}

/** Three lines running into, or out of, the middle. `ends` are where they meet the cards. */
function Wires({ from, to, defs = false }: { from: [number, number, number]; to: [number, number, number]; /** The first set carries the colour both use. */ defs?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 90 460" fill="none" preserveAspectRatio="none" className="hidden h-[460px] w-[90px] lg:block">
      {defs ? (
        <defs>
          <linearGradient id="welcome-wire" x1="0" x2="1">
            <stop stopColor="#9CC2FF" stopOpacity=".2" />
            <stop offset="1" stopColor="#1E63FF" stopOpacity=".9" />
          </linearGradient>
        </defs>
      ) : null}
      {from.map((start, index) => (
        <path key={start + index} d={`M0 ${start}C50 ${start},40 ${to[index]},90 ${to[index]}`} stroke="url(#welcome-wire)" strokeWidth="2" />
      ))}
    </svg>
  );
}

function DownArrow() {
  return (
    <div aria-hidden className="h-[58px] pt-2 text-center lg:hidden">
      <svg viewBox="0 0 24 40" width="24" height="40" fill="none" stroke="#1E63FF" strokeWidth="2.4" strokeLinecap="round" className="mx-auto">
        <path d="M12 2v34M5 29l7 7 7-7" />
      </svg>
    </div>
  );
}

const OUT = `${GLASS} flex flex-col items-center gap-[6px] px-[6px] py-3 text-center lg:min-h-[112px] lg:flex-row lg:gap-[18px] lg:px-5 lg:py-4 lg:text-left`;
const OUT_NAME = `text-[14px] font-bold lg:text-[18px] ${INK}`;

/**
 * "What it reads": six kinds of source run into Lyra, and a score, a message and your decision come
 * out. Each card opens the sources by name and what Lyra reads from each. Under them, the news and
 * industry feeds. Solo reads public prices itself, so its other cards say they are samples there.
 */
export function WhatItReads({ cards, wall, soloMode }: { cards: SourceCard[]; wall: SourceMark[]; soloMode: boolean }) {
  return (
    <section aria-labelledby="welcome-reads" className={SECTION}>
      <h2 id="welcome-reads" className={`mb-[18px] ${H2}`}>
        What it reads
      </h2>
      <div className="grid items-center lg:grid-cols-[400px_90px_132px_90px_1fr]">
        <ul className="grid list-none grid-cols-2 gap-[14px]">
          {cards.map((card) => {
            const sample = soloMode && card.sampleInSolo;
            return (
              <li key={card.id} className="grid">
                <OpensSheet
                  title={card.name}
                  className={`${GLASS} flex flex-col items-center justify-start p-[14px] text-center lg:h-[144px]`}
                  sheet={
                    <>
                      {sample ? <SheetLines lines={['In Solo this panel shows labelled samples.', 'In Community, Lyra reads these.']} /> : null}
                      <dl className={`space-y-3 text-sub ${sample ? 'mt-3' : ''}`}>
                        {card.reads.map((read) => (
                          <div key={read.source}>
                            <dt className="font-semibold text-ink">{read.source}</dt>
                            <dd className="text-ink-2">{read.what}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  }
                >
                  <span aria-hidden className="block self-stretch">
                    <SourcePicture id={card.id} />
                  </span>
                  <b className={`mb-2 mt-[6px] block text-[15px] font-bold ${INK}`}>{card.name}</b>
                  {sample ? (
                    <span className="inline-block rounded-full bg-well px-[10px] py-[2px] text-xs font-semibold text-ink-2">Sample in Solo</span>
                  ) : (
                    <span className="flex justify-center gap-[6px]">
                      {card.marks.map((mark) => (
                        <Mark key={mark.name} mark={mark} size={30} />
                      ))}
                      {card.id === 'news' ? <span className="w-more inline-grid h-[30px] place-items-center rounded-[8px] px-2 text-[12px] font-bold shadow-[0_3px_8px_-3px_rgba(14,30,58,0.4)]">+ more</span> : null}
                    </span>
                  )}
                </OpensSheet>
              </li>
            );
          })}
        </ul>

        <Wires defs from={[76, 230, 384]} to={[230, 230, 230]} />
        <DownArrow />
        <div aria-hidden className="relative mx-auto mb-5 mt-4 grid h-[120px] w-[120px] place-items-center lg:my-0">
          <span className="absolute inset-[-22px] rounded-[46px] border-2 border-[#1E63FF]/20 shadow-[0_0_0_14px_rgba(30,99,255,0.06)]" />
          <span className="relative rounded-[32px] shadow-[0_26px_50px_-18px_rgba(30,99,255,0.7)]">
            <BrandLogo size={120} />
          </span>
        </div>
        <DownArrow />
        <Wires from={[230, 230, 230]} to={[104, 230, 356]} />

        <ul className="grid list-none grid-cols-3 gap-[10px] lg:grid-cols-1 lg:gap-[14px]">
          <li className={OUT}>
            <svg aria-hidden viewBox="0 0 100 100" className={`h-[58px] w-[58px] lg:h-[72px] lg:w-[72px] ${INK}`}>
              <circle cx="50" cy="50" r="42" fill="none" stroke="#1E63FF" strokeOpacity=".16" strokeWidth="10" />
              <circle cx="50" cy="50" r="42" fill="none" stroke="#1E63FF" strokeWidth="10" strokeLinecap="round" strokeDasharray="221.676 264" transform="rotate(-90 50 50)" />
              <text x="50" y="60" textAnchor="middle" fontSize="30" fontWeight="700" fill="currentColor">
                84
              </text>
            </svg>
            <span className="grid justify-items-center gap-[4px] lg:justify-items-start">
              <b className={OUT_NAME}>Score</b>
              <DataMark kind="example" />
            </span>
          </li>
          <li className={OUT}>
            {/* Solo cannot send a message, so there the change is shown in the app, with no Telegram mark. */}
            {soloMode ? (
              <span aria-hidden className="grid h-[58px] w-[58px] place-items-center text-[#1E63FF] lg:h-[72px] lg:w-[72px]">
                <Smartphone size={40} strokeWidth={1.8} />
              </span>
            ) : (
              <span className="grid h-[58px] w-[58px] place-items-center lg:h-[72px] lg:w-[72px]">
                <ChannelLogo channel="telegram" size={46} />
              </span>
            )}
            <b className={OUT_NAME}>{soloMode ? 'In the app' : 'Message'}</b>
          </li>
          <li className={OUT}>
            <span aria-hidden className="grid h-[58px] w-[58px] place-items-center text-[#1E63FF] lg:h-[72px] lg:w-[72px]">
              <User size={40} strokeWidth={1.8} />
            </span>
            <b className={OUT_NAME}>You decide</b>
          </li>
        </ul>
      </div>

      {wall.length > 0 ? (
        <ul aria-label="News and industry feeds Lyra reads" className="mt-7 flex list-none flex-wrap justify-center gap-[9px] lg:gap-3">
          {wall.map((mark) => (
            <li key={mark.name} className="grid">
              <Mark mark={mark} size={46} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
