import { BRIEFING_WHEN, subscriberBriefingIsOn } from '@/lib/briefing-schedule';

export type GuidePage = 'start' | 'help' | 'status' | 'connect' | 'alerts' | 'briefing' | 'required'
  | 'portfolio' | 'watchlist' | 'paper' | 'today' | 'unknown' | 'invalid';

const destinations = {
  setup: ['Set up Telegram', '/telegram'],
  commands: ['Browse commands', '/telegram#commands'],
  notifications: ['Open Notifications', '/account/notifications'],
  updates: ['Open Updates', '/updates'],
  portfolio: ['Open Portfolio', '/portfolio'],
  watchlist: ['Open Watchlist', '/watchlist'],
  paper: ['Open Paper Bot', '/paper-bot'],
  briefing: ['Briefing signup', '/subscribe'],
} as const;
type Destination = keyof typeof destinations;

/** Keep navigation in buttons. They only open pages, never start a pairing or change preferences. */
export function guideReply(page: GuidePage, base: string, account: 'unpaired' | 'paired' | 'unknown') {
  function reply(lines: string[], ...links: Destination[]) {
    const text = lines.join('\n');
    const inline_keyboard = links.map((id) => {
      const [label, path] = destinations[id];
      return [{ text: label, url: base + path }];
    });
    return { text, keyboard: links.length && base.startsWith('https://') ? { inline_keyboard } : undefined };
  }

  const paired = account === 'paired';
  switch (page) {
    case 'start':
      return reply([
        '👋 Welcome to Lyra',
        'Follow the markets or set up alerts for the stocks you care about.',
        '',
        '/today  Latest market update',
        '/status  Check this chat',
        '/help  Find a command',
        '',
        'Research only. Lyra never places trades.',
      ], 'setup', 'updates');
    case 'help':
      return reply([
        '🧭 Lyra commands',
        '/today  Latest market update',
        '/status  Check this chat',
        '/briefing  Evening briefing',
        '',
        '🔔 Personal alerts',
        ...(paired ? ['/level  Your price levels', '/week  Crossings this week'] : ['/connect  Link a Lyra account']),
        '/alerts  Delivery settings',
        '',
        'Send STOP to disconnect and end delivery.',
      ], 'commands', paired ? 'notifications' : 'setup');
    case 'status':
      return reply(['🟢 Lyra is online', '', ...(account === 'unknown' ? [] : [paired ? 'Account · Connected' : 'Account · Not linked'])],
        ...(account === 'unknown' ? [] : [paired ? 'notifications' as const : 'setup' as const]));
    case 'connect':
    case 'required':
      if (paired) return reply(['✅ Account connected', 'Manage your alerts in Notifications.', '', '/when  Check your schedule'], 'notifications');
      return reply([
        '🔗 Connect your account',
        page === 'required' ? 'This command needs a linked Lyra account.' : 'Get alerts for the names you follow.',
        '',
        '1. Sign in and tap Connect Telegram.',
        '2. Press Start in this chat.',
        '3. Confirm only if you started the link.',
        '',
        'The link lasts 10 minutes.',
      ], 'notifications');
    case 'alerts':
      return reply([
        '🔔 Alert settings',
        ...(paired ? ['/why  Why alerts arrive', '/when  Your schedule', '/muted  Muted stocks'] : ['/connect  Set up personal alerts']),
        '/status  Check this chat',
        '',
        'Send STOP to disconnect and end delivery.',
        'After STOP, /forget deletes the ended signup.',
      ], 'notifications');
    case 'briefing':
      return reply(['🌙 Evening briefing', subscriberBriefingIsOn()
        ? `Sent ${BRIEFING_WHEN}.`
        : 'Delivery is paused. You can sign up now for when it starts.',
        '', '/status  Check your signup'], 'briefing', 'updates');
    case 'today':
      return reply(['📈 Market update', 'Open the latest available read in Lyra. Check its date for the session covered.', '', '/briefing  Evening delivery'], 'updates');
    case 'portfolio':
      return reply(['💼 Portfolio', 'Sign in to Lyra to view your holdings and their latest value.'], 'portfolio');
    case 'watchlist':
      return reply(['⭐ Watchlist', 'Open Lyra to review the names you follow and their price levels.', '', paired ? '/level  Check your levels' : '/connect  Set up alerts'], 'watchlist');
    case 'paper':
      return reply(['📝 Paper Bot', 'Review simulated trades in Lyra. No real orders are placed.'], 'paper');
    case 'invalid':
      return reply(['That link is no longer valid.', 'Ask for a fresh invite or open setup to connect your own account.'], 'setup');
    case 'unknown':
      return reply(['Unknown command. Try one of these.', '', '/help  Show commands', '/today  Market update', '/status  Check this chat']);
  }
}
