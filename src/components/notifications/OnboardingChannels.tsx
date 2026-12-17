'use client';

import { ChannelLogo } from '@/components/notifications/ChannelLogo';
import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Action, IconTile, Notice, Tag } from '@/components/ScreenKit';
import { TelegramConnect, telegramOfferLine, usePhonePush, verifiedDestination, type NotificationApiState } from './DeliveryChannels';

/** Final step on an account. Continuing without connecting anything never enables delivery. */
export function OnboardingChannels({ onContinue, busy = false }: { onContinue: (phoneEnabled: boolean) => void; busy?: boolean }) {
  const [account, setAccount] = useState<NotificationApiState>({});
  const [failed, setFailed] = useState(false);
  const phone = usePhonePush(account, !!account.ok);
  const connected = !!verifiedDestination(account, 'telegram');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/notifications', { cache: 'no-store', signal: controller.signal }).then(async (res) => {
      const data = await res.json() as NotificationApiState;
      if (!res.ok || !data.ok || !data.preferences || data.demo) throw new Error();
      if (!controller.signal.aborted) setAccount(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-3">
      {failed ? <Notice kind="trouble" headline="Could not check your alerts." lines={['You can connect later in Notifications.']} />
        : !account.ok ? <p role="status" className="text-sub text-ink-2">Checking your alerts…</p> : (
          <>
            <section className="terminal-panel space-y-3 rounded-panel p-4">
              <div className="flex items-center gap-3">
                <ChannelLogo channel="telegram" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-body font-semibold text-ink">Telegram</h2>
                  <p className="text-sub text-ink-2">{telegramOfferLine(account)}</p>
                </div>
                {connected && <Tag kind="good">Connected</Tag>}
              </div>
              {!connected && <TelegramConnect account={account} onPaired={setAccount} disabled={busy} compact />}
            </section>
            <section className="terminal-panel space-y-3 rounded-panel p-4">
              <div className="flex items-center gap-3">
                <IconTile icon={Smartphone} row />
                <div className="min-w-0 flex-1">
                  <h2 className="text-body font-semibold text-ink">This phone</h2>
                  <p className="text-sub text-ink-2">{phone.why ?? 'Alerts about your names'}</p>
                </div>
                {phone.enabled && <Tag kind="good">On</Tag>}
              </div>
              {!phone.enabled && !phone.why && <Action wide quiet disabled={busy || phone.busy} onClick={() => phone.change(true)}>{phone.busy ? 'Turning on…' : 'Turn on'}</Action>}
              {phone.error && <p role="alert" className="text-sub text-negative-soft">{phone.error}</p>}
            </section>
          </>
        )}
      <Action wide quiet disabled={busy || phone.busy} onClick={() => onContinue(phone.enabled)}>{connected || phone.enabled ? 'Continue' : 'Not now'}</Action>
    </div>
  );
}
