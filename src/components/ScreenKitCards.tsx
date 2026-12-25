/**
 * Kit cards for Home (mockup revision 3): the mover pair ("What moved", up beside down) and the
 * offer card (the Telegram card). Kept apart from ScreenKit.tsx so these can land on their own.
 */
import { useId, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Sparkles, X, type LucideIcon } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { loadsAhead } from '@/components/kitLink';
import { LogoTile } from '@/components/LogoTile';
import { SKELETON } from '@/components/phone/Figure';
import { Action, ICON, IconTile, kitLabelClass, NOTICE_LINK, ScoreChip, Tag, TextAction, type TileGroup } from '@/components/ScreenKit';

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
                <LogoTile symbol={mover.symbol} name={mover.company} size="tile" />
                {/* Neither is ever cut: where both do not fit on one line, the move goes under the symbol. */}
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2">
                  <span className="whitespace-nowrap text-base font-semibold text-ink">{mover.symbol}</span>
                  {/* 14px, not the render's 16: at 375px wide a four-letter symbol then keeps "+12.3%" beside it. */}
                  <span className={`whitespace-nowrap font-mono text-sub font-semibold tabular-nums ${MOVE_TONE[mover.tone]}`}>{mover.move}</span>
                </span>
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

/** One tile in `StatTiles`: what it is, its figure as the caller formats it, and at most one small line under it. */
export type StatTile = {
  label: string;
  figure: string;
  second?: string;
  /** Only for a figure that is a gain or a loss. */
  tone?: 'up' | 'down';
};

/**
 * Two or three figures side by side, each in its own small card, as the renders' `.stats` draw them: Paper Bot's
 * Cash free, In positions and Open, and a simulation's target beside its stop. Equal widths while the figures fit.
 * A figure never splits or shrinks: a long one takes the room it needs, and past that the last tile moves to a row of
 * its own. For the one number a screen is about, use `HeadlineFigure`.
 */
