'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Upload, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react';
import { Action, ICON, IconTile, Notice, SampleTag, ScoreChip, Tag, TextAction, kitChipClass, kitChipOnClass, kitLabelClass, type TileGroup } from '@/components/ScreenKit';
import { loadsAhead } from '@/components/kitLink';
import { LogoTile } from '@/components/LogoTile';
import { useModalDialog } from '@/components/useModalDialog';
import type { AiCompany } from '@/lib/ai/companies';
import type { LogoBroker } from '@/lib/ticker-logos';
import { Toggle } from '@/components/Toggle';

/**
 * The kit's controls and page furniture (lyra-ux/PATTERNS.md "Screen kit"): what a settings, filter
 * or practice page needs beyond the reading pieces in ScreenKit.tsx.
 */

/**
 * The kit's .field box on the control radius, its example at the box's 16px as the renders draw it (the app's
 * other placeholders stay small). 48px tall (sign in, setup), or 44px compact (Watchlist, alerts). Focus is a
 * 1.5px blue border in a 4px blue-tint ring; an error keeps a 1.5px red border.
 */
const FIELD = 'min-w-0 w-full rounded-control bg-panel px-[12px] text-body text-ink outline-none transition placeholder:text-body focus:ring-4 focus:ring-blue-tint';
const FIELD_TALL = 'h-[48px]';
/** The Watchlist and alerts renders' .field: a 44px box, what is typed in semibold, the example not. */
const FIELD_COMPACT = 'max-[375px]:px-2 h-11 font-semibold placeholder:font-normal';
const FIELD_CALM = 'border border-line-strong focus:border-[1.5px] focus:border-blue';
const FIELD_ERROR = 'border-[1.5px] border-negative';
const LABEL = 'mb-[4px] block text-sub font-semibold text-ink';
// The same controls on forms that keep a native input for parsing and paste handling.
export const compactFieldClass = `${FIELD} ${FIELD_COMPACT} ${FIELD_CALM}`;
export const fieldLabelClass = LABEL;
const HINT = 'mt-1 block text-xs text-ink-3';
const ERROR = 'mt-1 block text-xs text-negative-soft';

const BACK = '-ml-[12px] grid h-11 w-11 shrink-0 place-items-center text-ink-2';

/**
 * Whether the page before this one in the tab is a Lyra page: the reader moved here inside the app
 * (the page first loaded in this tab is another one), or a Lyra page linked here with a full load.
 * The address is compared without its #part, so jumping within the page does not count.
 */
export function cameFromLyra(): boolean {
  if (typeof window === 'undefined' || window.history.length < 2) return false;
  // Pathnames, not whole addresses: a replace that only changes the query (onboarding's ?beat=) or the
  // hash adds no page to go back to, so it is not a move inside the app.
  const first = window.performance?.getEntriesByType?.('navigation')[0]?.name;
  if (first && new URL(first, window.location.href).pathname !== window.location.pathname) return true;
  return document.referrer !== '' && new URL(document.referrer, window.location.href).origin === window.location.origin;
}

/**
 * Back that goes to the previous page when it is a Lyra page, and to `fallback` when it is not: a
 * page opened from a link in a message, from another site, in a new tab, or as the iPhone app's
 * first screen.
 */
export function useBackOr(fallback: string) {
  const router = useRouter();
  return () => {
    if (cameFromLyra()) router.back();
    else router.push(fallback);
  };
}

function BackOr({ fallback }: { fallback: string }) {
  const goBack = useBackOr(fallback);
  return (
    <button type="button" onClick={goBack} aria-label="Back" className={BACK}>
      <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
    </button>
  );
}

/**
 * Back with its word, on a row of its own above a view's title, as portfolio-holding.html draws
 * "‹ Portfolio" over an opened holding: the chevron in ink-2 in a 44px box set 12px into the margin, so
 * the mark lines up with the page's edge, then the word at 14px in ink-3. The whole row is the one
 * control, 44px tall, with 4px taken back above and below. A screen reader hears "Back to Portfolio".
 * `onBack` for a view inside one page (the holding opened from the list on a phone), `href` for a page.
 */
export function BackRow({ label, href, onBack }: { label: string } & ({ href: string; onBack?: never } | { onBack: () => void; href?: never })) {
  const look = '-my-[4px] -ml-[12px] flex min-h-11 w-fit items-center pr-[8px] text-sub text-ink-3 transition hover:text-ink';
  const inside = (
    <>
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center text-ink-2">
        <ChevronLeft size={ICON.body} strokeWidth={ICON.stroke} />
      </span>
      {/* The space sits outside the hidden words: one inside them is dropped from the spoken name. */}
      <span className="sr-only">Back to</span> {label}
    </>
  );
  if (onBack) {
    return (
      <button type="button" onClick={onBack} className={look}>
        {inside}
      </button>
    );
  }
  return (
    <Link href={href!} prefetch={loadsAhead(href!)} className={look}>
      {inside}
    </Link>
  );
}

/**
 * Back, the page's name, and one muted line. A page outside the app shell shows the Lyra mark before its name.
 * `large` puts the name on its own line under the back arrow and the mark, at 34px: the renders' .q, for sign
 * in, create account and the setup steps. `onBack` is a back button for a step inside one page (a form's
 * second state), in place of a link. `sample` puts the Sample tag after the name, on a page that shows the
 * sample and not the reader's own.
 */
