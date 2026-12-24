import { Fragment, type ReactNode } from 'react';
import { splitSentences } from '@/lib/sentences';

/**
 * A notice, status box, banner, card body, helper text or message, one sentence to a line
 * (lyra-ux/PATTERNS.md). Pass the parts: the headline, further lines, then small muted facts
 * (dates, references, counts). A string that holds two sentences is split here, so it cannot
 * arrive on screen as one run. `text-pretty` asks the browser not to leave one word on the last line; the words
 * stay plain text, so a sentence can be searched, copied and matched. Size and colour come from the box around it.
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
  const split = (part: ReactNode): ReactNode[] => (typeof part === 'string' ? splitSentences(part) : part ? [part] : []);
  const [first, ...rest] = split(headline);
  return (
    <>
      <span className={`block text-pretty ${plain ? '' : 'font-semibold'} ${headlineClassName}`}>{first}</span>
      {/* The space between blocks keeps copied and read-aloud text apart. */}
      {[...rest, ...lines.flatMap(split)].map((line, index) => (
        <Fragment key={index}>
          {' '}
          <span className="mt-0.5 block text-pretty">{line}</span>
        </Fragment>
      ))}
      {facts.filter(Boolean).map((fact, index) => (
        <Fragment key={`fact-${index}`}>
          {' '}
          <span className="mt-1 block text-pretty text-xs tabular-nums text-ink-3">{fact}</span>
        </Fragment>
      ))}
    </>
  );
}

/** For a string that arrives whole, from the server or a constant. */
export function SentencesText({ text, plain = true }: { text: string; plain?: boolean }) {
  return <Sentences headline={text} plain={plain} />;
}
