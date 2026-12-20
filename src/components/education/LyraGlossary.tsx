'use client';

import { useState } from 'react';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { GLOSSARY } from '@/lib/glossary';

/** Past this many terms the glossary gets a search field (learn-glossary.html: "past about ten"). */
const SEARCH_FROM = 10;

/** The glossary (learn-glossary.html): a search once the list is long, then one row per term, its meaning under it. */
export function LyraGlossary() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? GLOSSARY.filter(({ term, meaning }) => term.toLowerCase().includes(q) || meaning.toLowerCase().includes(q)) : GLOSSARY;
  return (
    <div className="space-y-3">
      {GLOSSARY.length > SEARCH_FROM ? <TextField label="Search the glossary" hideLabel type="search" placeholder="Search terms..." value={query} onChange={setQuery} /> : null}
      {shown.length === 0 ? (
        <p className="px-1 py-4 text-center text-sub text-ink-3">No term matches &ldquo;{query.trim()}&rdquo;.</p>
      ) : (
        <ListCard label="Lyra glossary">
          {shown.map(({ term, meaning }) => (
            <PlainRow key={term} name={term} second={meaning} />
          ))}
        </ListCard>
      )}
    </div>
  );
}
