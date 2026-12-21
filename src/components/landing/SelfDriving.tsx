import { KeyRound, Sparkles } from 'lucide-react';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { OpensSheet } from './OpensSheet';
import { LEVEL_STATE_WORDS, type Level } from './landing-facts';
import { GLASS, H2, INK, INK_2, SECTION, SheetLines, Status, STATUS_COLOUR } from './landing-style';

const ROAD = '#24324a';

/** The picture on each level's card. Decoration: the card's name and status say what it is. */
function LevelPicture({ id, off }: { id: Level['id']; off: boolean }) {
  const drawing = 'max-h-[70px] max-w-[92px] lg:h-[100px] lg:max-h-none lg:max-w-full';
  switch (id) {
    case 'scans':
      return (
        <svg viewBox="0 0 360 120" className={drawing}>
          <g fill="none" stroke="#1E63FF" strokeOpacity=".28">
            <circle cx="180" cy="118" r="34" />
            <circle cx="180" cy="118" r="68" />
            <circle cx="180" cy="118" r="102" />
          </g>
          <path d="M180 118L218 26" stroke="#1E63FF" strokeWidth="2" />
          <circle cx="224" cy="80" r="4" fill="#1E63FF" />
          <circle cx="138" cy="90" r="4" fill="#43d18b" />
          <circle cx="204" cy="104" r="4" fill="#f3a33a" />
        </svg>
      );
    case 'explains':
      return (
        <>
          <span className="absolute left-2 top-3 rounded-[12px_12px_12px_3px] px-2 py-1 text-[12px] font-semibold lg:left-[14px] lg:top-5 lg:px-3 lg:py-[6px] lg:text-[13px]" style={{ background: '#dbe7ff', color: '#0e1e3a' }}>
            Why?
          </span>
          <span
            className="absolute right-1 top-[46px] flex items-center gap-[5px] whitespace-nowrap rounded-[12px_12px_3px_12px] px-2 py-1 text-[12px] font-semibold shadow-[0_8px_18px_-10px_rgba(14,30,58,0.5)] lg:right-3 lg:top-[60px] lg:px-3 lg:py-[6px] lg:text-[13px]"
            style={{ background: '#fff', color: '#1650d0' }}
          >
            <Sparkles size={16} strokeWidth={1.8} className="hidden lg:block" />
            Selling eased
          </span>
        </>
      );
    case 'messages':
      return (
        <>
          <ChannelLogo channel="telegram" size={58} />
          {off ? null : (
            <span className="absolute left-[calc(50%+14px)] top-[10px] grid h-6 w-6 place-items-center rounded-full text-[13px] font-bold text-white lg:top-5" style={{ background: '#e5484d' }}>
              3
            </span>
          )}
        </>
      );
    case 'practises':
      return (
        <svg viewBox="0 0 200 120" className={drawing}>
          <path d="M10 96H40V82H70V86H100V62H130V48H160V28H190" fill="none" stroke="#189a66" strokeWidth="2.5" />
          {/* Two practice buys, as marks: a word this small could not be read on the card. */}
          <g fill="#189a66">
            <path d="M55 64l9 13H46z" />
            <path d="M115 44l9 13h-18z" />
          </g>
        </svg>
      );
    case 'winners':
      return (
        <svg viewBox="0 0 200 120" className={drawing}>
          <g stroke="#8b6be0" strokeOpacity=".55" strokeWidth="1.5">
            <path d="M40 30L100 60M40 60H100M40 90L100 60M100 60L160 40M100 60L160 80" />
          </g>
          <g fill="#8b6be0">
            <circle cx="40" cy="30" r="7" />
            <circle cx="40" cy="60" r="7" />
            <circle cx="40" cy="90" r="7" />
            <circle cx="100" cy="60" r="11" />
          </g>
          <circle cx="160" cy="40" r="8" fill="#43d18b" />
          <circle cx="160" cy="80" r="8" fill="#f3a33a" />
        </svg>
      );
    case 'trades':
      return <KeyRound size={44} strokeWidth={1.8} style={{ color: STATUS_COLOUR.off }} />;
  }
}