export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  return (
    <dl className="flex flex-wrap gap-[8px]">
      {tiles.map(({ label, figure, second, tone }) => (
        <div key={label} className="terminal-panel flex-1 rounded-card p-[12px]">
          <dt className="text-small text-ink-3">{label}</dt>
          <dd className={`mt-[2px] whitespace-nowrap font-mono text-title font-bold tracking-[-0.01em] tabular-nums ${tone ? MOVE_TONE[tone] : 'text-ink'}`}>{figure}</dd>
          {second ? <dd className="text-small text-ink-3">{second}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

type OfferAction = { label: string } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

/**
 * A card that offers one thing, as home.html and updates.html draw "Get Lyra on Telegram": the brand's
 * icon, a 16px title at weight 650 and a 14px line beside it, a close X, one wide button and a small
 * line under it, 16px inside and 12px between. Sizes are pixels: on the app's 15px root the rem sizes
 * miss the renders. The button is the gradient primary, so a screen shows one offer card at a time and
 * nothing else gradient beside it; pass `quiet` where the screen already has its primary.
 *
 * - `large` is telegram-connect.html's head: a 20px bold title, the icon centred on the words.
 * - `preview` goes between the words and the button. For the drawn sample (telegram-connect.html
 *   `.peek`), pass a `MessagePreview` holding a real kind of message.
 * - Leave out `action` for a card that only says something ("Telegram is unavailable here").
 */
export function OfferCard({
  icon,
  title,
  line,
  action,
  under,
  onDismiss,
  quiet = false,
  large = false,
  preview,
}: {
  /** The brand's own mark, 36px, such as <TelegramLogo size={36} />, or an `IconTile row`. Leave it out where the preview is the picture. */
  icon?: ReactNode;
  title: string;
  line: string;
  action?: OfferAction;
  under?: ReactNode;
  /** Leave out for an offer that cannot be put away. */
  onDismiss?: () => void;
  quiet?: boolean;
  large?: boolean;
  preview?: ReactNode;
}) {
  return (
    <section aria-label={title} className="terminal-panel grid gap-[12px] rounded-card p-[16px]">
      <div className={`flex gap-[12px] ${large ? 'items-center' : 'items-start'}`}>
        {icon ? <span aria-hidden className="inline-flex shrink-0">{icon}</span> : null}
        <div className="min-w-0 flex-1">
          <p className={large ? 'text-title font-bold leading-[1.15] text-ink' : 'text-body font-[650] leading-[1.4] text-ink'}>{title}</p>
          <p className={`text-sub text-ink-2 ${large ? 'mt-[2px]' : 'leading-[1.4]'}`}>{line}</p>
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={`Close: ${title}`}
            className={`-mr-[12px] -mt-[10px] grid h-11 w-11 shrink-0 place-items-center self-start rounded-control transition hover:text-ink ${large ? 'text-ink-3' : 'text-ink-2'}`}
          >
            <X aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          </button>
        ) : null}
      </div>
      {preview ? <div>{preview}</div> : null}
      {action ? (
        action.href ? (
          <Action href={action.href} wide quiet={quiet}>
            {action.label}
          </Action>
        ) : (
          <Action onClick={action.onClick} wide quiet={quiet}>
            {action.label}
          </Action>
        )
      ) : null}
      {under ? <p className="text-center text-xs text-ink-3">{under}</p> : null}
    </section>
  );
}

/**
 * A sample message for an offer's preview, as telegram-connect.html draws it (`.peek` holding a
 * `.msg`): the well, 12px inside, and on it a white bubble with its tail corner at the bottom left,
 * 14px words that keep the line breaks given (pass a new line as {'\n'}; bold what the render bolds
 * with <b>). A screen reader hears it as an example, never as a real message.
 */
export function MessagePreview({ children, label = 'Example message' }: { children: ReactNode; label?: string }) {
  return (
    <div role="group" aria-label={label} className="rounded-control bg-well p-[12px]">
      <div className="w-fit max-w-full whitespace-pre-line rounded-[14px] rounded-bl-[4px] bg-panel px-[11px] py-[8px] text-sub leading-[1.35] text-ink shadow-[0_8px_22px_-18px_rgba(15,29,36,0.35)]">
        {children}
      </div>
    </div>
  );
}

/** One step in `FlowSteps`. */
export type FlowStep = {
  title: string;
  icon: LucideIcon;
  /** The icon's colour. `GitHubMark` ignores it. */
  group?: TileGroup;
  /** Words the reader wrote, in their own bubble. */
  says?: string;
  /** What the step looks like, such as a `compact` `IssueCard` or a `Tag`. */
  picture?: ReactNode;
};

/**
 * How something works, as pictures and not a paragraph (feedback.html): each step is a round icon, a few
 * words and what it looks like, joined by a line. Down the card, or across it once the card itself is
 * 35rem wide (525px, the page font being 15px): a narrow sheet on a laptop keeps them down. `short` is the row of three or four for a
 * small card: icons and words only.
 * The order is the numbering and no step refers to another, so one that is not true yet is left out of `steps`.
 */
export function FlowSteps({ label, steps, short = false }: { /** What the steps explain, for a screen reader. */ label: string; steps: FlowStep[]; short?: boolean }) {
  if (short) {
    return (
      <ol aria-label={label} className="grid auto-cols-fr grid-flow-col gap-[4px] text-center text-small leading-[1.35] text-ink-2">
        {steps.map(({ title, icon, group }, i) => (
          <li key={title} className="relative grid content-start justify-items-center gap-[4px]">
            {i > 0 ? <span aria-hidden className="absolute left-[calc(-50%+24px)] right-[calc(50%+24px)] top-[21px] h-[2px] bg-line-strong" /> : null}
            <IconTile icon={icon} group={group} round />
            {title}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <div className="w-full min-w-0 [container-type:inline-size]">
      <ol aria-label={label} className="grid gap-[16px] [@container_(min-width:35rem)]:auto-cols-fr [@container_(min-width:35rem)]:grid-flow-col">
        {steps.map(({ title, icon, group, says, picture }, i) => (
          <li key={title} className="relative grid grid-cols-[44px_minmax(0,1fr)] content-start gap-[12px] [@container_(min-width:35rem)]:grid-cols-1 [@container_(min-width:35rem)]:gap-[8px]">
            {i < steps.length - 1 ? <span aria-hidden className="absolute -bottom-[12px] left-[21px] top-[48px] w-[2px] bg-line-strong [@container_(min-width:35rem)]:-right-[8px] [@container_(min-width:35rem)]:bottom-auto [@container_(min-width:35rem)]:left-[52px] [@container_(min-width:35rem)]:top-[21px] [@container_(min-width:35rem)]:h-[2px] [@container_(min-width:35rem)]:w-auto" /> : null}
            <IconTile icon={icon} group={group} round glyph={icon === GitHubMark ? ICON.large : undefined} />
            <div className="grid min-w-0 content-start justify-items-start gap-[8px]">
              <p className="pt-[2px] text-body font-semibold leading-[1.3] text-ink">{title}</p>
              {says ? <p className="max-w-full rounded-[14px] rounded-bl-[4px] bg-blue-tint px-[12px] py-[8px] text-sub leading-[1.4] text-blue-info [overflow-wrap:anywhere]">{says}</p> : null}
              {picture}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * What a reader is about to post on GitHub, or has posted (feedback.html): the title beside GitHub's mark,
 * their words, where they came from and the labels. Pass the same text the server will post. The words
 * show as typed, line breaks kept, and nothing here says how GitHub will style them. Long words stop at
 * 240px and scroll inside, so the title and the labels stay in view. With no title it shows `empty`.
 * `compact` is a step's picture in `FlowSteps`: the title at 14px.
 */
export function IssueCard({
  title,
  words,
  footer,
  labels = [],
  empty = 'Your words show here first.',
  label = 'What goes on GitHub',
  compact = false,
}: {
  title?: string;
  words?: string;
  /** The post's last line. */
  footer?: string;
  labels?: readonly string[];
  empty?: string;
  /** The card's name for a screen reader. */
  label?: string;
  compact?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="grid w-full min-w-0 content-start gap-[6px] rounded-control border border-line-strong bg-panel p-[12px] text-sub leading-[1.4] text-ink">
      <p className={`flex items-start gap-[8px] [overflow-wrap:anywhere] ${title ? `font-semibold ${compact ? '' : 'text-body leading-[1.3]'}` : 'text-ink-3'}`}>
        <GitHubMark size={compact ? 18 : 20} className="shrink-0" />
        <span className="min-w-0">{title || empty}</span>
      </p>
      {title && words ? (
        // Tab reaches it, so a long post can be read to its end from the keyboard.
        <div role="group" aria-label="The words" tabIndex={0} className="max-h-[240px] overflow-y-auto whitespace-pre-wrap rounded-[4px] [overflow-wrap:anywhere]">
          {words}
        </div>
      ) : null}
      {title && footer ? <p className="text-small text-ink-3">{footer}</p> : null}
      {title && labels.length ? <p className="flex flex-wrap gap-[4px]">{labels.map((name) => <Tag key={name}>{name}</Tag>)}</p> : null}
    </div>
  );
}

type StatusLink = { label: string; row?: boolean } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

const STATUS_LINK = 'inline-flex min-h-11 items-center text-body font-semibold text-blue-info hover:underline';
const STATUS_ROW = 'flex min-h-[52px] items-center gap-[12px] border-t border-line px-[16px] first:border-t-0';
// Always the card's last row, so its hover is rounded to the card's foot: the 14px corner less the
// 1px border. Rounded, not clipped, so the focus ring still shows.
const STATUS_ROW_LINK = 'flex min-h-[52px] w-full items-center gap-[12px] rounded-b-[13px] px-[16px] text-left transition hover:bg-panel';

/**
 * What is on: the brand's icon with a title and one line, then rows with their value ("On"), lines
 * between rows only, then "Manage". Two drawings, as the offer card has:
 * - By default, home.html's "Telegram, connected": the icon at the top, a 16px title at 650 and a 14px
 *   line, a line under the head, and Manage as the last row (16px at 600 and an arrow).
 * - `large` is telegram-connect.html's "Telegram is on" / "This phone is on": the icon centred, a 20px
 *   bold title, the line 2px lower, no line under the head, and Manage as a blue link at the foot.
 * `link.row` puts Manage in a row or at the foot whichever head is drawn.
 */
export function StatusCard({
  icon,
  title,
  line,
  rows = [],
  link,
  large = false,
}: {
  /** The brand's own mark, 36px, or an `IconTile row`. */
  icon: ReactNode;
  title: string;
  line: string;
  rows?: { name: string; second?: string; value: string }[];
  link?: StatusLink;
  large?: boolean;
}) {
  const linkRow = link ? (link.row ?? !large) : false;
  const listed = rows.length > 0 || linkRow;
  return (
    <section aria-label={title} className="terminal-panel rounded-card">
      <div className={`flex gap-[12px] p-[16px] ${large ? 'items-center' : 'items-start'}`}>
        <span aria-hidden className="inline-flex shrink-0">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className={large ? 'text-title font-bold leading-[1.15] text-ink' : 'text-body font-[650] leading-[1.4] text-ink'}>{title}</p>
          <p className={`text-sub text-ink-2 ${large ? 'mt-[2px]' : 'leading-[1.4]'}`}>{line}</p>
        </div>
      </div>
      {listed ? (
        <ul className={large ? undefined : 'border-t border-line'}>
          {rows.map((row) => (
            <li key={row.name} className={STATUS_ROW}>
              {/* A name is never cut: on a narrow phone it takes a second line, and the row grows with it. */}
              <span className="min-w-0 flex-1 py-[6px]">
                <span className="block break-words text-body font-semibold text-ink">{row.name}</span>
                {row.second ? <span className="block truncate text-xs text-ink-3">{row.second}</span> : null}
              </span>
              <span className="shrink-0 text-right text-body font-semibold text-ink">{row.value}</span>
            </li>
          ))}
          {link && linkRow ? (
            <li className="border-t border-line first:border-t-0">
              {link.href ? (
                <Link href={link.href} prefetch={loadsAhead(link.href)} className={STATUS_ROW_LINK}>
                  <StatusRowLabel label={link.label} />
                </Link>
              ) : (
                <button type="button" onClick={link.onClick} className={STATUS_ROW_LINK}>
                  <StatusRowLabel label={link.label} />
                </button>
              )}
            </li>
          ) : null}
        </ul>
      ) : null}
      {link && !linkRow ? (
        <div className="p-[16px]">
          {link.href ? (
            <Link href={link.href} prefetch={loadsAhead(link.href)} className={STATUS_LINK}>
              {link.label}
            </Link>
          ) : (
            <button type="button" onClick={link.onClick} className={STATUS_LINK}>
              {link.label}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function StatusRowLabel({ label }: { label: string }) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink">{label}</span>
      <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
    </>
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

/**
 * An answer from Lyra in Ask, as ask.html draws it: one card holding the words, then the names they are
 * about as `TickerRow`s (drawn by code from the scan, never typed by the model), then the answer chart.
 * `note` is code's line on the names that got no row ("Then NVDA 41 and MU 35."), quiet, straight under them.
 * `sample` puts the Sample data tag first, for an answer read from the built-in sample scan. A plain
 * answer is the words alone. Row lines run to the card's edges, as drawn.
 */
export function AnswerCard({ sample = false, children, rows, note, chart }: { sample?: boolean; children: ReactNode; rows?: ReactNode; note?: ReactNode; chart?: ReactNode }) {
  return (
    <div className="terminal-panel rounded-card">
      <div className={`grid gap-[12px] p-[16px] text-body ${rows || note || chart ? 'pb-[8px]' : ''}`}>
        {sample ? (
          <span>
            <Tag kind="caution">Sample data</Tag>
          </span>
        ) : null}
        {children}
      </div>
      {rows ? <ul className="[&>li]:px-[16px]">{rows}</ul> : null}
      {note ? <div className={`px-[16px] text-sub text-ink-3 ${rows ? 'pt-[8px]' : ''} ${chart ? 'pb-[4px]' : 'pb-[16px]'}`}>{note}</div> : null}
      {chart ? <div className="p-[16px] pt-[8px]">{chart}</div> : null}
    </div>
  );
}

/** Where a line sits in each drawn chart's box: Ask's runs from 22 to 78 of 96, the ticker page's from 38 to 104 of 120. */
const CHART = { 96: { width: 300, top: 22, bottom: 78 }, 120: { width: 320, top: 38, bottom: 104 } } as const;

/**
 * A line with no axes, as the renders draw a small chart: Ask's answer chart (96px high, blue, a 2.5px
 * line) and the ticker page's price card (`height={120}`, `tone="range"`: green when the range ends
 * up, red when it ends down, a 2px line, with a dashed line-strong line at the reader's `level`).
 * `label` is what a screen reader hears, in words the caller builds from the same numbers ("NVDA
 * score over 30 days, from 62 to 88"). Fewer than two figures draw nothing.
 */
export function LineChart({
  values,
  label,
  height = 96,
  tone = 'blue',
  level,
}: {
  values: number[];
  label: string;
  height?: keyof typeof CHART;
  tone?: 'blue' | 'range';
  level?: number | null;
}) {
  const points = values.filter((value) => Number.isFinite(value));
  if (points.length < 2) return null;
  const box = CHART[height];
  const line = level != null && Number.isFinite(level) ? level : null;
  const all = line == null ? points : [...points, line];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const y = (value: number) => (high === low ? (box.top + box.bottom) / 2 : box.bottom - ((value - low) / (high - low)) * (box.bottom - box.top));
  const x = (index: number) => (index / (points.length - 1)) * box.width;
  const ended = points[points.length - 1]! >= points[0]! ? 'stroke-positive' : 'stroke-negative';
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${box.width} ${height}`}
      preserveAspectRatio="none"
      className={`block w-full ${height === 120 ? 'h-[120px]' : 'h-[96px]'}`}
    >
      <polyline
        points={points.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ')}
        fill="none"
        className={tone === 'blue' ? 'stroke-blue' : ended}
        strokeWidth={tone === 'blue' ? 2.5 : 2}
        strokeLinecap={tone === 'blue' ? 'round' : undefined}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {line != null ? (
        <line x1="0" x2={box.width} y1={y(line).toFixed(1)} y2={y(line).toFixed(1)} className="stroke-line-strong" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  );
}

const STEP = { ask: 'bg-blue-tint text-blue-info', do: 'bg-accent-tint text-accent', go: 'bg-positive-tint text-positive' } as const;

/**
 * One next step under an answer. `ask` asks Lyra the question (a spark unless `icon` says otherwise),
 * `do` opens the confirm card (the icon of where it goes), `go` is a link to a Lyra page (that page's icon).
 */
export type NextStep = { kind: keyof typeof STEP; label: string; icon?: LucideIcon; href?: string; onClick?: () => void };

/**
 * The next steps under an answer, as ai-next-step-chips.html draws them: Ask in blue, Do in amber, Go in
 * green. One row of at most three, in the order Ask, Ask or Do, Go: the caller picks them, from code.
 */
export function NextSteps({ steps, label = 'Next steps' }: { steps: NextStep[]; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-[8px]">
      {steps.map((step) => {
        const Icon = step.icon ?? Sparkles;
        const look = `inline-flex min-h-11 max-w-full items-center gap-[6px] rounded-full px-[14px] py-[6px] text-left text-sub font-medium ${STEP[step.kind]}`;
        const inside = (
          <>
            <Icon aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{step.label}</span>
          </>
        );
        return (
          <li key={`${step.kind}-${step.label}`} className="min-w-0 max-w-full">
            {step.kind === 'go' && step.href ? (
              <Link href={step.href} prefetch={loadsAhead(step.href)} className={look}>
                {inside}
              </Link>
            ) : (
              <button type="button" onClick={step.onClick} className={look}>
                {inside}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const NEXT_STEP_DOT = { setup: 'bg-blue', look: 'bg-accent', failed: 'bg-negative', down: 'bg-negative' } as const;

/**
 * One row of "Next for you", as ask-next-steps-v3.html draws it: a dot, one line of fact, one small line with
 * its date, then one quiet button and "Not now". It says what is so and where to go, never what to do with a
 * holding: the fact is Lyra's ("CBA.AX is 38% of your portfolio"), the button names a place or a set-up task
 * ("Open the trade check"). Not `NextSteps`, which is the row of chips under an answer in Ask.
 *
 * `kind` colours the dot and nothing else: `setup` (blue) to finish setting up, `look` (amber) for a fact about
 * a name, `failed` (red) for something that did not work, `down` (red) for a holding that fell. The words must
 * say it too. Words wrap and are never cut, and at 320 "Not now" drops under a long button. Goes in a `<ul>`, at
 * most three rows, and the card's one gradient, if it has one, is somewhere else. After "Not now" the caller
 * takes the row away and moves focus.
 *
 * Without `onNotNow` it is the row portfolio-v3.html draws in "Needs a look": the facts stay until they stop
 * being true, so there is nothing to put away, and the one quiet button sits at the right of the words. Where
 * the two do not fit side by side (a long button, or 320 wide) the button drops under the words, at the right.
 */
export function NextStepRow({
  kind = 'look',
  fact,
  second,
  action,
  onNotNow,
}: {
  kind?: keyof typeof NEXT_STEP_DOT;
  /** One line, no full stop: "KSL reports in 6 days". */
  fact: string;
  /** The date or the detail under it: "Results on Wed 30 Dec · on your watchlist". */
  second: string;
  /** `about` is said aloud after the label, for rows that all show one word: "Open", spoken "Open NVDA". */
  action: { label: string; about?: string } & ({ href: string; prefetch?: boolean; onClick?: never } | { onClick: () => void; href?: never; prefetch?: never });
  /** Left out, the row has no "Not now" and its button sits at the right of the words. */
  onNotNow?: () => void;
}) {
  const dot = <span aria-hidden data-step-dot={kind} className={`h-[10px] w-[10px] self-center rounded-full ${NEXT_STEP_DOT[kind]}`} />;
  const words = (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      <b className="block text-body font-semibold leading-[1.3] text-ink">{fact}</b>
      <span className="mt-[2px] block text-small text-ink-3">{second}</span>
    </span>
  );
  // The space sits outside the hidden words: one inside them is dropped from the spoken name.
  const label = action.about ? <span>{action.label} <span className="sr-only">{action.about}</span></span> : action.label;
  const button =
    action.href !== undefined ? (
      <Action quiet href={action.href} prefetch={action.prefetch} className="max-w-full">
        {label}
      </Action>
    ) : (
      <Action quiet onClick={action.onClick} className="max-w-full">
        {label}
      </Action>
    );
  if (!onNotNow) {
    return (
      <li data-step-button="beside" className="flex flex-wrap items-center justify-end gap-x-[12px] gap-y-[8px] border-b border-line py-[12px] last:border-b-0">
        {/* The words keep 11rem before the button drops under them, so neither is squeezed. */}
        <span className="grid min-w-[min(100%,11rem)] flex-1 grid-cols-[10px_minmax(0,1fr)] gap-x-[12px]">
          {dot}
          {words}
        </span>
        {button}
      </li>
    );
  }
  return (
    <li className="grid grid-cols-[10px_minmax(0,1fr)] gap-x-[12px] border-b border-line py-[12px] last:border-b-0">
      {dot}
      {words}
      <span className="col-start-2 mt-[8px] flex min-w-0 flex-wrap items-center gap-x-[12px] gap-y-[4px]">
        {button}
        {/* Three rows would have three "Not now" buttons: each says aloud which one it puts away. */}
        <TextAction label="Not now" ariaLabel={`Not now: ${fact}`} onClick={onNotNow} />
      </span>
    </li>
  );
}

/**
 * A card inside Ask that offers to do one thing, as ask-next-steps-v3.html draws "Set a price alert on NWR": the
 * thing in a few words, one line saying what will happen, the main button, and "Not now" under it. Nothing is
 * done until the main button is tapped, so its words say exactly what the tap does ("Set alert", not "OK").
 *
 * - `name` goes above the title: a `TickerRow` in its own `<ul>`, for a card about a name.
 * - `children` goes between the words and the buttons: the figures a trade needs typed.
 * - `foot` is the small line under the buttons ("You confirm. You can undo it.").
 * - `ready={false}` keeps the main button dim until those figures are valid.
 * - `running` while it saves: both buttons rest, neither holds the gradient, and the words stay as they were.
 * - `quiet` where a later card in the chat holds the screen's one gradient.
 */
export function ActionCard({
  title,
  line,
  action,
  onNotNow,
  name,
  children,
  foot,
  ready = true,
  running = false,
  quiet = false,
}: {
  title: string;
  /** One line: "Lyra tells you if it closes below US$78". */
  line?: string;
  action: { label: string; onClick: () => void };
  onNotNow: () => void;
  name?: ReactNode;
  children?: ReactNode;
  foot?: ReactNode;
  ready?: boolean;
  running?: boolean;
  quiet?: boolean;
}) {
  return (
    <section aria-label={title} aria-busy={running || undefined} className="grid gap-[12px] rounded-card border border-line-strong bg-panel p-[16px]">
      {name}
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-body font-semibold leading-[1.3] text-ink">{title}</p>
        {line ? <p className="mt-[2px] text-small text-ink-3">{line}</p> : null}
      </div>
      {children}
      <div className="grid gap-[8px]">
        <Action wide quiet={quiet || running} onClick={action.onClick} disabled={running || !ready}>
          {action.label}
        </Action>
        <Action wide quiet onClick={onNotNow} disabled={running}>
          Not now
        </Action>
      </div>
      {foot ? <div className="text-xs text-ink-3">{foot}</div> : null}
    </section>
  );
}

/** One source: what was read, and what it is with its date. `href` opens the source itself, in a new tab. */
export type AnswerSource = { of: string; from: string; href?: string };

/**
 * What an answer in Ask was read from, as ask-next-steps-v3.html draws it: "Contract: an award record, 15 Dec ·
 * Insider: a filing, 14 Oct · Price: Wed 23 Dec close". Each source stays in one piece, so a line breaks between
 * two sources and never inside a date; only one longer than the line wraps within itself. With none it draws
 * nothing. Every source carries its own date, in the words the answer uses.
 */
export function AnswerSources({ sources, label = 'Where this came from' }: { sources: AnswerSource[]; label?: string }) {
  if (!sources.length) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-[4px] text-small leading-[1.5] text-ink-3">
      {sources.map((source, index) => {
        const words = `${source.of}: ${source.from}`;
        return (
          <li key={`${words}-${index}`} className="max-w-full [overflow-wrap:anywhere]">
            {source.href ? (
              <a href={source.href} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
                {words}
              </a>
            ) : (
              words
            )}
            {index < sources.length - 1 ? <span aria-hidden> ·</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A company at the head of a card, as the confirm card draws it (ai-confirm-card.html): logo, symbol,
 * company · industry, then the score chip with its word inside. Not a link: the card is about acting.
 */
export function TickerHead({ symbol, company, score }: { symbol: string; company?: string; score?: number | null }) {
  return (
    <div className="flex items-center gap-[12px]">
      <LogoTile symbol={symbol} name={company} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-semibold text-ink">{symbol}</span>
        {company ? <span className="block truncate text-xs text-ink-3">{company}</span> : null}
      </span>
      {score !== undefined ? <ScoreChip score={score} word="inside" /> : null}
    </div>
  );
}

/** Which card of a lesson the reader is on, as learn-lesson.html draws it: 8px dots, the current one a 22px blue bar. */
export function LessonDots({ count, current }: { count: number; current: number }) {
  const total = Math.max(1, Math.round(count));
  const at = Math.min(Math.max(Math.round(current), 1), total);
  return (
    <div role="img" aria-label={`Card ${at} of ${total}`} className="flex justify-center gap-[6px]">
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={`block h-[8px] rounded-full ${index + 1 === at ? 'w-[22px] bg-blue' : 'w-[8px] bg-line-strong'}`} />
      ))}
    </div>
  );
}

/** One day in WeekDots: its English name ("Monday"), whether a lesson was finished that day, and whether it is today. */
export type WeekDay = { day: string; learned: boolean; today?: boolean };

/** Words for the week, read in place of the dots: "2 days this week: Monday, Wednesday. Today is Thursday." */
export function weekDotsLabel(days: WeekDay[]): string {
  const learned = days.filter((d) => d.learned).map((d) => d.day);
  const today = days.find((d) => d.today)?.day;
  const head = learned.length === 0
    ? 'No lessons finished this week yet'
    : `${learned.length} ${learned.length === 1 ? 'day' : 'days'} this week: ${learned.join(', ')}`;
  return today ? `${head}. Today is ${today}.` : `${head}.`;
}

/**
 * "This week" on Learn's progress page, as learn-progress.html draws it: seven day letters in 36px
 * pills. A day with a finished lesson is green with a filled dot; any other day is grey with an empty
 * ring, so the state is a shape as well as a colour. Today has an outline. Encouraging, never nagging:
 * no streak, no warning, and nothing to tap. A screen reader hears the week in words.
 */
export function WeekDots({ days }: { days: WeekDay[] }) {
  return (
    <div role="img" aria-label={weekDotsLabel(days)} className="grid grid-cols-7 gap-[6px]">
      {days.map((d, index) => (
        <span
          key={`${d.day}-${index}`}
          aria-hidden="true"
          data-learned={d.learned ? 'true' : 'false'}
          data-today={d.today ? 'true' : undefined}
          className={`flex h-[36px] flex-col items-center justify-center gap-[2px] rounded-full text-xs font-semibold leading-none ${
            d.learned ? 'bg-positive-tint text-positive' : 'bg-well text-ink-3'
          } ${d.today ? 'ring-2 ring-inset ring-ink-2' : ''}`}
        >
          {d.day.charAt(0).toUpperCase()}
          <span className={`block h-[6px] w-[6px] rounded-full ${d.learned ? 'bg-current' : 'border border-current'}`} />
        </span>
      ))}
    </div>
  );
}

/** One thing that could go wrong: the fact, then where it comes from or what it is set against. */
export type Risk = { fact: string; from: string; href?: string };

/**
 * "What could go wrong", on the first view of a screen that shows a price, a holding or an idea (the design review of
 * 25 Dec 2026, number 1). Up to three facts, each stored and each with its source or the reader's own limit under it
 * ("EXA reports in 5 days", "You hold it · Results calendar"). Never a guess at how far a price could move:
 * nothing stored says so. With no facts it draws nothing, since "no risks" is never true; where the facts could not
 * be read, pass one that says that. A fact with an `href` opens what it is about.
 */
export function RiskCard({ risks }: { risks: Risk[] }) {
  if (risks.length === 0) return null;
  return (
    <section aria-label="What could go wrong" className="terminal-panel rounded-panel p-[16px]">
      <h2 className={kitLabelClass}>What could go wrong</h2>
      <ul className="mt-[8px] grid gap-[8px]">
        {risks.slice(0, 3).map(({ fact, from, href }) => {
          const words = (
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sub font-semibold text-ink">{fact}</span>
              <span className="mt-[2px] block text-xs text-ink-2">{from}</span>
            </span>
          );
          const look = 'flex min-h-[44px] items-center gap-[8px] rounded-control bg-accent-tint px-[12px] py-[8px]';
          return (
            <li key={fact}>
              {href ? (
                <Link href={href} prefetch={loadsAhead(href)} className={look}>
                  {words}
                  <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-2" />
                </Link>
              ) : (
                <div className={look}>{words}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The lesson card's head: a small label, then the one big line at 20px. */
function LessonHead({ label, line, progress }: { label: string; line: string; progress?: number }) {
  return (
    <div className="p-[16px]">
      <p className={kitLabelClass}>{label}</p>
      <h2 className="mt-[4px] text-title font-bold leading-[1.15] tracking-[-0.01em] text-ink">{line}</h2>
      {progress !== undefined && Number.isFinite(progress) ? (
        // learn-home.html's track bar, 10px under the line; the label says it in words, so it is not read.
        <div aria-hidden className="mt-[10px] h-[8px] overflow-hidden rounded-full bg-track">
          <div className="h-full rounded-full bg-blue" style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/** learn-home.html's journey line: four curves, drawn once when motion is allowed. */
const JOURNEY_PATH = 'M30 40 C90 0 110 80 160 40 S250 10 281 50 C300 90 200 120 160 110 S60 90 40 120';
/** The same line as its four curves, start, two controls and end, to place the lessons along it. */
const JOURNEY_CURVES: [number, number][][] = [
  [[30, 40], [90, 0], [110, 80], [160, 40]],
  [[160, 40], [210, 0], [250, 10], [281, 50]],
  [[281, 50], [300, 90], [200, 120], [160, 110]],
  [[160, 110], [120, 100], [60, 90], [40, 120]],
];
const SPOKEN = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const spoken = (n: number) => (n >= 0 && n < SPOKEN.length ? SPOKEN[n] : String(n));

/** Where each lesson sits on the line: evenly by curve, so five lessons land where the render puts them. */
/**
 * The node numbers' size inside the picture, which is drawn 311 wide and scales with its card: 14 as
 * drawn at 375 and wider, 15 under 375 so a number still paints at 12px or more at 320 (15 x 0.82).
 */
const JOURNEY_NUMBER = 'text-[14px] font-semibold max-[374px]:text-[15px]';

export function journeyPoints(count: number): [number, number][] {
  if (count <= 0) return [];
  if (count === 1) return [[155, 75]];
  return Array.from({ length: count }, (_, k) => {
    const along = (4 * k) / (count - 1);
    const curve = JOURNEY_CURVES[Math.min(3, Math.floor(along))];
    const t = along - Math.min(3, Math.floor(along));
    const u = 1 - t;
    const at = (axis: 0 | 1) => u * u * u * curve[0][axis] + 3 * u * u * t * curve[1][axis] + 3 * u * t * t * curve[2][axis] + t * t * t * curve[3][axis];
    return [Math.round(at(0) * 10) / 10, Math.round(at(1) * 10) / 10];
  });
}

/** The journey in words, for a screen reader: "Managing emotions: two lessons done, lesson three is next, two to come". */
export function journeyLabel(track: string, lessons: { name?: string; done: boolean }[], current: number): string {
  const done = lessons.filter((l) => l.done).length;
  if (current < 0 || current >= lessons.length) return `${track}: all ${spoken(lessons.length)} lessons done`;
  const toCome = lessons.filter((l, i) => !l.done && i !== current).length;
  // The next lesson by name too, since the picture's name is part of the picture.
  const name = lessons[current].name;
  const said = [
    done > 0 ? `${spoken(done)} ${done === 1 ? 'lesson' : 'lessons'} done` : '',
    name ? `lesson ${spoken(current + 1)}, ${name}, is next` : `lesson ${spoken(current + 1)} is next`,
    toCome > 0 ? `${spoken(toCome)} to come` : 'the last one',
  ];
  return `${track}: ${said.filter(Boolean).join(', ')}`;
}

/**
 * The Today card's picture (learn-home.html): one node per lesson of the open track along a drawn
 * line. Done is a green tick, the current lesson is blue with its number and a gentle pulse, the rest
 * are white with their number, and the next lesson is named beside its node. Under reduced motion it
 * is a still frame: the line already drawn, no pulse. `current` defaults to the first lesson not done.
 */
/** About how wide one character of the 12px semibold name draws, rounded up, to keep it clear of the nodes. */
const NAME_CHAR = 6.8;
type JourneySpot = { x: number; y: number; anchor: 'start' | 'middle' | 'end' };

/**
 * Where the next lesson's name sits in the picture: where learn-home.html draws it (under the node, or
 * beside it toward either end) when that is clear of every other node, otherwise the first clear spot
 * under, over, right of or left of it. Null when none is clear (a long name on a crowded track); then
 * the name takes its line under the picture at every width, as it does under 375.
 */
export function journeyNameSpot(points: [number, number][], index: number, words: string): JourneySpot | null {
  const [hx, hy] = points[index];
  const width = words.length * NAME_CHAR;
  const centred = (y: number): JourneySpot =>
    hx - width / 2 < 2 ? { x: 2, y, anchor: 'start' } : hx + width / 2 > 309 ? { x: 309, y, anchor: 'end' } : { x: hx, y, anchor: 'middle' };
  const drawn: JourneySpot = {
    x: hx >= 220 ? Math.min(hx + 22, 309) : hx <= 90 ? Math.max(hx - 22, 2) : hx,
    y: hy + 42 <= 146 ? hy + 42 : hy - 28,
    anchor: hx >= 220 ? 'end' : hx <= 90 ? 'start' : 'middle',
  };
  // The name's box, 10 above its baseline and 3 below, must stay in the picture and keep 2px off every
  // other node (17 across) and off its own node's pulse (22).
  const clear = ({ x, y, anchor }: JourneySpot) => {
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
    const [top, right, bottom] = [y - 10, left + width, y + 3];
    if (left < 1 || right > 310 || top < 0 || bottom > 150) return false;
    return points.every(([px, py], j) => Math.hypot(Math.max(left, Math.min(px, right)) - px, Math.max(top, Math.min(py, bottom)) - py) >= (j === index ? 24 : 19));
  };
  const spots: JourneySpot[] = [drawn, centred(hy + 42), centred(hy - 28), { x: hx + 26, y: hy + 5, anchor: 'start' }, { x: hx - 26, y: hy + 5, anchor: 'end' }];
  return spots.find(clear) ?? null;
}

export function LessonJourney({ track, lessons, current }: { track: string; lessons: { name: string; done: boolean }[]; current?: number }) {
  // A track with no lessons yet has no journey to draw.
  if (lessons.length === 0) return null;
  // A reader who has finished every lesson can be handed current = lessons.length: no lesson is next.
  const asked = current ?? lessons.findIndex((l) => !l.done);
  const next = asked >= 0 && asked < lessons.length ? asked : -1;
  const points = journeyPoints(lessons.length);
  const nextWords = next >= 0 ? `${next + 1} ${lessons[next].name}` : '';
  const nameAt = next >= 0 ? journeyNameSpot(points, next, nextWords) : null;
  const picture = (
    <svg viewBox="0 0 311 150" role="img" aria-label={journeyLabel(track, lessons, next)} className="block h-[150px] w-full">
      {lessons.length > 1 ? (
        <path
          d={JOURNEY_PATH}
          className="fill-none stroke-line-strong motion-safe:animate-journey-draw motion-safe:[stroke-dasharray:700]"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {points.map(([x, y], i) => {
        if (lessons[i].done) {
          return (
            <g key={i} data-node="done">
              <circle cx={x} cy={y} r={17} className="fill-positive-tint stroke-positive" strokeWidth={2} />
              <path d={`M${x - 6} ${y}l4 4 8-9`} className="fill-none stroke-positive" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          );
        }
        if (i === next) {
          return (
            <g key={i} data-node="current">
              <circle cx={x} cy={y} r={22} className="fill-blue-tint [transform-box:fill-box] [transform-origin:center] motion-safe:animate-journey-pulse" />
              <circle cx={x} cy={y} r={17} className="fill-blue" />
              <text x={x} y={y + 5} textAnchor="middle" className={`fill-white ${JOURNEY_NUMBER}`}>
                {i + 1}
              </text>
            </g>
          );
        }
        return (
          <g key={i} data-node="to-come">
            <circle cx={x} cy={y} r={17} className="fill-panel stroke-line-strong" strokeWidth={2} />
            <text x={x} y={y + 5} textAnchor="middle" className={`fill-ink-2 ${JOURNEY_NUMBER}`}>
              {i + 1}
            </text>
          </g>
        );
      })}
      {nameAt ? (
        <text x={nameAt.x} y={nameAt.y} textAnchor={nameAt.anchor} className="fill-ink-2 text-[12px] font-semibold max-[374px]:hidden">
          {nextWords}
        </text>
      ) : null}
    </svg>
  );
  if (next < 0) return picture;
  return (
    <div>
      {picture}
      {/* Under 375 the picture shrinks (to about 0.82 at 320), so the next lesson's name leaves it for
          a line of its own at a true 12px; so it does at every width when no spot in the picture is clear. */}
      {/* Hidden from a screen reader, which hears the name in the picture's label at every width. */}
      <p aria-hidden className={nameAt ? 'hidden text-center text-small font-semibold text-ink-2 max-[374px]:block' : 'text-center text-small font-semibold text-ink-2'}>
        {nextWords}
      </p>
    </div>
  );
}

/**
 * One card of a lesson, as learn-lesson.html draws it: a small label, one big line, an optional
 * picture, then up to three short lines at 16px. Anything else goes in as `children` in place of the
 * lines. A question's answers do not: `LessonAnswers` are boxes of their own, on the page.
 */
export function LessonCard({
  label,
  line,
  lines = [],
  picture,
  progress,
  children,
}: {
  label: string;
  line: string;
  lines?: string[];
  picture?: ReactNode;
  /**
   * The share of a track done, 0 to 1, as learn-home.html's open track: an 8px round bar 10px under
   * the line. The label gives the count in words ("Track · 2 of 5 done"), so the bar is not read.
   */
  progress?: number;
  children?: ReactNode;
}) {
  return (
    <section className="terminal-panel rounded-card">
      <LessonHead label={label} line={line} progress={progress} />
      {picture ? <div className="px-[16px] pb-[14px]">{picture}</div> : null}
      {lines.length ? (
        <div className="px-[16px] pb-[14px] text-body">
          {lines.slice(0, 3).map((text) => (
            <p key={text} className="mb-[6px]">
              {text}
            </p>
          ))}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * The end of a lesson, as learn-lesson.html draws it: a green medal that pops in once (and is still
 * under reduced motion), the title, one line, then where the reader is on the track with its bar.
 */
export function WinCard({ title = 'Lesson done', line, track }: { title?: string; line: string; track: { label: string; done: number; of: number } }) {
  const of = Math.max(1, track.of);
  const done = Math.min(Math.max(track.done, 0), of);
  return (
    <section className="terminal-panel rounded-card">
      <div className="px-[16px] pb-[20px] pt-[26px] text-center">
        <span aria-hidden className="mx-auto mb-[12px] grid h-[84px] w-[84px] animate-pop place-items-center rounded-full bg-positive-tint text-positive motion-reduce:animate-none">
          {/* The render's own tick, a touch narrower than lucide's. */}
          <svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5 9-11" />
          </svg>
        </span>
        <h2 className="text-title font-bold leading-[1.15] tracking-[-0.01em] text-ink">{title}</h2>
        <p className="mt-[6px] text-body text-ink-2">{line}</p>
      </div>
      <div className="px-[16px] pb-[16px]">
        <p className="pb-[6px] text-xs leading-[1.6] text-ink-3">{`${track.label} · ${done} of ${of}`}</p>
        <div
          role="progressbar"
          aria-label={track.label}
          aria-valuemin={0}
          aria-valuemax={of}
          aria-valuenow={done}
          aria-valuetext={`${done} of ${of}`}
          className="h-[8px] overflow-hidden rounded-full bg-track"
        >
          <span className="block h-full rounded-full bg-blue" style={{ width: `${(done / of) * 100}%` }} />
        </div>
      </div>
    </section>
  );
}

/**
 * The score at the head of an opened name, as explore-radar.html and explore-small-caps.html draw it
 * (.scorehead): the score at 34px bold, and a 14px ink-3 line beside it on the same baseline ("Strong ·
 * up 6 since yesterday", "Research score · June 2026").
 */
export function ScoreHead({ value, line }: { value: number | string; line?: string }) {
  return (
    <p className="flex items-baseline gap-x-[8px]">
      <span className="shrink-0 text-figure font-bold leading-none tracking-[-0.02em] text-ink">{value}</span>
      {/* A long line wraps beside the score, not under it, as .scorehead does. */}
      {line ? <span className="min-w-0 text-sub text-ink-3">{line}</span> : null}
    </p>
  );
}

/** One reading in `FactorMeters`. */
export type Factor = {
  name: string;
  /** What it reads, a number or words ("RSI 44", "Low", "Not measured"). */
  reading: string;
  /**
   * How full the bar is, 0 to 1. The screen sets it, so a reading that runs the other way (Crowding:
   * low is good) is simply a short bar; every bar is blue, with no score colour. Leave out, or null,
   * for a reading not measured: the bar is drawn empty and is not read out. NaN counts as not measured.
   */
  share?: number | null;
};

/**
 * Factor meters, as the Discover renders draw why a name or a theme scored (.fac): each reading's name
 * at the left (14px semibold), the reading at the right (ink-2, regular), an 8px bar under them (the
 * well, a blue fill), 12px between readings. The bar is said in words for a screen reader ("78 of 100").
 */
export function FactorMeters({ factors, label }: { factors: Factor[]; label?: string }) {
  return (
    <ul aria-label={label} className="grid gap-[12px] px-[16px] pb-[16px] pt-[12px]">
      {factors.map(({ name, reading, share }) => {
        // A share that is not a number (0 of 0, say) was not measured either.
        const shown = typeof share === 'number' && Number.isFinite(share) ? Math.round(Math.min(1, Math.max(0, share)) * 100) : null;
        return (
          <li key={name}>
            <span className="flex items-baseline justify-between gap-[12px] text-sub">
              <span className="min-w-0 font-semibold text-ink">{name}</span>
              {/* A long reading wraps at 60% of the row. A shorter one never gives way: beside a long name, the name wraps. */}
              <span className="max-w-[60%] shrink-0 break-words text-right text-ink-2">{reading}</span>
              {/*
                The bar in words, for a screen reader. It follows the reading and is not inside it: hidden words
                inside the reading's box are still laid out at their full width, so the reading measured wider than
                its box on a page that draws the meters as it loads (/themes/agi-infrastructure, "93px in 18px").
              */}
              {shown === null ? null : <span className="sr-only">, {shown} of 100</span>}
            </span>
            <span aria-hidden className="mt-[6px] block h-[8px] overflow-hidden rounded-full bg-track">
              {shown ? <span className="block h-full rounded-full bg-blue" style={{ width: `${shown}%` }} /> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The card that says why it scored: an optional title (explore-themes.html "How it scores") or an
 * optional score head (an opened name on /radar, /small-caps or /emerging-winners), then the factor
 * meters, all in one card.
 */
export function FactorCard({
  title,
  head,
  factors,
  label,
}: {
  title?: string;
  head?: { value: number | string; line?: string };
  factors: Factor[];
  /** Names the card when it has no title. */
  label?: string;
}) {
  return (
    <section aria-label={label ?? title} className="terminal-panel rounded-panel">
      {title ? <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">{title}</h2> : null}
      {head ? (
        <div className="px-[16px] pt-[16px]">
          <ScoreHead value={head.value} line={head.line} />
        </div>
      ) : null}
      <FactorMeters factors={factors} />
    </section>
  );
}

/**
 * The room of a card that waits on a read, kept from the first drawing, so nothing under it moves when the answer
 * arrives. `shape` is the card at its fullest, the most rows and lines it can show: it is laid out but never seen,
 * heard or pressed, and every state is drawn over it. So the room is right at every width and text size, with no
 * height typed in by hand.
 *
 * While `reading` has words, they are shown on one line ("Reading the month's prices") over a grey block that fills
 * the rest of the room: a grey block alone reads as a fault. Then `children` is the answer, whichever it is: the
 * figures, "nothing to say", or that the read failed. An answer fuller than `shape` is never cut: the room grows,
 * which is the jump this piece is for, so `shape` has to be the fullest one. A shape of one line grows too, while it
 * reads: the words and the grey block need 26px.
 *
 * Decide before the first drawing whether the card is there at all. A card that waits and then goes away moves the
 * page as much as one that arrives late, so with nothing to say it says that.
 */
export function KeptRoom({ shape, reading, children }: { shape: ReactNode; reading?: string | null; children?: ReactNode }) {
  return (
    <div data-kept-room={reading ? 'reading' : 'read'} aria-busy={reading ? true : undefined} className="grid grid-cols-[minmax(0,1fr)]">
      <div aria-hidden data-room-shape className="invisible col-start-1 row-start-1">{shape}</div>
      {/* A plain block for the answer, as the shape is: in a flex column links stack and margins add up, so one answer had two heights. */}
      <div data-room-state className={`col-start-1 row-start-1 min-w-0 ${reading ? 'flex flex-col' : ''}`}>
        {reading ? (
          <>
            <p className="text-small text-ink-2">{reading}</p>
            <span aria-hidden data-skeleton className={`mt-[8px] block min-h-0 flex-1 ${SKELETON}`} />
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
