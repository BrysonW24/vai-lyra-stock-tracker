import { SourceLink } from '@/components/SourceLink';
import { LocalTime } from '@/components/LocalTime';
import type { StoredTableData } from '@/lib/stored-tables';
import { subjectWords } from '@/lib/stored-subject';

/** Read-only view of what Lyra has stored: one block per table, saying what it holds, who wrote it and when it was read. */
export function StoredTables({ tables }: { tables: StoredTableData[] }) {
  return (
    <div className="space-y-3">
      {tables.length > 1 && (
        <nav aria-label="Stored tables" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tables.map(({ spec, rows, unavailable }) => (
            <a key={spec.table} href={`#stored-${spec.table}`}
              className="terminal-panel flex min-h-11 flex-col justify-between gap-1 rounded-control p-3 text-sub font-semibold text-blue-info">
              {spec.title}
              <span className="text-xs font-normal text-ink-2">{unavailable ? 'Unavailable' : `${rows.length} shown`}</span>
            </a>
          ))}
        </nav>
      )}
      {tables.map(({ spec, rows, readAt, unavailable }) => (
        <section key={spec.table} className="terminal-panel rounded-panel p-3" aria-labelledby={`stored-${spec.table}`}>
          <h2 id={`stored-${spec.table}`} className="scroll-mt-24 text-body font-semibold text-ink">{spec.title}</h2>
          <p className="mt-1 text-sub leading-relaxed text-ink-2">{spec.about}</p>
          <p className="mt-1 text-xs text-ink-3">
            Source: {spec.source}.{readAt && <> Newest row read <LocalTime iso={readAt} />.</>}
          </p>
          {unavailable ? (
            <p className="mt-2 text-xs text-ink-2">This table cannot be read just now. Lyra shows nothing rather than guess.</p>
          ) : rows.length === 0 ? (
            <p className="mt-2 text-xs text-ink-2">Nothing stored here yet. The job that fills it has not written a row.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table aria-label={spec.title} className="w-full text-left text-sub max-md:block">
                <thead className="max-md:sr-only">
                  <tr className="text-ink-3">
                    {spec.columns.map((c) => (
                      <th key={c.key} scope="col" className="px-2 py-1 font-medium">{c.label}</th>
                    ))}
                    {spec.rowProvenance && <th scope="col" className="px-2 py-1 font-medium">{spec.sourceLabel ?? 'Original source'}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70 max-md:block">
                  {rows.map((row, i) => (
                    <tr key={i} className="max-md:block max-md:py-2">
                      {spec.columns.map((c) => (
                        <td key={c.key} className="px-2 py-1.5 tabular-nums text-ink-2 max-md:grid max-md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] max-md:gap-2 max-md:px-0">
                          <span className="text-xs font-medium text-ink-3 md:hidden" aria-hidden>{c.label}</span>
                          <span className="max-md:text-right max-md:[overflow-wrap:anywhere]">{Array.isArray(row[c.key]) ? (row[c.key] as string[]).join(', ') : c.words?.[String(row[c.key])] ?? (c.key === 'subject' ? subjectWords(row[c.key]) : row[c.key]) ?? '-'}</span>
                        </td>
                      ))}
                      {spec.rowProvenance && (
                        <td className="px-2 py-1.5 max-md:block max-md:px-0 max-md:[overflow-wrap:anywhere]">
                          <span aria-hidden className="block text-xs font-medium text-ink-3 md:hidden">{spec.sourceLabel ?? 'Original source'}</span>
                          <SourceLink
                            name={typeof row.source_name === 'string' && row.source_name ? row.source_name : 'Source unspecified'}
                            href={typeof row.source_url === 'string' ? row.source_url : null}
                            readAt={typeof row.read_at === 'string' ? row.read_at : null}
                          />
                          {spec.table === 'event_risks' && Array.isArray(row.source_event_ids) && row.source_event_ids.length > 0 && (
                            <span className="block text-xs text-ink-3">Events {row.source_event_ids.join(', ')}</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
