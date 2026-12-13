import { Fragment, type ReactNode } from 'react';
import { keepLastWords, splitSentences } from '@/lib/sentences';

/**
 * A notice, status box, banner, card body, helper text or message, one sentence to a line
 * (lyra-ux/PATTERNS.md). Pass the parts: the headline, further lines, then small muted facts
 * (dates, references, counts). A string that holds two sentences is split here, so it cannot
 * arrive on screen as one run. Size and colour come from the box around it.
 */
export function Sentences({
  headline,
  lines = [],
  facts = [],
  plain = false,
  headlineClassName = '',
}: {
  headline: ReactNode;
  lines?: ReactNode[];
  facts?: ReactNode[];
  /** The first line is not bold. */
  plain?: boolean;
  headlineClassName?: string;
}) {
  const split = (part: ReactNode): ReactNode[] => (typeof part === 'string' ? splitSentences(part).map(keepLastWords) : part ? [part] : []);
  const [first, ...rest] = split(headline);
  return (
    <>
      <span className={`block ${plain ? '' : 'font-semibold'} ${headlineClassName}`}>{first}</span>
      {/* The space between blocks keeps copied and read-aloud text apart. */}
      {[...rest, ...lines.flatMap(split)].map((line, index) => (
        <Fragment key={index}>
          {' '}
          <span className="mt-0.5 block">{line}</span>
        </Fragment>
      ))}
      {facts.filter(Boolean).map((fact, index) => (
        <Fragment key={`fact-${index}`}>
          {' '}
          <span className="mt-1 block text-xs tabular-nums text-ink-3">{fact}</span>
        </Fragment>
      ))}
    </>
  );
}

/** For a string that arrives whole, from the server or a constant. */
export function SentencesText({ text, plain = true }: { text: string; plain?: boolean }) {
  return <Sentences headline={text} plain={plain} />;
}
