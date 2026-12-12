import { SourceLink } from '@/components/SourceLink';
import { LocalTime } from '@/components/LocalTime';
import type { StoredTableData } from '@/lib/stored-tables';

/** Read-only view of what Lyra has stored: one block per table, saying what it holds, who wrote it and when it was read. */
export function StoredTables({ tables }: { tables: StoredTableData[] }) {
  return (
    <div className="space-y-3">
      {tables.map(({ spec, rows, readAt, unavailable }) => (
        <section key={spec.table} className="terminal-panel rounded-panel p-3" aria-labelledby={`stored-${spec.table}`}>
          <h2 id={`stored-${spec.table}`} className="text-sm font-semibold text-ink-title">{spec.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">{spec.about}</p>
          <p className="mt-1 text-xs text-ink-3">
            Source: {spec.source}.{readAt && <> Newest row read <LocalTime iso={readAt} />.</>}
          </p>
          {unavailable ? (
            <p className="mt-2 text-xs text-ink-2">This table cannot be read just now. Lyra shows nothing rather than guess.</p>
          ) : rows.length === 0 ? (
            <p className="mt-2 text-xs text-ink-2">Nothing stored here yet. The job that fills it has not written a row.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-ink-3">
                    {spec.columns.map((c) => (
                      <th key={c.key} scope="col" className="px-2 py-1 font-medium">{c.label}</th>
                    ))}
                    {spec.rowProvenance && <th scope="col" className="px-2 py-1 font-medium">Original source</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {spec.columns.map((c) => (
                        <td key={c.key} className="px-2 py-1.5 tabular-nums text-ink-2">{row[c.key] ?? '-'}</td>
                      ))}
                      {spec.rowProvenance && (
                        <td className="px-2 py-1.5">
                          <SourceLink
                            name={typeof row.source_name === 'string' && row.source_name ? row.source_name : 'Source unspecified'}
                            href={typeof row.source_url === 'string' ? row.source_url : null}
                            readAt={typeof row.read_at === 'string' ? row.read_at : null}
                          />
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
