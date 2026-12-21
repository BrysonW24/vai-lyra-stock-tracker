'use client';

import { useEffect, useState } from 'react';
import { SUPPORT_EMAIL } from '@/app/support/rows';
import { Action, ListCard, Notice, TextAction } from '@/components/ScreenKit';
import { Sheet } from '@/components/ScreenKitForms';
import { IssueRow } from '@/components/feedback/IssueRow';
import { readChannel } from '@/lib/feedback/channel';
import { takeOffDevice } from '@/lib/feedback/device';
import type { RaisedRow } from '@/lib/feedback/raised';

/** The account's own row, by its link. Asking again for one that has already gone is answered as gone. */
async function takeOffAccount(url: string): Promise<boolean> {
  try {
    const res = await fetch('/api/feedback/mine', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(12_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Asked before a post leaves the list (feedback.html, 7e). Only Lyra's own copy goes: nothing here is sent
 * to GitHub, so it works while GitHub cannot be read, and the calm notice says what stays.
 */
export function RemoveSheet({ issue, onAccount, onClose, onRemoved }: { issue: RaisedRow; onAccount: boolean; onClose: () => void; onRemoved: () => void }) {
  const [step, setStep] = useState<'ask' | 'busy' | 'failed'>('ask');
  const [someoneReads, setSomeoneReads] = useState(false);
  useEffect(() => {
    let live = true;
    void readChannel().then((channel) => {
      if (live) setSomeoneReads(channel?.privateContact === true);
    });
    return () => {
      live = false;
    };
  }, []);

  const busy = step === 'busy';
  const close = () => {
    if (!busy) onClose();
  };
  const remove = async () => {
    if (busy) return;
    setStep('busy');
    const gone = (!onAccount || (await takeOffAccount(issue.url))) && takeOffDevice(issue.url);
    if (gone) onRemoved();
    else setStep('failed');
  };

  const stays = 'It only leaves your list in Lyra, and Lyra cannot put it back.';
  return (
    <Sheet open title="Remove from this list?" onClose={close}>
      <div className="grid gap-[12px]">
        <ListCard label="The post">
          <IssueRow issue={issue} linked={false} />
        </ListCard>
        {step === 'failed' ? (
          <Notice kind="trouble" headline="Lyra could not remove it." lines={['It is still in your list.', 'Try again in a moment.']} />
        ) : issue.state === 'missing' ? (
          <Notice headline="Nothing on GitHub changes." lines={[stays]} />
        ) : (
          <Notice headline="The post stays on GitHub." lines={['Anyone can still read it there.', stays]} />
        )}
        <Action quiet wide onClick={() => void remove()} disabled={busy} className="font-semibold">
          {busy ? 'Removing' : 'Remove from this list'}
        </Action>
        <Action quiet wide onClick={close} disabled={busy}>
          Keep it
        </Action>
        {someoneReads ? (
          <div className="text-center text-sub text-ink-2">
            <p>Want the post itself taken down?</p>
            <TextAction label={`Email ${SUPPORT_EMAIL}`} href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Take down post #${issue.number}`)}`} />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
