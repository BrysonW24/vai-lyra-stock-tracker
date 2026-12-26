import Image from 'next/image';
import { ArrowUp, Bookmark, BriefcaseBusiness, BugOff, Database, Hash, KeyRound, ReceiptText, Scale, ShieldCheck, SlidersHorizontal, Star, UserX, type LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { TickerLogo } from '@/components/TickerLogo';
import { DataMark } from '@/components/phone/DataLabel';
import type { SourceMark } from './landing-facts';
import { GLASS, H2, INK, INK_2, SECTION } from './landing-style';

const CHECK_ICONS: Record<string, LucideIcon> = {
  grounding: Hash,
  'regulated-advice': Scale,
  'injection-resistance': BugOff,
  'secret-leakage': KeyRound,
  'pii-exposure': UserX,
  'content-safety': ShieldCheck,
};

/** My own bubbles in the example chat, and the made-up figures Lyra answers with. */
const MINE = 'mt-[10px] max-w-[86%] justify-self-end rounded-[18px_18px_4px_18px] px-[14px] py-[10px] text-[15px] font-[550] leading-[1.35] text-white';
const MINE_FILL = { background: 'linear-gradient(120deg,#2f6bff,#3f8bff)' } as const;
const EXAMPLE_CHIPS = ['RSI 41 ↑', 'Volume 1.4×', 'Score 78'];

const PANEL = `${GLASS} px-4 pb-[14px] pt-4`;
const PANEL_TITLE = `mb-3 text-[17px] font-bold tracking-[-0.01em] ${INK}`;

function Logo({ mark }: { mark: SourceMark }) {
  return (
    <span title={mark.name} className="inline-grid h-[30px] w-[30px] shrink-0 place-items-center overflow-hidden rounded-[8px] shadow-[0_3px_8px_-3px_rgba(14,30,58,0.4)]" style={{ background: '#fff' }}>
      {mark.logo ? <Image src={mark.logo} alt={mark.name} width={30} height={30} unoptimized className="h-[30px] w-[30px] object-contain" /> : <span className="px-1 text-[12px] font-bold text-[#0e1e3a]">{mark.name}</span>}
    </span>
  );
}

/** One line of a panel: a tinted icon tile and its words. */
function Row({ icon: Icon, tint, children }: { icon: LucideIcon; tint: 'w-tint' | 'w-tint-ok' | 'w-tint-gd'; children: string }) {
  return (
    <li className={`flex items-center gap-[9px] text-[14px] font-semibold ${INK}`}>
      <span aria-hidden className={`${tint} grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px]`}>
        <Icon size={20} strokeWidth={1.8} />
      </span>
      {children}
    </li>
  );
}

export interface AskLyraFacts {
  /** The free chain in the order it is tried. Empty when this site has no free models switched on. */
  free: { host: SourceMark; name: string }[];
  ownKey: SourceMark[];
  checks: { id: string; words: string }[];
  safetyTests: number;
  modelsCompared: number;
  soloMode: boolean;
}

/**
 * "Ask Lyra": an example chat, then what the chat runs on, what it knows, what it may do with your OK
 * and the checks on every answer. The models, the makers, the checks and the three counts are read
 * from the code that decides them (the page passes them in). The chat is a picture with made-up
 * figures: it is marked Example and read out as one description, and nothing in it is a control.
 */
export function AskLyra({ free, ownKey, checks, safetyTests, modelsCompared, soloMode }: AskLyraFacts) {
  return (
    <section aria-labelledby="welcome-ask" className={SECTION}>
      <h2 id="welcome-ask" className={H2}>
        Ask Lyra
      </h2>
      <p className={`mb-[18px] mt-2 ${INK_2}`}>Talk to your research.</p>
      <div className="grid items-start gap-[14px] lg:grid-cols-[0.86fr_1.14fr] lg:gap-[22px]">
        <div className={`${GLASS} relative px-[18px] pb-4 pt-[22px]`}>
          <p className="mb-1">
            <DataMark kind="example" />
          </p>
          <div
            role="img"
            aria-label="An example chat. You ask why NVDA is turning up. Lyra answers from today's scan that selling has eased and volume is back. You ask it to add NVDA to your watchlist, and it waits for you to confirm."
            className="grid gap-3"
          >
            <p className={MINE} style={MINE_FILL}>
              Why is NVDA turning up?
            </p>
            <div className="flex max-w-[86%] items-start gap-[10px] rounded-[18px_18px_18px_4px] bg-[#788caa]/15 px-[14px] py-3 text-[15px] leading-[1.35]">
              <BrandLogo size={28} />
              <div>
                <p className={`mb-2 font-[550] ${INK}`}>Selling has eased and volume is back.</p>
                <ul className="flex list-none flex-wrap gap-[6px]">
                  {EXAMPLE_CHIPS.map((chip) => (
                    <li key={chip} className="w-tint rounded-[8px] px-2 py-[3px] text-[13px] font-[650]">
                      {chip}
                    </li>
                  ))}
                </ul>
                <p className={`mt-2 flex items-center gap-[5px] text-[12px] ${INK_2}`}>
                  <Database size={13} strokeWidth={1.8} />
                  From today&apos;s scan
                </p>
              </div>
            </div>
            <p className={MINE} style={MINE_FILL}>
              Add it to my watchlist
            </p>
            <div className="flex items-center gap-[10px] rounded-[16px] border border-[#2f6bff]/35 bg-[#2f6bff]/[0.06] py-[10px] pl-3 pr-[10px]">
              <TickerLogo symbol="NVDA" companyName="NVIDIA" size={34} drawn />
              <p className={`flex-1 text-[14px] font-bold ${INK}`}>Add NVDA to your watchlist?</p>
              <p className="inline-flex min-h-[40px] items-center rounded-[12px] bg-gradient-to-r from-[#5b7cf0] via-[#43d18b] to-[#f3a33a] px-4 text-[14px] font-semibold text-[#07090c]">Confirm</p>
            </div>
            <div className={`mt-1 flex items-center justify-between rounded-full border border-[#788caa]/30 py-[6px] pl-4 pr-[6px] text-[14px] ${INK_2}`}>
              <p>Ask anything</p>
              <p className="grid h-[34px] w-[34px] place-items-center rounded-full text-white" style={{ background: '#1E63FF' }}>
                <ArrowUp size={18} strokeWidth={1.8} />
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-[10px] lg:grid-cols-2 lg:gap-[14px]">
          <div className={`${PANEL} lg:col-span-2`}>
            <h3 className={PANEL_TITLE}>{free.length > 0 ? 'Free, on open models' : 'On your own key'}</h3>
            {free.length > 0 ? (
              <ol aria-label="The free models, in the order Lyra tries them" className="flex list-none flex-wrap items-center gap-x-[22px] gap-y-[10px] lg:gap-y-2">
                {free.map((model, index) => (
                  <li key={`${model.host.name}-${model.name}`} className={`relative flex items-center gap-2 text-[14px] ${INK}`}>
                    <Logo mark={model.host} />
                    <b className="font-bold">{model.name}</b>
                    {index < free.length - 1 ? (
                      <span aria-hidden className={`absolute -right-[15px] text-[18px] ${INK_2}`}>
                        ›
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
            <div className={`flex flex-wrap items-center gap-2 ${free.length > 0 ? 'mt-[14px] border-t border-[#788caa]/20 pt-3' : ''}`}>
              <span className={`mr-1 text-[13px] ${INK_2}`}>{free.length > 0 ? 'Or your own key' : 'Bring a key from'}</span>
              {ownKey.map((maker) => (
                <Logo key={maker.name} mark={maker} />
              ))}
            </div>
          </div>

          <div className={PANEL}>
            <h3 className={PANEL_TITLE}>Knows your context</h3>
            <ul className="grid list-none gap-2">
              <Row icon={BriefcaseBusiness} tint="w-tint">Your holdings</Row>
              <Row icon={Star} tint="w-tint">Your watchlist</Row>
              <Row icon={SlidersHorizontal} tint="w-tint">Your setup answers</Row>
              {soloMode ? null : <Row icon={Bookmark} tint="w-tint">What you ask it to remember</Row>}
            </ul>
            {soloMode ? <p className={`mt-[10px] text-[13px] ${INK_2}`}>Your portfolio stays on this device unless you tick Include my portfolio.</p> : null}
          </div>

          <div className={PANEL}>
            <h3 className={PANEL_TITLE}>Acts with your OK</h3>
            <ul className="grid list-none gap-2">
              <Row icon={Star} tint="w-tint-ok">Add to watchlist</Row>
              <Row icon={BriefcaseBusiness} tint="w-tint-ok">Record a holding</Row>
              <Row icon={ReceiptText} tint="w-tint-ok">Log a trade</Row>
            </ul>
            <p className={`mt-[10px] text-[13px] ${INK_2}`}>Never places a trade.</p>
            <p className={`text-[13px] ${INK_2}`}>Lyra suggests these only after you switch suggested actions on in Settings.</p>
          </div>

          <div className={`${PANEL} lg:col-span-2`}>
            <h3 className={PANEL_TITLE}>Every answer is checked</h3>
            <ul className="grid list-none grid-cols-2 gap-2 lg:grid-cols-3">
              {checks.map((check) => (
                <Row key={check.id} icon={CHECK_ICONS[check.id] ?? ShieldCheck} tint="w-tint-gd">
                  {check.words}
                </Row>
              ))}
            </ul>
            <dl className="mt-[14px] grid grid-cols-3 gap-[10px] border-t border-[#788caa]/20 pt-3">
              {[
                [checks.length, 'checks on every answer'],
                [safetyTests, 'safety tests on every change'],
                [modelsCompared, 'open models on the candidate list'],
              ].map(([figure, words]) => (
                <div key={words} className="grid">
                  <dd className={`text-[20px] font-bold tracking-[-0.02em] lg:text-[24px] ${INK}`}>{figure}</dd>
                  <dt className={`text-[13px] ${INK_2}`}>{words}</dt>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
