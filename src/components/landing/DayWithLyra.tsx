import Image from 'next/image';
import Link from 'next/link';
import { BellRing, MessageCircleQuestion, MoonStar, Radar, Sun, type LucideIcon } from 'lucide-react';
import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { DataMark } from '@/components/phone/DataLabel';
import { COMMUNITY_URL, DAY_PICTURES, type DayStep } from './landing-facts';
import { GLASS, H2, INK, INK_2, QUIET, SECTION } from './landing-style';

const STEP_ICONS: Record<DayStep['id'], LucideIcon> = { scans: Radar, morning: Sun, alert: BellRing, ask: MessageCircleQuestion, evening: MoonStar };

const TONES: Record<DayStep['tone'], string> = {
  green: 'linear-gradient(135deg,#17885a,#35c48a)',
  sky: 'linear-gradient(135deg,#1d93d2,#35b7f0)',
  violet: 'linear-gradient(135deg,#5b4bd6,#8b7bf0)',
};

const LINE = '#1f9d66,#2f6bff 30%,#2aa5e0 60%,#5b4bd6';
/** The quiet button, drawn a size smaller on a phone so it sits on one line beside its label. */
const CONNECT = `inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-[12px] border border-line-strong bg-white/70 px-3 text-[14px] font-[550] ${INK} hover:underline grow lg:px-5 lg:text-[15px]`;

/**
 * "A day with Lyra": what happens and when, then sample Telegram messages, then the way to connect.
 * The steps come from the page (which reads the schedule and whether the reads are being sent), so a
 * read that is not being sent is not drawn, and neither is its picture. A picture's caption carries no
 * time: the samples show the invite circle's times, and an account's reads arrive when it chooses.
 * Solo cannot send alerts, so there the section shows what happens in the app and says plainly that
 * Telegram is not part of Solo.
 */
export function DayWithLyra({ steps, soloMode }: { steps: DayStep[]; soloMode: boolean }) {
  const shown = new Set(steps.map((step) => step.id));
  const pictures = soloMode ? [] : DAY_PICTURES.filter((picture) => shown.has(picture.id));
  return (
    <section aria-labelledby="welcome-day" className={SECTION}>
      <h2 id="welcome-day" className={H2}>
        A day with Lyra
      </h2>
      <p className={`mb-[18px] mt-2 ${INK_2}`}>{soloMode ? 'In Solo, it all happens in the app.' : 'Sydney time.'}</p>
      <div className={`${GLASS} px-[14px] pb-[14px] pt-[18px] lg:px-[26px] lg:pb-5 lg:pt-[26px]`}>
        <ol
          className="relative grid list-none gap-[14px] lg:grid-cols-[repeat(var(--steps),minmax(0,1fr))] lg:gap-0 lg:text-center"
          style={{ '--steps': steps.length } as React.CSSProperties}
        >
          <li aria-hidden className="absolute bottom-[10px] left-[24px] top-[10px] w-[3px] rounded-[3px] lg:hidden" style={{ background: `linear-gradient(180deg,${LINE})` }} />
          <li
            aria-hidden
            className="absolute top-[53px] hidden h-[3px] rounded-[3px] lg:left-[calc(50%/var(--steps))] lg:right-[calc(50%/var(--steps))] lg:block"
            style={{ background: `linear-gradient(90deg,${LINE})` }}
          />
          {steps.map((step) => {
            const Icon = STEP_ICONS[step.id];
            return (
              <li key={step.id} className="relative grid grid-cols-[50px_76px_1fr] items-center gap-3 lg:grid-cols-1 lg:justify-items-center lg:gap-2">
                <span className={`col-start-2 row-start-1 text-[15px] font-bold tracking-[-0.02em] lg:col-start-1 lg:text-[19px] ${INK}`}>{step.when}</span>
                <span aria-hidden className="w-ring col-start-1 row-start-1 grid h-[50px] w-[50px] place-items-center rounded-full text-white lg:row-start-2" style={{ background: TONES[step.tone] }}>
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <b className={`col-start-3 row-start-1 text-[15px] font-[650] lg:col-start-1 lg:row-start-3 ${INK}`}>{step.name}</b>
              </li>
            );
          })}
        </ol>

        {pictures.length > 0 ? (
          <ul
            aria-label="Sample messages on Telegram"
            className="-mx-[14px] mt-[22px] flex snap-x snap-mandatory list-none gap-[14px] overflow-x-auto px-[14px] pb-[6px] lg:mx-auto lg:mt-[34px] lg:max-w-[860px] lg:justify-center lg:gap-[30px] lg:overflow-visible lg:px-0 lg:pb-0"
          >
            {pictures.map((picture) => (
              <li key={picture.id} className="w-[62%] shrink-0 snap-center text-center only:mx-auto sm:w-[calc((100%-28px)/3)] lg:w-[calc((100%-60px)/3)]">
                <figure>
                  <div className="overflow-hidden rounded-[24px] border-[6px] border-[#0f1a2c] bg-[#0f1a2c] shadow-[0_28px_46px_-28px_rgba(14,30,58,0.6)] lg:rounded-[30px] lg:border-[7px]" style={{ aspectRatio: '1170 / 1900' }}>
                    <Image src={`/landing/day/${picture.file}.webp`} alt={picture.alt} width={504} height={1000} loading="lazy" unoptimized className="block h-full w-full object-cover object-top" />
                  </div>
                  <figcaption className="mt-3 grid justify-items-center gap-[1px]">
                    <b className={`text-[16px] ${INK}`}>{picture.name}</b>
                    <span className="mt-1">
                      <DataMark kind="example" />
                    </span>
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-[22px] flex flex-wrap items-center gap-[10px] border-t border-[#788caa]/20 pt-4 lg:gap-3">
          {soloMode ? (
            <>
              <div className="min-w-0 flex-1 basis-[200px]">
                <p className={`text-[15px] font-bold ${INK}`}>Solo cannot send alerts, so Telegram is not part of Solo.</p>
                <p className={`text-[14px] ${INK_2}`}>Solo shows changes in the app.</p>
              </div>
              <a href={COMMUNITY_URL} className={QUIET}>
                Open Community
              </a>
            </>
          ) : (
            <>
              <ChannelLogo channel="telegram" size={38} />
              {/* No min-w-0: where the name and the button do not both fit (320), the button takes the next line and
                  fills it. Side by side, the name takes all the spare room and the button keeps its own width. */}
              <b className={`flex-[999_1_0%] whitespace-nowrap text-[15px] lg:text-[17px] ${INK}`}>On Telegram</b>
              <Link href="/telegram" prefetch={false} className={CONNECT}>
                Connect Telegram
              </Link>
              {shown.has('morning') || shown.has('evening') ? <p className={`basis-full text-[13px] ${INK_2}`}>You choose when the reads arrive.</p> : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
