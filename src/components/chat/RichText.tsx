import { answerShape } from '@/lib/ai/answer-shape';

/** Longer than this in bold is a block of its own, so it stays in the plain weight. */
const BOLD_LEAD = 170;

/**
 * One of Lyra's answers: the lead line, then short parts under a label with one emoji (`answerShape`), and
 * when the figures were read at the foot. The label's words carry its meaning, so a screen reader is not
 * read the emoji.
 */
export function RichText({ text }: { text: string }) {
  const { lead, parts, asOf } = answerShape(text);
  return (
    <div className="space-y-3">
      {lead && <p className={parts.length > 0 && lead.length <= BOLD_LEAD ? 'font-semibold' : undefined}>{lead}</p>}
      {parts.map(({ emoji, label, lines, items }, i) => (
        <div key={i} className="space-y-1">
          {label && (
            <p className="font-semibold">
              {emoji && <span aria-hidden>{emoji} </span>}
              {label}
            </p>
          )}
          {lines.map((line, n) => (
            <p key={n}>{line}</p>
          ))}
          {items.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 marker:text-ink-dim">
              {items.map((item, n) => (
                <li key={n}>
                  {item.label && `${item.label}: `}
                  {item.text}
                </li>
              ))}
            </ul>
          )}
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