export function PageHeader({
  title,
  sub,
  backHref,
  backPrefetch,
  backFallback,
  onBack,
  mark,
  large = false,
  sample = false,
}: {
  title: string;
  /** A node is for a line that says more where there is room for it. */
  sub?: ReactNode;
  /** The page shows the sample portfolio: "Sample" beside its name. */
  sample?: boolean;
  backHref?: string;
  /**
   * `false` stops the back link loading its page ahead of a tap (next/link prefetches by default).
   * For a Back to a ticker page the reader may hold or watch, such as More about's: a prefetch sends
   * the ticker in a web address before anyone chooses it (ticker-link-prefetch.test.ts).
   */
  backPrefetch?: boolean;
  /**
   * Back to the previous page when there is one, else to this page (legal-page.html's builder note:
   * "back to where the reader came from when there is history").
   */
  backFallback?: string;
  onBack?: () => void;
  mark?: ReactNode;
  large?: boolean;
}) {
  const back = onBack ? (
    <button type="button" onClick={onBack} aria-label="Back" className={BACK}>
      <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
    </button>
  ) : backFallback ? (
    <BackOr fallback={backFallback} />
  ) : backHref ? (
    <Link href={backHref} prefetch={backPrefetch} aria-label="Back" className={BACK}>
      <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
    </Link>
  ) : null;
  /** The tag sits after the name and drops under a long one. It is outside the h1, so the page's name stays its name. */
  const name = (look: string, above = '') =>
    sample ? (
      <div className={`flex flex-wrap items-center gap-x-[8px] gap-y-[4px] ${above}`}>
        <h1 className={look}>{title}</h1>
        <SampleTag />
      </div>
    ) : (
      <h1 className={`${above} ${look}`}>{title}</h1>
    );
  if (large) {
    return (
      <div>
        {back || mark ? (
          <div className="flex items-center gap-[8px]">
            {back}
            {mark ? <span className="inline-flex shrink-0">{mark}</span> : null}
          </div>
        ) : null}
        {name('text-figure font-bold leading-[1.1] tracking-[-0.02em] text-ink', back || mark ? 'mt-[12px]' : '')}
        {sub ? <p className="mt-[12px] text-sub text-ink-2">{sub}</p> : null}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {back}
      {mark ? <span className="mr-1 inline-flex shrink-0">{mark}</span> : null}
      <div className="min-w-0">
        {name('text-title font-bold leading-tight tracking-[-0.01em] text-ink')}
        {sub ? <p className="text-sm text-ink-3">{sub}</p> : null}
      </div>
    </div>
  );
}

/** How a SwitchRow ends: the switch, or a word that acts in its place. */
type SwitchEnd =
  | {
      checked: boolean;
      onChange: (checked: boolean) => void;
      disabled?: boolean;
      /** On, but doing nothing just now (alerts are paused): grey in place of blue. It still turns on and off. */
      quiet?: boolean;
    }
  | {
      /** A word in place of the switch, as the alerts sheet's "Connect" on a Telegram not yet joined. */
      action: { label: string; href?: string; onClick?: () => void };
    };

/**
 * A setting that is on or off: its name, at most one muted line (it wraps where it does not fit, never cut), and the switch. Blue when on: green
 * means up. As the renders' .srow: 52px high, the name 16px medium, the muted line 12px. `icon` puts a
 * 36px tile first. Use `mark` for custom artwork and `action` for a word in place of the switch.
 */
export function SwitchRow(props: { name: string; second?: string; icon?: LucideIcon; mark?: ReactNode; group?: TileGroup } & SwitchEnd) {
  const { name, second, icon, mark, group } = props;
  return (
    <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-1.5 last:border-b-0">
      {mark ?? (icon ? <IconTile icon={icon} group={group} row /> : null)}
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium text-ink">{name}</span>
        {second ? <span className="block break-words text-xs text-ink-3">{second}</span> : null}
      </span>
      {'action' in props ? (
        <TextAction label={props.action.label} href={props.action.href} onClick={props.action.onClick} />
      ) : (
        <Toggle checked={props.checked} onChange={props.onChange} label={name} disabled={props.disabled} largeTarget onClassName={props.quiet ? 'bg-ink-3' : 'bg-blue'} offClassName="bg-line-strong" />
      )}
    </li>
  );
}

/** Ties a box to the line under it, for a screen reader. */
const noteId = (id: string, error?: ReactNode, hint?: ReactNode) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

/** The one line under a box: what is wrong with it, or else its hint. */
function FieldNote({ id, error, hint }: { id: string; error?: ReactNode; hint?: ReactNode }) {
  if (error) return <span id={noteId(id, error)} role="alert" className={ERROR}>{error}</span>;
  return hint ? <span id={noteId(id, error, hint)} className={HINT}>{hint}</span> : null;
}

/**
 * Keeps what was typed before the app started. A box the server sends already open can be typed in on a slow phone
 * while the app is still on its way. React leaves those words in the box and never hears of them, so the next redraw
 * put the old value back. As the app starts, the page is told what the box holds. A box the app draws itself already
 * holds its value, so nothing is said. One case is still lost: words typed over text already in a several-line box,
 * which React puts back before this runs. No screen sends one with text in it.
 */
function useKeepsTyped<Box extends HTMLInputElement | HTMLTextAreaElement>(value: string, onChange: (value: string) => void) {
  const box = useRef<Box>(null);
  const first = useRef({ value, onChange });
  useLayoutEffect(() => {
    const typed = box.current?.value;
    // Line ends are left out of it: a browser rewrites them in a box by itself, and drops them from a one-line box.
    const words = (text: string) => text.replace(/[\r\n]/g, '');
    if (typed !== undefined && words(typed) !== words(first.current.value)) first.current.onChange(typed);
  }, []);
  return box;
}

/** One line of typed input, with its label above and at most one hint or one error below. For more than a line, `TextArea`. */
export function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  type = 'text',
  inputMode,
  placeholder,
  input,
  suffix,
  compact = false,
  hideLabel = false,
  below,
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  /** Two sentences go in as `<Sentences>`, one to a line. */
  hint?: ReactNode;
  /** What is wrong with this box. It takes the hint's place. */
  error?: ReactNode;
  type?: 'text' | 'email' | 'number' | 'search' | 'password';
  inputMode?: 'text' | 'decimal' | 'numeric' | 'email';
  placeholder?: string;
  /** Anything else the box needs: name, autoComplete, pattern, and what a suggestion list needs. */
  input?: Pick<
    InputHTMLAttributes<HTMLInputElement>,
    | 'name'
    | 'autoComplete'
    | 'pattern'
    | 'required'
    | 'maxLength'
    | 'autoCapitalize'
    | 'enterKeyHint'
    | 'onFocus'
    | 'onBlur'
    | 'onKeyDown'
    | 'role'
    | 'aria-expanded'
    | 'aria-controls'
    | 'aria-activedescendant'
    | 'aria-autocomplete'
  >;
  /** A control inside the box on the right, such as "Show". */
  suffix?: ReactNode;
  /** The 44px box of a one-line add row (Watchlist, alerts): what is typed reads semibold. */
  compact?: boolean;
  /** Keeps the label for screen readers only, where the box's example names it ("Ticker"). */
  hideLabel?: boolean;
  /** Something anchored under the box, such as a suggestion list placed `absolute top-full`. */
  below?: ReactNode;
}) {
  const id = useId();
  const box = useKeepsTyped<HTMLInputElement>(value, onChange);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : LABEL}>
        {label}
      </label>
      <span className="relative block">
        <input
          {...input}
          ref={box}
          id={id}
          type={type}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={noteId(id, error, hint)}
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD} ${error ? FIELD_ERROR : FIELD_CALM} ${compact ? FIELD_COMPACT : FIELD_TALL} ${suffix ? 'pr-16' : ''}`}
        />
        {suffix ? <span className="absolute right-1 top-0 flex h-full items-center">{suffix}</span> : null}
        {below}
      </span>
      <FieldNote id={id} error={error} hint={hint} />
    </div>
  );
}

/**
 * Typed input that can run over several lines, as feedback.html draws it: `TextField`'s label, box and
 * line below, on a box at least 96px tall. It grows with the words up to 240px, then scrolls inside
 * (a browser that cannot grow it scrolls from the start).
 */
export function TextArea({
  label,
  value,
  onChange,
  hint,
  error,
  placeholder,
  input,
  hideLabel = false,
}: {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  /** What is wrong with this box. It takes the hint's place. */
  error?: string;
  placeholder?: string;
  /** Anything else the box needs. `readOnly` keeps the words in view while they are being sent. */
  input?: Pick<TextareaHTMLAttributes<HTMLTextAreaElement>, 'name' | 'maxLength' | 'required' | 'readOnly' | 'autoCapitalize' | 'enterKeyHint' | 'onFocus' | 'onBlur' | 'onKeyDown'>;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
}) {
  const id = useId();
  const box = useKeepsTyped<HTMLTextAreaElement>(value, onChange);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : LABEL}>
        {label}
      </label>
      <textarea
        {...input}
        ref={box}
        id={id}
        rows={3}
        value={value}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={noteId(id, error, hint)}
        onChange={(event) => onChange(event.target.value)}
        className={`${FIELD} ${error ? FIELD_ERROR : FIELD_CALM} block max-h-[240px] min-h-[96px] resize-none py-[10px] leading-[1.4] [field-sizing:content]`}
      />
      <FieldNote id={id} error={error} hint={hint} />
    </div>
  );
}

type Option<T extends string> = { value: T; label: string };

/** One choice from a longer list. For two or three choices, use Segmented. */
export function SelectField<T extends string>({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Option<T>[];
  hint?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <span className="relative block">
        <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)} className={`${FIELD} ${FIELD_TALL} ${FIELD_CALM} appearance-none pr-9`}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
      </span>
      {hint ? <span className={HINT}>{hint}</span> : null}
    </div>
  );
}

/**
 * Two or three choices where one is always chosen, side by side. Equal widths until a word needs more: then its choice
 * takes what the word needs and the others share the rest. A longer label folds between its words, so every label keeps
 * at least 6px at each side (8px would fold Set a goal's names at 320). Important, because globals.css makes every grid's columns equal on a phone, where words run out.
 */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Option<T>[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid !auto-cols-[minmax(min-content,1fr)] grid-flow-col gap-[4px] rounded-control bg-well p-[4px]">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`min-h-11 rounded-[7px] px-[6px] py-[4px] text-sub ${on ? 'bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.15)]' : 'text-ink-2'}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The time a chart covers, over the chart, as the renders' `.range` draws it: a quiet row of short words (1W,
 * 1M, 1Y, Since bought), the chosen one on a well. Quieter than `Segmented`, so the picture leads and the two
 * can sit one over the other. Each choice is 44px or more both ways and the row wraps if it must. Offer only
 * spans the data can fill. `label` names it for a screen reader ("Time shown").
 */
