'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { Database, Download, Eye, type LucideIcon } from 'lucide-react';
import { IconTile } from '@/components/ScreenKit';
import { DOWNLOAD_COPY_LABEL, saveLocalCopy } from '@/components/account/ClearLocalDataSheet';
import { SKELETON } from '@/components/phone/Figure';

const TILE = 'terminal-panel grid min-h-11 content-start justify-items-start gap-[6px] rounded-panel p-[12px] text-left';

/** One thing a reader can do with their data: a picture, the one word for it, then where it goes. */
function Tile({ icon, verb, name, href, download, onClick }: { icon: LucideIcon; verb: string; name: string; href?: string; /** A file the server hands over, so a plain link. */ download?: boolean; onClick?: () => void }) {
  const id = useId();
  // A screen reader hears the thing first ("Download a copy"), then the word over it.
  const said = { 'aria-labelledby': `${id}-name`, 'aria-describedby': `${id}-verb`, className: TILE };
  const face: ReactNode = (
    <>
      <IconTile icon={icon} row />
      <span id={`${id}-verb`} className="text-body font-bold text-ink">{verb}</span>
      <span id={`${id}-name`} className="text-xs text-ink-3">{name}</span>
    </>
  );
  if (!href) return <button type="button" onClick={onClick} {...said}>{face}</button>;
  return download ? <a href={href} {...said}>{face}</a> : <Link href={href} {...said}>{face}</Link>;
}

/**
 * account-data-v3.html's first row: See, Browse, Take. The copy is the account's file when signed in and
 * this browser's own on Solo; signed out on the account site there is no copy, so there are two tiles.
 */
export function DataTiles({ copy }: { copy: 'account' | 'device' | null }) {
  const [note, setNote] = useState<string | null>(null);
  return (
    <section aria-label="Your data" className="grid gap-[8px]">
      <div className={`grid gap-[8px] ${copy ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <Tile icon={Eye} verb="See" name="What Lyra knows" href="/account/knows" />
        <Tile icon={Database} verb="Browse" name="Stored data" href="/data" />
        {copy === 'account' ? <Tile icon={Download} verb="Take" name={DOWNLOAD_COPY_LABEL} href="/api/account/export" download /> : null}
        {copy === 'device' ? <Tile icon={Download} verb="Take" name={DOWNLOAD_COPY_LABEL} onClick={() => setNote(saveLocalCopy())} /> : null}
      </div>
      {note ? <p role="status" className="px-1 text-xs leading-snug text-ink-2">{note}</p> : null}
    </section>
  );
}

/** The page in grey, in its final shape, until it is known whether anyone is signed in. */
export function DataOutlines() {
  return (
    <div role="status" aria-label="Loading data and privacy" className="grid gap-[12px]">
      <div className="grid grid-cols-3 gap-[8px]">
        {[0, 1, 2].map((tile) => <span key={tile} className={`block h-[112px] ${SKELETON}`} />)}
      </div>
      <div className="grid gap-[12px] xl:grid-cols-2 xl:gap-[16px]">
        {[0, 1].map((card) => <span key={card} className={`block h-[152px] ${SKELETON}`} />)}
      </div>
    </div>
  );
}
