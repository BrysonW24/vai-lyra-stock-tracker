import Link from 'next/link';
import { DoorOpen, UserPlus } from 'lucide-react';
import { ExploreFirstLink } from '@/components/simple/ExploreFirstLink';
import { GLASS, H2, INK, INK_2, SECTION } from './landing-style';

const DOOR = `${GLASS} grid content-start justify-items-center gap-[6px] px-[10px] py-5 text-center transition hover:brightness-[1.03] lg:px-4 lg:py-7`;
const TILE = 'mb-[6px] grid h-[60px] w-[60px] place-items-center rounded-[18px]';
const NAME = `text-[17px] font-bold tracking-[-0.01em] lg:text-[20px] ${INK}`;
const SUB = `text-[14px] ${INK_2}`;

/**
 * "Two ways in": look around with no account, or start. The second door is the page's own entry
 * (Create account on the account site; Set up Lyra or Open Lyra in Solo, which has no accounts).
 * Looking around is the demo on the account site and Solo's own "set up later" door in Solo.
 */
export function TwoWaysIn({ soloMode, entry, researchLine }: { soloMode: boolean; entry: { href: string; label: string }; /** The page's research-only line, repeated under the doors. */ researchLine: string }) {
  const look = (
    <>
      <span aria-hidden className={`${TILE} bg-[#788caa]/15 ${INK}`}>
        <DoorOpen size={30} strokeWidth={1.8} />
      </span>
      <b className={NAME}>Look around</b>
      <span className={SUB}>{soloMode ? 'Setup can wait' : 'No account'}</span>
    </>
  );
  return (
    <section aria-labelledby="welcome-ways" className={SECTION}>
      <h2 id="welcome-ways" className={`mb-[18px] ${H2}`}>
        Two ways in
      </h2>
      <div className="grid grid-cols-2 gap-[10px] lg:gap-[18px]">
        {soloMode ? (
          <ExploreFirstLink className={`${DOOR} cursor-pointer`}>{look}</ExploreFirstLink>
        ) : (
          <a href="/api/demo" className={DOOR}>
            {look}
          </a>
        )}
        <Link href={entry.href} className={DOOR}>
          <span aria-hidden className={`${TILE} text-white`} style={{ background: 'linear-gradient(120deg,#3f6bff,#2fb98a 60%,#f0a13a)' }}>
            <UserPlus size={30} strokeWidth={1.8} />
          </span>
          <b className={NAME}>{entry.label}</b>
          <span className={SUB}>{soloMode ? 'No account · Stays in this browser' : 'Saves your book · Telegram'}</span>
        </Link>
      </div>
      <p className={`mt-4 text-center text-[14px] ${INK_2}`}>{researchLine}</p>
    </section>
  );
}