function Car() {
  return (
    <svg viewBox="0 0 64 34" width="64" height="34">
      <path d="M6 22c0-6 4-7 9-8l7-8c1-1 3-2 5-2h13c3 0 5 1 7 3l6 7c5 1 8 3 8 8v3H6z" fill="#1E63FF" />
      <path d="M24 8h8v7H18zM35 8h5l6 7H35z" fill="#cfe2ff" />
      <circle cx="18" cy="26" r="6" fill="#0e1e3a" />
      <circle cx="47" cy="26" r="6" fill="#0e1e3a" />
      <circle cx="18" cy="26" r="2.4" fill="#fff" />
      <circle cx="47" cy="26" r="2.4" fill="#fff" />
    </svg>
  );
}

/**
 * "Self-driving stock research": six levels along a road, each with what it is and whether it is on.
 * The car sits just past the last level that is on. Each card opens its words one tap deeper.
 */
export function SelfDriving({ levels }: { levels: Level[] }) {
  const lastOn = levels.reduce((last, level, index) => (level.state === 'on' ? index : last), -1);
  return (
    <section aria-labelledby="welcome-levels" className={SECTION}>
      <h2 id="welcome-levels" className={H2}>
        Self-driving stock research
      </h2>
      <p className={`mb-[18px] mt-2 ${INK_2}`}>How far it drives itself today.</p>
      <ol className="relative grid list-none gap-[14px] pl-[62px] lg:grid-cols-6 lg:pb-[96px] lg:pl-0">
        {/* The road: down the left on a phone, across the foot of the cards on a laptop. */}
        <li aria-hidden className="absolute bottom-0 left-0 top-0 w-[42px] rounded-[12px] lg:left-1/2 lg:top-auto lg:h-[62px] lg:w-screen lg:-translate-x-1/2 lg:rounded-none" style={{ background: ROAD }}>
          <span className="absolute bottom-0 left-1/2 top-0 -ml-[2px] border-l-4 border-dashed border-white/75 lg:bottom-auto lg:left-0 lg:right-0 lg:top-1/2 lg:-mt-[2px] lg:ml-0 lg:border-l-0 lg:border-t-4" />
        </li>
        {levels.map((level, index) => {
          const off = level.state === 'off';
          return (
            <li key={level.id} className="relative grid">
              <OpensSheet
                title={level.name}
                className={`${GLASS} grid grid-cols-[104px_1fr] items-center gap-x-[14px] overflow-hidden pr-[14px] lg:flex lg:flex-col lg:items-center lg:justify-start lg:px-[14px] lg:pb-[14px] lg:text-center ${off ? 'opacity-[0.72]' : ''}`}
                sheet={
                  <>
                    <p className="mb-3">
                      <Status kind={level.state} sheet>{LEVEL_STATE_WORDS[level.state]}</Status>
                    </p>
                    <SheetLines lines={level.words} />
                  </>
                }
              >
                <span aria-hidden className="relative row-span-2 grid h-[88px] w-[104px] place-items-center bg-gradient-to-b from-[#1E63FF]/10 to-transparent lg:-mx-[14px] lg:mb-[10px] lg:h-[112px] lg:w-auto lg:shrink-0 lg:self-stretch">
                  <LevelPicture id={level.id} off={off} />
                </span>
                <b className={`block self-end text-[16px] font-bold leading-tight lg:self-center ${INK}`}>{level.name}</b>
                <Status kind={level.state} className="self-start justify-self-start lg:mt-[3px] lg:self-center">
                  {LEVEL_STATE_WORDS[level.state]}
                </Status>
              </OpensSheet>
              <span
                aria-hidden
                className="absolute left-[-56px] top-1/2 z-[3] -mt-[15px] grid h-[30px] w-[30px] place-items-center rounded-full text-[14px] font-bold text-white lg:bottom-[-49px] lg:left-1/2 lg:top-auto lg:-ml-[15px] lg:mt-0"
                style={{ background: STATUS_COLOUR[level.state], boxShadow: `0 0 0 4px ${ROAD}` }}
              >
                {index + 1}
              </span>
              {index === lastOn ? (
                <span aria-hidden className="absolute left-[-73px] top-[calc(50%+22px)] z-[4] lg:bottom-[-52px] lg:left-[calc(50%+26px)] lg:top-auto">
                  <Car />
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