export function SpanSwitch<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: Option<T>[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-[4px]">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`min-h-[44px] min-w-[44px] rounded-control px-[8px] text-sub ${on ? 'bg-well font-semibold text-ink' : 'text-ink-2'}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** One row of chips that filter a list, or pick a day. One is chosen. */
export function Chips<T extends string>({
  label,
  value,
  onChange,
  options,
  even = false,
  oneRow = false,
}: {
  label: string;
  /** null presses none, for a choice not read yet (a saved theme before mount). */
  value: T | null;
  onChange: (value: T) => void;
  options: Option<T>[];
  /** One fixed width for every chip, so nothing moves when the pressed one turns bold. */
  even?: boolean;
  /**
   * The chips stay on one line and the row scrolls sideways, as the Discover renders draw a long set
   * (13 themes on /small-caps): no wrapping, no scrollbar, the last chip cut at the edge to say there
   * is more. The chosen chip is drawn first (explore-small-caps.html, "Fusion" chosen), and after a
   * choice the row goes back to its start with focus kept on the chosen chip. Tab reaches every chip,
   * and the browser scrolls a focused chip into view.
   */
  oneRow?: boolean;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const chose = useRef<{ refocus: boolean } | null>(null);
  const shown = oneRow && value !== null ? [...options.filter((o) => o.value === value), ...options.filter((o) => o.value !== value)] : options;
  useEffect(() => {
    const row = rowRef.current;
    if (!oneRow || !row || !chose.current) return;
    const { refocus } = chose.current;
    chose.current = null;
    row.scrollLeft = 0;
    // Drawing the chosen chip first moves its node, which drops focus: put it back where the tap left it.
    if (refocus) row.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, [value, oneRow]);
  return (
    // One row: 4px of room inside the scroll box, taken back as margin, so the 2px focus ring (2px out)
    // is not clipped and the row does not move.
    <div ref={rowRef} role="group" aria-label={label} className={oneRow ? 'no-scrollbar -m-[4px] flex gap-2 overflow-x-auto p-[4px]' : 'flex flex-wrap gap-2'}>
      {shown.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (oneRow && !on) chose.current = { refocus: Boolean(rowRef.current?.contains(document.activeElement)) };
              onChange(option.value);
            }}
            className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm ${oneRow ? 'shrink-0 whitespace-nowrap' : ''} ${even ? 'w-24 justify-center' : ''} ${on ? kitChipOnClass : kitChipClass}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A row that opens to show one or two more lines. `icon` puts a tile before the name (the Portfolio
 * render's "How your book is split"); `chevron="right"` draws its right-pointing mark, turned down
 * while open. The default points down, as the Updates render draws it. `value` takes the mark's place,
 * as portfolio-holding.html draws a holding's Dividends ("$0.80 a year").
 */
export function OpeningRow({
  name,
  preview,
  children,
  open,
  second,
  icon,
  group = 'desk',
  broker,
  chevron = 'down',
  value,
  openGroup,
  onOpen,
  secondWraps = false,
  secondStays = false,
  score,
}: {
  name: string;
  children: ReactNode;
  open?: boolean;
  /**
   * Rows given the same word open one at a time: opening one closes the others (the details
   * element's own name, so no script runs). Leave out for rows that open on their own.
   */
  openGroup?: string;
  /** Called each time the row opens: for content that is read only once it is asked for. */
  onOpen?: () => void;
  /** A preview below the header, replaced by the full content when open. */
  preview?: ReactNode;
  /** A line under the name while closed. */
  second?: string;
  /** Show the whole second line, wrapping as it must, instead of two lines cut with "...". */
  secondWraps?: boolean;
  /** Keep the second line while the row is open, as ticker-v3.html keeps a factor's reading over its detail. Without it the line gives way to the content. */
  secondStays?: boolean;
  /** A score chip before the chevron (or the value), as ticker-v3.html ends a factor row. `null` draws the chip with a dash: not scored. */
  score?: number | null;
  icon?: LucideIcon;
  group?: TileGroup;
  /** A broker's logo box before the name, in place of an icon: the row is about that broker. */
  broker?: LogoBroker;
  chevron?: 'down' | 'right';
  /** What the row comes to, muted at the right end in place of the chevron. Without one the chevron stays. */
  value?: string;
}) {
  const Mark = chevron === 'right' ? ChevronRight : ChevronDown;
  const turn = chevron === 'right' ? 'group-open/open:rotate-90' : 'group-open/open:rotate-180';
  const title = second ? (
    <span className="min-w-0 py-2">
      <span className="block">{name}</span>
      <span className={`${secondWraps ? 'block break-words' : 'line-clamp-2'} text-xs font-normal text-ink-3 ${secondStays ? '' : 'group-open/open:hidden'}`}>{second}</span>
    </span>
  ) : (
    <span className="min-w-0">{name}</span>
  );
  const end = value ? (
    <span className="min-w-0 break-words text-right text-sub font-normal text-ink-3">{value}</span>
  ) : (
    <Mark aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`shrink-0 text-ink-3 transition-transform ${turn}`} />
  );
  return (
    <li className="border-b border-line last:border-b-0">
      {/* A named group: a row inside an open row turns only by its own state, not its parent's. */}
      <details open={open} name={openGroup} onToggle={onOpen ? (event) => { if (event.currentTarget.open) onOpen(); } : undefined} className="group/open peer">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
          {icon || broker ? (
            <span className="flex min-w-0 items-center gap-[12px]">
              {icon ? <IconTile icon={icon} group={group} /> : broker ? <LogoTile broker={broker} name={name} /> : null}
              {title}
            </span>
          ) : (
            title
          )}
          {score === undefined ? (
            end
          ) : (
            // With a value the pair may shrink, so a long value wraps under itself and never passes the card's edge.
            <span className={`flex items-center gap-[10px] ${value ? 'min-w-0' : 'shrink-0'}`}>
              <span className="shrink-0"><ScoreChip score={score} /></span>
              {end}
            </span>
          )}
        </summary>
        <div className="pb-3 text-sm text-ink-2">{children}</div>
      </details>
      {preview ? <div className="pb-[12px] text-sub text-ink-2 peer-open:hidden">{preview}</div> : null}
    </li>
  );
}

/**
 * The head of one item opened over its list, in a drawer: Back to the list, the item's name at the page
 * title's 20px, and what it is under it ("Adobe earnings" over "ADBE · Adobe · Software"), as the renders'
 * .head draws an opened event, name or finding. It looks like PageHeader, but the name is an h2: the page
 * behind keeps its h1. `backRef` lets the drawer put the focus on Back when it opens. A sheet of choices
 * (Sort, Show) keeps its title and Close, as `Sheet` draws them.
 */
export function SheetHead({ title, sub, onBack, backRef }: { title: string; sub?: string; onBack: () => void; backRef?: Ref<HTMLButtonElement> }) {
  return (
    <div className="flex items-center gap-[8px]">
      <button ref={backRef} type="button" onClick={onBack} aria-label="Back" className={BACK}>
        <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
      </button>
      <div className="min-w-0">
        <h2 className="break-words text-title font-bold leading-tight tracking-[-0.01em] text-ink">{title}</h2>
        {sub ? <p className="break-words text-sub text-ink-3">{sub}</p> : null}
      </div>
    </div>
  );
}

/** One step of a `Trail`: the name of a place, and what goes back to it. The last step is where the reader is. */
export type TrailStep = { name: string; onOpen?: () => void };

/**
 * The line of names at the top of a view opened from another, as kit-charts-lyra-draw-1-v3.html draws it: "Radar › NVDA ›
 * TSM", each earlier name a way back to it and the last in ink. From three names it starts with a back arrow, which
 * goes one step back. A long trail wraps and no name is cut. `onClose` adds
 * Close at the right. The names only: what is under them, and how the view opens, is the screen's own.
 */
export function Trail({ steps, onClose }: { steps: TrailStep[]; onClose?: () => void }) {
  if (steps.length === 0) return null;
  const before = steps.length > 2 ? steps[steps.length - 2] : undefined;
  return (
    <div className="flex items-start justify-between gap-[8px]">
      <nav aria-label="How you got here" className="flex min-w-0 flex-1 items-start">
        {before?.onOpen ? (
          <button type="button" aria-label={`Back to ${before.name}`} onClick={before.onOpen} className={BACK}>
            <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
          </button>
        ) : null}
        <ol className="flex min-w-0 flex-wrap items-center gap-x-[8px] text-sub">
          {steps.map(({ name, onOpen }, place) => {
            const here = place === steps.length - 1;
            return (
              <li key={`${place}-${name}`} className="flex min-h-11 min-w-0 items-center gap-[8px]">
                {here || !onOpen ? (
                  <span aria-current={here || undefined} className={`min-w-0 break-words ${here ? 'font-semibold text-ink' : 'text-ink-2'}`}>{name}</span>
                ) : (
                  <button type="button" onClick={onOpen} className="min-h-11 min-w-11 break-words text-left text-blue-info underline underline-offset-2">
                    {name}
                  </button>
                )}
                {here ? null : <span aria-hidden className="text-ink-3">›</span>}
              </li>
            );
          })}
        </ol>
      </nav>
      {onClose ? (
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2">
          <X aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * A panel over the page: from the bottom on a phone, in the middle on a wide screen. Escape closes it.
 * It is drawn where it is opened from, so it sets its own left alignment: a button inside a centred empty
 * state would otherwise centre everything in the sheet. A line that should be centred says so itself.
 */
export function Sheet({ open, title, onClose, children, wide }: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * 'side': from 768px up, a 420px panel down the right edge with the page left in view beside it, for
   * a sheet whose changes show on the page as they are made (Customise Home). The same bottom sheet
   * below 768px.
   * 'columns': the usual centred sheet, up to 760px across from 768px up, for one whose body sits in two
   * columns there (feedback.html: the form beside what will be posted). The caller lays out the columns.
   * Without either every Sheet is unchanged.
   */
  wide?: 'side' | 'columns';
}) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  useModalDialog({ open, container, onEscape: onClose });
  if (!open) return null;
  const side = wide === 'side';
  return (
    // No margin of its own: a list with gaps (`space-y`) would push the whole cover down and leave a strip undimmed.
    <div style={{ margin: 0 }} className={side ? 'fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end' : 'fixed inset-0 z-50 flex items-end justify-center sm:items-center'}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className={side ? 'absolute inset-0 bg-black/40 md:bg-transparent' : 'absolute inset-0 bg-black/40'} />
      <div
        ref={container}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        data-sheet={wide}
        className={
          side
            ? 'relative max-h-[85dvh] w-full overflow-y-auto rounded-t-panel border border-line bg-panel p-4 text-left pb-[max(1rem,env(safe-area-inset-bottom))] md:max-h-none md:w-[420px] md:rounded-none md:border-y-0 md:border-r-0 md:pt-[max(1rem,env(safe-area-inset-top))] md:shadow-2xl'
            : `relative max-h-[85dvh] w-full overflow-y-auto rounded-t-panel border border-line bg-panel p-4 text-left pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-panel${wide === 'columns' ? ' md:max-w-[min(760px,calc(100%-32px))]' : ''}`
        }
      >
        <span aria-hidden className={side ? 'mx-auto -mt-1 mb-2 block h-1 w-9 rounded-full bg-line-strong md:hidden' : 'mx-auto -mt-1 mb-2 block h-1 w-9 rounded-full bg-line-strong sm:hidden'} />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={id} className="text-title font-bold tracking-[-0.01em] text-ink">
            {title}
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2">
            <X aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Asking before something is removed for good. The row that starts it and both buttons are in ink:
 * red is kept for falling figures. The red notice says what is lost.
 */
export function ConfirmSheet({
  open,
  title,
  loss,
  lines,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
}: {
  open: boolean;
  title: string;
  /** What is lost, in one sentence. */
  loss: string;
  lines?: string[];
  /** Names the act: "Delete my account", not "OK". */
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <Notice kind="trouble" headline={loss} lines={lines} />
      <div className="mt-4 grid gap-2">
        <Action quiet wide onClick={onConfirm} disabled={busy} className="font-semibold">
          {confirmLabel}
        </Action>
        <Action quiet wide onClick={onClose}>
          Keep it
        </Action>
      </div>
    </Sheet>
  );
}

/** One choice in a ChoiceList: its name, at most one muted line, and for `pick` an optional icon tile. */
export type Choice<T extends string> = { value: T; label: string; second?: string; icon?: LucideIcon; group?: TileGroup; /** The mark of the company the choice is about, before its name. */ company?: AiCompany };

/** The keyboard mark for a row whose input is hidden: the app's 2px blue ring, drawn inside the row. */
const FOCUS_ROW =
  'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-blue-focus';

type ChoiceListProps<T extends string> = {
  /** The question, for a screen reader: the sheet or page shows it as its title. */
  label: string;
  /**
   * The id of a heading already on screen that asks the question. The list takes its name from that
   * heading instead of a hidden legend, so the question is not read twice.
   */
  labelledBy?: string;
  choices: Choice<T>[];
  /**
   * How the chosen one shows. `tag`: a green "On" at its end, on 52px rows, as in a settings list.
   * `tile`: two columns of compact choices so the selected example remains visible.
   * `check`: a blue check on 44px lines with no rules between, as the radar's Sort by draws it.
   * `pick`: a round mark (square for `multiple`) on a blue-tinted 56px row, with an optional tile, as
   * setup's answers draw it.
   */
  mark?: 'tag' | 'check' | 'pick' | 'tile';
  /** The word on the chosen row for `mark="tag"`. */
  tagWord?: string;
} & (
  | { multiple?: false; value: T | null; onChange: (value: T) => void }
  | { multiple: true; value: T[]; onChange: (value: T[]) => void }
);

/**
 * One choice from a short list, in a sheet or a card, on the browser's own radio buttons (checkboxes
 * for `multiple`): arrow keys move between them, and a screen reader hears the question and which one
 * is chosen. The rows carry their own 16px sides (`tag`, `pick`), so put them straight in a sheet or
 * a `terminal-panel rounded-card overflow-hidden` card; `check` lines sit in a padded sheet.
 */
export function ChoiceList<T extends string>(props: ChoiceListProps<T>) {
  const { label, labelledBy, choices, mark = 'tag', tagWord = 'On' } = props;
  const name = useId();
  const chosen = (value: T) => (props.multiple ? props.value.includes(value) : props.value === value);
  const choose = (value: T) => {
    if (props.multiple) {
      props.onChange(props.value.includes(value) ? props.value.filter((item) => item !== value) : [...props.value, value]);
    } else {
      props.onChange(value);
    }
  };
  const tile = mark === 'tile';
  const size = tile ? 'min-h-[52px] h-full rounded-cell px-2 py-1.5' : mark === 'check' ? 'min-h-11' : mark === 'pick' ? 'min-h-[56px] px-[16px] py-[8px]' : 'min-h-[52px] px-[16px] py-[6px]';
  return (
    <fieldset className="min-w-0" aria-labelledby={labelledBy}>
      {labelledBy ? null : <legend className="sr-only">{label}</legend>}
      <ul className={tile ? 'grid grid-cols-2 gap-2' : undefined}>
        {choices.map((choice, index) => {
          const on = chosen(choice.value);
          // The name alone names the button; the muted line describes it.
          const nameId = `${name}-${index}-name`;
          const secondId = `${name}-${index}-second`;
          return (
            <li key={choice.value} className={tile ? `min-w-0 rounded-cell border ${on ? 'border-blue bg-blue-tint' : 'border-line'}` : mark === 'check' ? undefined : 'border-b border-line last:border-b-0'}>
              <label className={`flex w-full cursor-pointer items-center gap-[12px] text-left ${size} ${mark === 'pick' && on ? 'bg-blue-tint' : ''} ${FOCUS_ROW}`}>
                <input
                  type={props.multiple ? 'checkbox' : 'radio'}
                  name={name}
                  value={choice.value}
                  checked={on}
                  onChange={() => choose(choice.value)}
                  aria-labelledby={nameId}
                  aria-describedby={choice.second ? secondId : undefined}
                  className="sr-only"
                />
                {mark === 'pick' && choice.icon ? <IconTile icon={choice.icon} group={choice.group} row /> : null}
                {choice.company ? <LogoTile company={choice.company} size="tile" /> : null}
                <span className="min-w-0 flex-1">
                  <span id={nameId} className={`block text-body text-ink ${mark === 'check' ? '' : 'font-semibold'}`}>
                    {choice.label}{tile && on && <Check aria-hidden size={15} strokeWidth={3} className="ml-1 inline text-blue-info" />}
                  </span>
                  {choice.second ? (
                    <span id={secondId} className="block text-xs text-ink-3">
                      {choice.second}
                    </span>
                  ) : null}
                </span>
                {mark === 'tag' && on ? (
                  <span aria-hidden className="shrink-0">
                    <Tag kind="good">{tagWord}</Tag>
                  </span>
                ) : null}
                {mark === 'check' && on ? <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0 text-blue-info" /> : null}
                {mark === 'pick' ? (
                  <span
                    aria-hidden
                    className={`grid h-[24px] w-[24px] shrink-0 place-items-center border-[1.5px] ${props.multiple ? 'rounded-[7px]' : 'rounded-full'} ${on ? 'border-blue bg-blue text-white' : 'border-line-strong bg-panel'}`}
                  >
                    {on ? <Check size={14} strokeWidth={3} /> : null}
                  </span>
                ) : null}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/**
 * Chips that each open a page, as ticker-more.html draws "Names Lyra scores now": the unpressed chip
 * (a pill on the panel with the strong line, 14px ink-2, 44px), each one a link. None is pressed: they
 * are places, not a choice. The list is named by `label`.
 */
export function LinkChips({ items, label }: { items: { label: string; href: string }[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-[8px]">
      {items.map((item) => (
        <li key={`${item.href} ${item.label}`}>
          {/* Not prefetched: chips of names (More about's "Names Lyra scores now") would send each ticker before a tap. */}
          <Link href={item.href} prefetch={false} className={`inline-flex min-h-11 items-center rounded-full px-[16px] text-sub transition hover:bg-well ${kitChipClass}`}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * A card of links drawn as chips, as learn-home.html's "Topics in this track": the title is the
 * card's label, and the chips (`LinkChips`, so they look and prefetch the same) sit 8px under it,
 * 16px in from the sides and 12px off the foot. Nothing is drawn for no links.
 */
export function ChipLinks({ title, items }: { title: string; items: { label: string; href: string }[] }) {
  if (!items.length) return null;
  return (
    <section aria-label={title} className="terminal-panel rounded-panel">
      <h2 className={`px-[16px] pb-[4px] pt-[12px] ${kitLabelClass}`}>{title}</h2>
      <div className="mx-[16px] mb-[12px] mt-[8px]">
        <LinkChips label={title} items={items} />
      </div>
    </section>
  );
}

/**
 * Pills that show settings, all on and not a choice, as the Notifications render draws the move sizes
 * ("5%", "10%", "20%"): the look of a chosen chip, but plain text, so nothing offers a tap.
 */
export function StaticChips({ items, label }: { items: string[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-[8px]">
      {items.map((item) => (
        <li key={item} className={`inline-flex min-h-11 items-center rounded-full px-[16px] text-sub ${kitChipOnClass}`}>
          {item}
        </li>
      ))}
    </ul>
  );
}

/** One answer to a lesson question, with the one line that says why it helps or not. */
export type LessonAnswer<T extends string> = { value: T; label: string; why: string };

/**
 * The answers to a lesson question, as learn-lesson-v3.html draws them, on the browser's own radio
 * buttons: each answer is its own 60px box, 16px semibold. A tap turns that box blue, shows its one-line
 * why (12px, in ink-2: ink-3 on the blue tint is too faint to read) and tags the right one "Yes". No score:
 * the reader may tap another. The boxes are their own cards: put them on the page under the question, not in one.
 */
export function LessonAnswers<T extends string>({
  label,
  answers,
  right,
  picked,
  onPick,
}: {
  /** The question, for a screen reader: the card shows it as its big line. */
  label: string;
  answers: LessonAnswer<T>[];
  right: T;
  picked: T | null;
  onPick: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <ul className="grid gap-[8px]">
        {answers.map((answer, index) => {
          const on = picked === answer.value;
          const nameId = `${name}-${index}-name`;
          const whyId = `${name}-${index}-why`;
          return (
            <li key={answer.value}>
              <label className={`flex min-h-[60px] w-full cursor-pointer items-center gap-[12px] rounded-card border px-[16px] py-[8px] text-left ${on ? 'border-blue bg-blue-tint' : 'border-line-strong bg-panel'} ${FOCUS_ROW}`}>
                <input
                  type="radio"
                  name={name}
                  value={answer.value}
                  checked={on}
                  onChange={() => onPick(answer.value)}
                  aria-labelledby={nameId}
                  aria-describedby={on ? whyId : undefined}
                  className="sr-only"
                />
                <span className="min-w-0 flex-1">
                  <span id={nameId} className="block text-body font-semibold text-ink">
                    {answer.label}
                  </span>
                  {on ? (
                    <span id={whyId} className="block text-small text-ink-2">
                      {answer.why}
                    </span>
                  ) : null}
                </span>
                {picked !== null && answer.value === right ? <Tag kind="good">Yes</Tag> : null}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/**
 * How far something has run, as learn-model-lab-v3.html draws it: a 4px strip a step, blue when it is done, with
 * "2 of 6 steps" beside it. `stopped` is a run that failed on the next step: that step is red and the words say
 * "Stopped at 3 of 6" (learn-model-lab-failed-run-v3.html), so it never rests on the colour. For a run, not for the
 * reader's own place in setup, which is `StepHeader`.
 */
export function StepStrip({ done, of, stopped = false, label }: {
  /** Steps finished. */
  done: number;
  of: number;
  stopped?: boolean;
  /** Names the strip for a screen reader ("Steps done"). */
  label: string;
}) {
  const total = Math.max(1, Math.round(of));
  const finished = Math.min(Math.max(Math.round(done), 0), total);
  const failed = stopped && finished < total ? finished : null;
  const words = failed === null ? `${finished} of ${total} steps` : `Stopped at ${failed + 1} of ${total}`;
  return (
    <div className="flex items-center gap-[8px]">
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished} aria-valuetext={words} className="flex min-w-0 flex-1 gap-[8px]">
        {Array.from({ length: total }, (_, step) => {
          const state = step < finished ? 'done' : step === failed ? 'stopped' : 'waiting';
          return <span key={step} data-step={state} className={`h-[4px] flex-1 rounded-full ${{ done: 'bg-blue', stopped: 'bg-negative', waiting: 'bg-track' }[state]}`} />;
        })}
      </span>
      <span aria-hidden className="shrink-0 whitespace-nowrap text-xs text-ink-3">{words}</span>
    </div>
  );
}

/**
 * Where the reader is in setup, as onboarding.html draws it: a back arrow, a 6px bar with "1 of 8"
 * under it, and a quiet Skip. Leave out back where there is nowhere to go back to, and Skip on a step
 * that cannot be skipped. The page gives it its 10px 16px space. `says` replaces "1 of 8" where a count
 * would be wrong: before the total is known, and on a closing screen that is not a step.
 */
export function StepHeader({
  step,
  of,
  says,
  label = 'Setup',
  onBack,
  backHref,
  onSkip,
  skipHref,
  skipLabel = 'Skip',
}: {
  step: number;
  of: number;
  says?: string;
  /** Names the bar for a screen reader. */
  label?: string;
  onBack?: () => void;
  backHref?: string;
  onSkip?: () => void;
  skipHref?: string;
  skipLabel?: string;
}) {
  const total = Math.max(1, Math.round(of));
  const at = Math.min(Math.max(Math.round(step), 1), total);
  const words = says ?? `${at} of ${total}`;
  const arrow = <ChevronLeft aria-hidden size={ICON.body} strokeWidth={ICON.stroke} />;
  return (
    <div className="flex items-center gap-[12px]">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Back" className={BACK}>
          {arrow}
        </button>
      ) : backHref ? (
        <Link href={backHref} prefetch={loadsAhead(backHref)} aria-label="Back" className={BACK}>
          {arrow}
        </Link>
      ) : null}
      <div className="min-w-0 flex-1">
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={at}
          aria-valuetext={words}
          className="h-[6px] overflow-hidden rounded-full bg-track"
        >
          <span className="block h-full rounded-full bg-blue" style={{ width: `${(at / total) * 100}%` }} />
        </div>
        <p aria-hidden className="mt-[4px] text-xs text-ink-3">
          {words}
        </p>
      </div>
      {onSkip ? (
        <Action quiet onClick={onSkip}>
          {skipLabel}
        </Action>
      ) : skipHref ? (
        <Action quiet href={skipHref}>
          {skipLabel}
        </Action>
      ) : null}
    </div>
  );
}

/**
 * A box to tick beside a name, as portfolio-import.html draws each name a file found: a 24px box on a 4px
 * corner, blue with a white tick when on (green means up), the name at 16px medium and at most two muted
 * lines under it. The whole row is the target, 52px or taller. It is a real checkbox, so Space ticks it and a
 * screen reader hears the name and its lines. For a setting that is on or off, use `SwitchRow`.
 */
export function TickRow({
  name,
  second,
  third,
  checked,
  onChange,
  disabled = false,
}: {
  name: string;
  second?: string;
  third?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <li className="border-b border-line last:border-b-0">
      <label className={`flex min-h-[52px] items-start gap-[12px] py-[12px] ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span
          aria-hidden
          className={`mt-[2px] grid h-[24px] w-[24px] shrink-0 place-items-center rounded-[4px] border-2 text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-focus ${checked ? 'border-blue bg-blue' : 'border-line-strong'}`}
        >
          {checked ? <Check size={ICON.small} strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-medium text-ink [overflow-wrap:anywhere]">{name}</span>
          {second ? <span className="block text-small text-ink-3">{second}</span> : null}
          {third ? <span className="block text-small text-ink-3">{third}</span> : null}
        </span>
      </label>
    </li>
  );
}

/**
 * Where a reader hands Lyra a file, as portfolio-import.html draws it: a dashed box on the card radius, 76px
 * or taller, an upload tile, a bold blue line that says what to do and a small line that says what it takes.
 * The whole box opens the file picker, and a file dropped on it is read the same way; while a file is held
 * over it the dashes turn blue. `onFiles` gets what was chosen, and the same file can be chosen twice in a
 * row. The box checks nothing itself: the caller says what was wrong with a file, in a `Notice` under it.
 * `accept` only narrows what the picker offers. A dropped file is NOT held to it, so the caller must check the
 * kind of every file it is handed before reading it. The hint is read aloud after the box's name.
 */
export function FileDrop({
  title,
  hint,
  accept,
  multiple = false,
  disabled = false,
  onFiles,
}: {
  title: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const hintId = useId();
  const give = (list: FileList | null | undefined) => {
    const files = list ? Array.from(list) : [];
    if (files.length > 0 && !disabled) onFiles(multiple ? files : files.slice(0, 1));
  };
  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        give(event.dataTransfer?.files);
      }}
      data-over={over ? 'true' : undefined}
      className={`relative flex min-h-[76px] items-center gap-[12px] rounded-card border border-dashed bg-panel px-[16px] py-[12px] ${FOCUS_ROW} ${over ? 'border-blue' : 'border-line-strong'} ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
    >
      <IconTile icon={Upload} row />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-blue-info">{title}</span>
        {hint ? <span id={hintId} className="block text-small text-ink-3">{hint}</span> : null}
      </span>
      <input
        type="file"
        aria-label={title}
        aria-describedby={hint ? hintId : undefined}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className={`absolute inset-0 h-full w-full opacity-0 ${disabled ? '' : 'cursor-pointer'}`}
        onChange={(event) => {
          give(event.target.files);
          event.target.value = '';
        }}
      />
    </label>
  );
}

/**
 * The line that says something was done, as the price-alert card and Your trades draw it: a tick and the
 * words in bold ink on the green tint, on the card radius, 52px or taller, with Undo at its end while it can
 * still be undone. `quiet` is the same line once it has been undone ("Removed"): grey, no tick colour. It is
 * read aloud when it appears. One line, not a card: what to do next goes under it.
 */
export function DoneLine({ children, undo, quiet = false }: { children: ReactNode; undo?: { label?: string; ariaLabel?: string; onClick: () => void; disabled?: boolean }; quiet?: boolean }) {
  return (
    <div role="status" data-quiet={quiet ? 'true' : undefined} className={`flex min-h-[52px] items-center gap-[8px] rounded-card px-[16px] ${quiet ? 'bg-well text-ink-3' : 'bg-positive-tint text-positive'}`}>
      <Check aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="shrink-0" />
      <b className={`min-w-0 flex-1 py-[8px] font-semibold ${quiet ? 'text-ink-2' : 'text-ink'}`}>{children}</b>
      {undo ? <TextAction label={undo.label ?? 'Undo'} ariaLabel={undo.ariaLabel} onClick={undo.onClick} disabled={undo.disabled} /> : null}
    </div>
  );
}
