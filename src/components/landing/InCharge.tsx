import { Ban, CodeXml, Eye, LockKeyhole, Scale, type LucideIcon } from 'lucide-react';
import { OpensSheet } from './OpensSheet';
import type { InChargeCard } from './landing-facts';
import { GLASS, H2, INK, SECTION, SheetLines } from './landing-style';

const ICONS: Record<InChargeCard['id'], LucideIcon> = { trades: Ban, advice: Scale, working: Eye, maths: CodeXml, book: LockKeyhole };

/** "You stay in charge": five promises as picture cards. Each card's words are one tap deeper. */
export function InCharge({ cards }: { cards: InChargeCard[] }) {
  return (
    <section aria-labelledby="welcome-charge" className={SECTION}>
      <h2 id="welcome-charge" className={`mb-[18px] ${H2}`}>
        You stay in charge
      </h2>
      <ul className="grid list-none grid-cols-2 gap-[10px] lg:grid-cols-5 lg:gap-[14px]">
        {cards.map((card) => {
          const Icon = ICONS[card.id];
          return (
            <li key={card.id} className="grid last:col-span-2 lg:last:col-span-1">
              <OpensSheet title={card.name} className={`${GLASS} flex flex-col items-center justify-start gap-[10px] px-2 py-4 text-center lg:px-[10px] lg:py-5`} sheet={<SheetLines lines={card.words} />}>
                <span aria-hidden className="w-tint grid h-[50px] w-[50px] place-items-center rounded-[15px]">
                  <Icon size={26} strokeWidth={1.8} />
                </span>
                <b className={`text-[15px] font-[650] ${INK}`}>{card.name}</b>
              </OpensSheet>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
