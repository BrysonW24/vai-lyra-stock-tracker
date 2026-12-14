/**
 * Kit cards for Home (mockup revision 3): the mover pair ("What moved", up beside down) and the
 * offer card (the Telegram card). Kept apart from ScreenKit.tsx so these can land on their own.
 */
import { useId, type ReactNode } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { Action, ICON, kitLabelClass, TextAction } from '@/components/ScreenKit';

/** One name in the mover pair. The caller formats the move, sign included ("+8.7%", "-8.8%"). */
export type Mover = {
  symbol: string;
  move: string;
  tone: 'up' | 'down';
  /** As the exchange lists it. */
  company?: string;
  /** Its Explore group or industry, such as "Chips". */
  group?: string;
  /** Usually /tickers/SYMBOL. */
  href?: string;
};

const MOVE_TONE = { up: 'text-positive', down: 'text-negative-soft' } as const;

function MoverColumn({ label, movers, divided }: { label: string; movers: Mover[]; divided: boolean }) {
  // From useId, so two pairs on one page never share a list label.
  const id = useId();
  return (
    <div className={`min-w-0 px-4 py-3 ${divided ? 'border-l border-line' : ''}`}>
      <p id={id} className={kitLabelClass}>
        {label}
      </p>
      <ul aria-labelledby={id} className="mt-1">
        {movers.map((mover) => {
          const second = [mover.company, mover.group].filter(Boolean).join(' · ');
          const inside = (
            <>
              <span className="flex min-w-0 items-center gap-2">
                <TickerLogo symbol={mover.symbol} companyName={mover.company} size={28} drawn />
                <span className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{mover.symbol}</span>
                {/* 14px, not the render's 16: at 375px wide, 16 cuts four-letter symbols beside "+12.3%"; 14 cuts only the widest five-letter ones. */}
                <span className={`shrink-0 font-mono text-sub font-semibold tabular-nums ${MOVE_TONE[mover.tone]}`}>{mover.move}</span>
              </span>
              {second ? <span className="mt-0.5 block break-words text-xs text-ink-3">{second}</span> : null}
            </>
          );
          const look = 'flex min-h-11 flex-col justify-center py-1.5';
          return (
            <li key={mover.symbol}>
              {mover.href ? (
                <Link href={mover.href} prefetch={false} className={`${look} rounded-control`}>
                  {inside}
                </Link>
              ) : (
                <div className={look}>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * "What moved": up and down side by side, each with its label and rows. A side with no names is
 * left out and the other takes the full width; with neither, nothing is drawn. Sits under a row or
 * header that names it, inside a card.
 */
export function MoverPair({ up, down, upLabel = 'Up', downLabel = 'Down' }: { up: Mover[]; down: Mover[]; upLabel?: string; downLabel?: string }) {
  const sides = [
    { label: upLabel, movers: up },
    { label: downLabel, movers: down },
  ].filter((side) => side.movers.length > 0);
  if (!sides.length) return null;
  return (
    <div className={`grid border-t border-line ${sides.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {sides.map((side, index) => (
        <MoverColumn key={side.label} label={side.label} movers={side.movers} divided={index > 0} />
      ))}
    </div>
  );
}

type OfferAction = { label: string } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

/**
 * A card that offers one thing: the brand's icon, a bold title, one line, a close X, one wide button
 * and a small line under it. The button is the gradient primary, so a screen shows one offer card at
 * a time and nothing else gradient beside it; pass `quiet` where the screen already has its primary.
 */
export function OfferCard({
  icon,
  title,
  line,
  action,
  under,
  onDismiss,
  quiet = false,
}: {
  /** The brand's own mark, about 36px, such as <TelegramLogo size={36} />. */
  icon: ReactNode;
  title: string;
  line: string;
  action: OfferAction;
  under?: string;
  /** Leave out for an offer that cannot be put away. */
  onDismiss?: () => void;
  quiet?: boolean;
}) {
  return (
    <section aria-label={title} className="terminal-panel rounded-panel p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="inline-flex shrink-0">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-sm text-ink-2">{line}</p>
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={`Close: ${title}`}
            className="-mr-3 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition hover:text-ink"
          >
            <X aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          </button>
        ) : null}
      </div>
      <div className="mt-3">
        {action.href ? (
          <Action href={action.href} wide quiet={quiet}>
            {action.label}
          </Action>
        ) : (
          <Action onClick={action.onClick} wide quiet={quiet}>
            {action.label}
          </Action>
        )}
      </div>
      {under ? <p className="mt-[12px] text-center text-xs text-ink-3">{under}</p> : null}
    </section>
  );
}

/**
 * The top card of the Account pages, as account-hub.html draws it: the reader's icon in a 56px circle,
 * then their name large and one muted line under it ("Signed in"). On Profile the line beside the icon
 * is the action that changes it ("Change icon"), and the card goes on with the form as `children`.
 * The icon is 14px, as the approved render paints it: its own rule asks for 28px, but the render's
 * `.who span` rule wins over it.
 */
export function WhoCard({
  avatar,
  name,
  status,
  action,
  children,
}: {
  /** The reader's icon, an emoji such as the lizard every new account starts with. */
  avatar: string;
  name?: string;
  /** One muted line under the name: "Signed in", "This device". */
  status?: string;
  /** In place of the name, as Profile draws "Change icon". */
  action?: { label: string; href?: string; onClick?: () => void };
  /** The rest of the card, under the who line: Profile's form. */
  children?: ReactNode;
}) {
  return (
    <div className="terminal-panel rounded-card">
      <div className="flex items-center gap-[12px] p-[16px]">
        <span className="grid h-[56px] w-[56px] shrink-0 place-items-center rounded-full border border-line-strong bg-well text-sub">{avatar}</span>
        <div className="min-w-0">
          {name ? <p className="break-words text-title font-bold leading-[1.15] tracking-[-0.01em] text-ink">{name}</p> : null}
          {status ? <p className="text-sub text-ink-3">{status}</p> : null}
          {action ? <TextAction label={action.label} href={action.href} onClick={action.onClick} /> : null}
        </div>
      </div>
      {children}
    </div>
  );
}
