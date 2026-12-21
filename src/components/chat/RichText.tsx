import { answerShape, type AnswerItem } from '@/lib/ai/answer-shape';

/** Longer than this in bold is a block of its own, so it stays in the plain weight. */
const BOLD_LEAD = 170;
const BOLD_HEADING = 45;

function Item({ label, text, mark }: AnswerItem) {
  return (
    <li className={mark ? '-ml-6 list-none' : undefined}>
      {mark && (
        <span aria-hidden className="inline-block w-6">
          {mark}
        </span>
      )}
      {label && <span className="font-semibold">{label}: </span>}
      {text}
    </li>
  );
}

/**
 * One of Lyra's answers: the lead line, then short sections with one emoji each (`answerShape`), and
 * when the figures were read at the foot. An emoji is a signpost for the eye only, so a screen reader
 * hears the words without it.
 */
export function RichText({ text }: { text: string }) {
  const { lead, sections, asOf } = answerShape(text);
  // Words before the first emoji keep the card's full width; the ones after it line up under it.
  const firstEmoji = sections.findIndex((section) => section.emoji);
  return (
    <div className="space-y-3">
      {lead && <p className={sections.length > 0 && lead.length <= BOLD_LEAD ? 'font-semibold' : undefined}>{lead}</p>}
      {sections.map(({ emoji, heading, lines, items }, i) => (
        <div key={i} className="flex gap-2">
          {firstEmoji >= 0 && i >= firstEmoji && (
            <span aria-hidden className="w-6 shrink-0 text-center">
              {emoji}
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            {heading && <p className={heading.length <= BOLD_HEADING ? 'font-semibold' : undefined}>{heading}</p>}
            {lines.map((line, n) => (
              <p key={n}>{line}</p>
            ))}
            {items.length > 0 && (
              <ul className="list-disc space-y-1 pl-6 marker:text-ink-dim">
                {items.map((item, n) => (
                  <Item key={n} {...item} />
                ))}
              </ul>
            )}
          </div>
        </div>
      ))}
      {asOf.map((line, i) => (
        <p key={i} className="text-xs text-ink-dim">
          {line}
        </p>
      ))}
    </div>
  );
}
