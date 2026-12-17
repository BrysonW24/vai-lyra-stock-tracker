import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { COMMANDS } from '@/lib/notifications/telegram-menu';

const app = new Set(['portfolio', 'watch']);
const linked = new Set(['level', 'week', 'goal', 'when', 'why', 'muted']);
const available = COMMANDS.filter((row) => row.menus?.includes('default'));
const groups = [
  { name: 'Anyone', hint: 'No Lyra account needed', rows: available.filter(({ name }) => !app.has(name) && !linked.has(name)) },
  { name: 'In the app', hint: 'Open Lyra and sign in for your own data', rows: available.filter(({ name }) => app.has(name)) },
  { name: 'Personal alerts', hint: 'Link your account with /connect first', rows: available.filter(({ name }) => linked.has(name)) },
  {
    name: 'Private circle',
    hint: 'Ask questions in an invite-only chat',
    rows: COMMANDS.filter((row) => row.menus?.includes('member') && !['help', 'checkin'].includes(row.name))
      .map((row) => ({ ...row, description: ({
        today: 'Read the latest circle update',
        when: 'Check your circle delivery times',
        why: 'See why you get these reads',
      } as Record<string, string>)[row.name] ?? row.description })),
  },
];

/** The directory never runs commands. Sending one is always a separate step in Telegram. */
export function TelegramCommands({ bot }: { bot: string | null }) {
  const [copied, setCopied] = useState('');
  const [failed, setFailed] = useState('');
  async function copy(key: string, command: string) {
    setCopied('');
    setFailed('');
    try {
      await navigator.clipboard.writeText(command);
      setCopied(key);
    } catch {
      setFailed(key);
    }
  }

  return (
    <section aria-label="Telegram commands" className="mt-4 space-y-3">
      {groups.map((group, i) => (
        <details key={group.name} open={i === 0} className="group rounded-control border border-line bg-panel">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 p-3 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{group.name}</span>
              <span className="block text-sm text-ink-2">{group.hint}</span>
            </span>
            <span className="text-sm tabular-nums text-ink-2">{group.rows.length}</span>
            <ChevronDown size={17} aria-hidden className="group-open:rotate-180" />
          </summary>
          <dl className="px-3">
            {group.rows.map(({ name, description }) => {
              const key = i + name;
              return (
                <div key={name} className="relative border-t border-line py-2 pr-12">
                  <dt className="select-all font-mono text-sm font-semibold text-blue-info">/{name}</dt>
                  <dd className="text-sm text-ink-2">
                    {description}
                    <button type="button" aria-label={`Copy /${name}`} onClick={() => void copy(key, '/' + name)}
                      className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-control hover:bg-well">
                      {copied === key ? <Check size={17} aria-hidden /> : <Copy size={16} aria-hidden />}
                    </button>
                    <span role="status" className="block text-xs font-semibold text-blue-info">
                      {copied === key ? 'Copied for Telegram' : failed === key ? 'Select the command to copy it.' : ''}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
      ))}
      {bot && <a href={`https://t.me/${bot}`} target="_blank" rel="noopener noreferrer"
        className="flex min-h-11 items-center justify-center gap-2 rounded-control bg-[image:var(--lyra-brand-gradient)] text-sm font-semibold text-[color:var(--lyra-on-brand)]">
        <ChannelLogo channel="telegram" size={20} /> Open Telegram
      </a>}
    </section>
  );
}
