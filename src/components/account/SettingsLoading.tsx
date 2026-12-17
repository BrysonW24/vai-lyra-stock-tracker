import { ListRow } from '@/components/phone/ListRow';

/**
 * Shown while an account page's own settings are still being read. It draws grey rows, never a
 * default that may be wrong: a Telegram row saying Connect for a reader who is connected, or a
 * switch drawn off that is on (walk 0.446.0).
 */
export function SettingsLoading({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <section className="terminal-panel overflow-hidden rounded-panel" aria-busy="true" aria-label={label}>
      <ul className="divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => (
          <ListRow key={i} title="" loading />
        ))}
      </ul>
    </section>
  );
}
