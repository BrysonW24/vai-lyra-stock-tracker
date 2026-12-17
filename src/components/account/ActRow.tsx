'use client';

import { useId, type ReactNode, type Ref } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { ICON, IconTile, type TileGroup } from '@/components/ScreenKit';

const LOOK = 'flex min-h-11 w-full items-center gap-3 py-2 text-left transition hover:bg-panel disabled:opacity-40';

/**
 * A list row that does something here (a button) or hands over a file (a plain link), drawn as the
 * Account rows: a tile, the name in ink and at most one muted line. Its name is only the name; the
 * muted line describes it. Destructive rows stay ink, as the kit keeps red for "down". `after` is
 * drawn under the row, inside the same list item, for a form or a note that belongs to it.
 */
export function ActRow({
  name,
  value,
  second,
  icon,
  group = 'desk',
  href,
  onClick,
  buttonRef,
  expanded,
  disabled,
  chevron,
  after,
}: {
  name: string;
  /** A short value at the end of the row ("On", "Off"), read out with the muted lines. */
  value?: string;
  /** Muted lines under the name, one sentence to a line. */
  second?: string | string[];
  icon?: LucideIcon;
  group?: TileGroup;
  /** A server route that answers with a file: a plain link, not client navigation. */
  href?: string;
  onClick?: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
  disabled?: boolean;
  /** The menu rows' chevron, for a row that opens a sheet or another screen. */
  chevron?: boolean;
  after?: ReactNode;
}) {
  const nameId = useId();
  const secondId = useId();
  const valueId = useId();
  const inside = (
    <>
      {icon ? <IconTile icon={icon} group={group} row /> : null}
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        {/* With a tile it matches PlainRow's menu rows (16px semibold); without, SwitchRow's names. */}
        <span id={nameId} className={icon ? 'text-[16px] font-semibold leading-6 text-ink' : 'text-body font-medium text-ink'}>
          {name}
        </span>
        {second ? (
          <span id={secondId} className="text-xs text-ink-3">
            {(Array.isArray(second) ? second : [second]).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      {value ? (
        <span id={valueId} className="shrink-0 text-sm text-ink-3">
          {value}
        </span>
      ) : null}
      {chevron ? <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" /> : null}
    </>
  );
  const described = [value ? valueId : null, second ? secondId : null].filter(Boolean).join(' ') || undefined;
  return (
    <li className="border-b border-line last:border-b-0">
      {href ? (
        <a href={href} onClick={onClick} aria-labelledby={nameId} aria-describedby={described} className={LOOK}>
          {inside}
        </a>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          aria-labelledby={nameId}
          aria-describedby={described}
          aria-expanded={expanded}
          disabled={disabled}
          onClick={onClick}
          className={LOOK}
        >
          {inside}
        </button>
      )}
      {after}
    </li>
  );
}
