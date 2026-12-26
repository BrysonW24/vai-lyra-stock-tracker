import { buildFacts, type NewsNote, type StoryInputs } from './build-facts';
import { formatSessionDay } from './zone';
import { BEATS, type Beat, type Fact, type FactSource, type Story } from './types';

const EMPTY_NOTES: Record<Beat, string> = {
  moved: 'No market snapshot to report from right now.',
  why: 'No clear reason in what Lyra reads.',
  agree: 'No names or themes where several independent sources agree yet.',
  yours: 'Nothing on your names to report - add holdings or a watchlist to see them here.',
  next: 'Nothing dated in the next two weeks for your names.',
};

/** Counted by name: the same outlet read for several headlines is one source, not several (row 622). */
const sourceKey = (s: FactSource): string => s.name.trim().toLowerCase();

/** The sentence for a gap in the news, with its day in the reader's zone. */
export function noteText(note: NewsNote, timeZone: string): string {
  const day = note.at ? formatSessionDay(note.at, timeZone) : '';
  if (note.kind === 'all') return 'News could not be read just now.';
  if (note.kind === 'unread') return `News could not be read for ${day}.`;
  // newsOfDay adds the earlier ones the limit pushed out, so the limit alone is not the whole of what is shown.
  return `Showing the latest ${note.limit} headlines for ${day}, and any earlier ones about the companies Lyra follows most closely.`;
}

/** Assemble the story. Pure: same inputs, same story. */
/** Where Solo's price figures really come from: the same price service its quote reads use. */
export const SOLO_PRICE_SOURCE_NAME = 'Yahoo Finance prices';

export function composeStory(input: StoryInputs): Story {
  const rename = (src: FactSource): FactSource => (input.solo && src.name === 'Lyra scan' ? { ...src, name: SOLO_PRICE_SOURCE_NAME } : src);
  const facts = buildFacts(input).map((f) => ({ ...f, source: rename(f.source), ...(f.moreSources ? { moreSources: f.moreSources.map(rename) } : {}) }));
  const beats = BEATS.map((beat) => ({
    beat,
    facts: facts.filter((f) => f.beat === beat),
    emptyNote: beat === 'agree' && input.crossoverStatus === 'unavailable'
      ? 'Crossover signals could not be read just now.'
      : beat === 'agree' && input.crossoverStatus === 'incomplete'
        ? 'Stored crossover signals lack complete source links or read times.'
      : beat === 'agree' && input.crossoverStatus === 'unconfigured'
        ? 'The crossover source is unavailable in this mode.'
        : EMPTY_NOTES[beat],
  }));
  const seen = new Map<string, FactSource>();
  for (const f of facts) for (const src of [f.source, ...(f.moreSources ?? [])]) if (!seen.has(sourceKey(src))) seen.set(sourceKey(src), src);
  const sources = [...seen.values()];
  return {
    generatedAt: input.now.toISOString(),
    timeZone: input.timeZone,
    beats,
    sources,
    sourceCount: sources.length,
    notes: [...new Set((input.newsNotes ?? []).map((n) => noteText(n, input.timeZone)))],
    enough: beats.filter((b) => b.facts.length > 0).length >= 2,
  };
}

/** The story as plain sentences, one per fact, in beat order - what renders when no model is involved. */
export function renderStoryText(story: Story): string {
  if (!story.enough) return 'Not enough to tell a story today.';
  return story.beats.map((b) => (b.facts.length > 0 ? b.facts.map((f) => f.text).join(' ') : b.emptyNote)).join('\n');
}

/** "Drew on 4 sources: Lyra scan, Reuters, ..." */
export function sourcesLine(story: Story): string {
  if (story.sourceCount === 0) return '';
  return `Drew on ${story.sourceCount} ${story.sourceCount === 1 ? 'source' : 'sources'}: ${story.sources.map((s) => s.name).join(', ')}.`;
}

export type { Fact };
