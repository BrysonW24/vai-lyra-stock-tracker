import type { ReactNode } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { ICON, SourceLine, Tag } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import type { Measure } from './cardWords';

// The render's rows (.rows li): 52px, the name 16px semibold (by pixels: on the 15px root, `text-base`
// paints 15px), the line under it 12px.
const ROW = 'flex min-h-[52px] items-center gap-[12px] py-1.5';
const NAME = 'block text-[16px] font-semibold leading-6 text-ink';
const UNDER = 'block text-xs text-ink-3';
const LINE = 'border-b border-line last:border-b-0';

/** A page of the system card: the mark, then the title with its back arrow. Public, outside the app shell. */
export function CardPage({ title, sub, backHref, children }: { title: string; sub: string; backHref: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-xl space-y-3 px-4 pb-12 pt-[max(12px,env(safe-area-inset-top))] text-ink">
      <BrandLogo size={32} showWordmark />
      <PageHeader title={title} sub={sub} backHref={backHref} />
      {children}
    </main>
  );
}

/**
 * The render's source line, on every page of the card. "How it works" goes to Support from the front
 * page, which anyone can read, and back to the card's front from the two inner pages (ruling 21 Dec).
 */
export function CardSource({ href }: { href: '/support' | '/transparency' }) {
  return <SourceLine source="Built from the code, so it cannot drift" href={href} />;
}

function StateTag({ ok }: { ok: boolean }) {
  return <Tag kind={ok ? 'good' : 'caution'}>{ok ? 'Passing' : 'Failing'}</Tag>;
}

/**
 * A check: its plain name, then its figure or its state. `brief` is the front page's row, the name and
 * the state alone; the measures page adds the line under the name and the figure.
 */
export function MeasureRow({ measure, brief = false }: { measure: Measure; brief?: boolean }) {
  return (
    <li className={`${ROW} ${LINE}`}>
      <span className="min-w-0 flex-1">
        <span className={NAME}>{measure.name}</span>
        {!brief && measure.line ? <span className={UNDER}>{measure.line}</span> : null}
      </span>
      {!brief && measure.value ? <span className="shrink-0 text-[16px] font-semibold tabular-nums text-ink">{measure.value}</span> : null}
      {measure.ok !== undefined && (measure.tagged || !measure.ok) ? <StateTag ok={measure.ok} /> : null}
    </li>
  );
}

/**
 * A rule: a tick or a cross in a 36px tile, then the rule. The tile shows the rule's side, so it takes
 * the status colours, not an Explore group's: a cross sits on amber, never red, because red means a
 * price fell.
 */
export function RuleRow({ text, allowed }: { text: string; allowed: boolean }) {
  const Icon = allowed ? Check : X;
  return (
    <li className={`flex min-h-[52px] items-center gap-[12px] py-[8px] ${LINE}`}>
      <span aria-hidden className={`grid h-[36px] w-[36px] shrink-0 place-items-center rounded-cell ${allowed ? 'bg-positive-tint text-positive' : 'bg-accent-tint text-accent'}`}>
        <Icon size={ICON.body} strokeWidth={ICON.stroke} />
      </span>
      <span className="min-w-0 flex-1 text-[16px] font-medium leading-[1.3] text-ink">{text}</span>
    </li>
  );
}

/** A row that opens another page, with the arrow. `plain` is for a file that is not a page (the JSON). */
export function LinkRow({ name, second, href, plain = false }: { name: string; second?: string; href: string; plain?: boolean }) {
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className={NAME}>{name}</span>
        {second ? <span className={UNDER}>{second}</span> : null}
      </span>
      <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
    </>
  );
  const look = `${ROW} transition hover:bg-panel`;
  return (
    <li className={LINE}>
      {plain ? (
        // A plain link: this is JSON, not a page, so the app router has nothing to prefetch.
        <a href={href} className={look}>{inside}</a>
      ) : (
        <Link href={href} className={look}>{inside}</Link>
      )}
    </li>
  );
}

/** A row that only names something, as the helpers page lists what each helper can use. */
export function NameRow({ name }: { name: string }) {
  return (
    <li className={`${ROW} ${LINE}`}>
      <span className={`min-w-0 flex-1 ${NAME}`}>{name}</span>
    </li>
  );
}
