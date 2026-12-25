'use client';

import { useState } from 'react';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { GLOSSARY_PICTURES } from '@/components/education/GlossaryPictures';
import { GLOSSARY } from '@/lib/glossary';

/** Past this many terms the glossary gets a search field (learn-glossary.html: "past about ten"). */
const SEARCH_FROM = 10;

/**
 * The glossary (learn-glossary-v3.html): a card for each term that has a picture, its meaning under it, then
 * one row for each of the rest. The search over them all shows once the list is long.
 */
export function LyraGlossary() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? GLOSSARY.filter(({ term, meaning }) => term.toLowerCase().includes(q) || meaning.toLowerCase().includes(q)) : GLOSSARY;
  const drawn = shown.filter(({ term }) => GLOSSARY_PICTURES[term]);
  const listed = shown.filter(({ term }) => !GLOSSARY_PICTURES[term]);
  return (
    <div className="space-y-3">
      {GLOSSARY.length > SEARCH_FROM ? <TextField label="Search the glossary" hideLabel type="search" placeholder="Search terms..." value={query} onChange={setQuery} /> : null}
      {shown.length === 0 ? (
        <p className="px-1 py-4 text-center text-sub text-ink-3">No term matches &ldquo;{query.trim()}&rdquo;.</p>
      ) : null}
      {drawn.map(({ term, meaning }) => (
        <section key={term} aria-label={term} className="terminal-panel rounded-panel">
          <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">{term}</h2>
          <div className="px-[16px]">{GLOSSARY_PICTURES[term]}</div>
          <p className="px-[16px] pb-[12px] pt-[8px] text-sub text-ink">{meaning}</p>
        </section>
      ))}
      {drawn.length > 0 ? <p className="text-xs leading-relaxed text-ink-3">The figures in these pictures are examples.</p> : null}
      {listed.length > 0 ? (
        <ListCard title="More terms">
          {listed.map(({ term, meaning }) => (
            <PlainRow key={term} name={term} second={meaning} />
          ))}
        </ListCard>
      ) : null}
    </div>
  );
}
