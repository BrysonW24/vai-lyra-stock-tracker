'use client';

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Action } from '@/components/ScreenKit';
import { useKeyGradientTaken } from '@/components/GradientTaken';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { loadAi } from '@/lib/account';
import { OWN_KEY_HREF, whoAnswers, type AiStatusFacts } from '@/lib/ai/who-answers';
import { openLauncher } from '@/lib/launcher-events';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/** What asking costs the reader, in the words the old offer card used: free, the hosted beta, or their own key. */
export function askCostLines(facts: { free: boolean; hosted: boolean; ownKey?: boolean }): string[] {
  // A key the reader saved answers first (resolveAiCredentials honours it before the free pool or the house key).
  if (facts.ownKey) return ['It answers with the key you saved.', "It's saved only in this browser and sent with each question."];
  if (facts.free) return ['It answers with a free open-source model, so no key is needed.', 'Add your own key anytime for a model of your choice.'];
  if (facts.hosted) return ['It uses the hosted beta model.', 'You can bring your own key instead.'];
  return ['No hosted model is set up here, so Ask needs your own key.', "It's saved only in this browser and sent with each question."];
}

/** "Ask Lyra" on Home: always the same card, one button that opens Ask. It states what asking costs. */
export function SimpleAsk() {
  // On Home, the setup row, Connect Telegram or an open goal editor may already hold the page's one gradient button.
  const taken = useKeyGradientTaken();
  const [hosted, setHosted] = useState<boolean | null>(null);
  const [free, setFree] = useState(false);
  // Only whether a key is saved, never the key itself.
  const [ownKey, setOwnKey] = useState(false);
  const [read, setRead] = useState(false);
  useEffect(() => {
    setOwnKey(loadAi().apiKey?.trim().length ? true : false);
    let alive = true;
    fetch('/api/ai/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        setRead(true);
        if (!d) return;
        if (typeof d.hostedAvailable === 'boolean') setHosted(d.hostedAvailable);
        // "Free" means the free pool answers THIS reader with the provider they selected.
        setFree(whoAnswers(d as AiStatusFacts, loadAi().provider) === 'free');
      })
      .catch(() => {
        if (alive) setRead(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  // Until the status is read, say nothing about cost and show no key button: Solo would flash it before the free pool answers.
  const waiting = !read && !ownKey;
  const canAnswer = ownKey || free || (hosted ?? isSupabaseConfigured());
  const lines = askCostLines({ free, hosted: canAnswer, ownKey });
  return (
    <SimpleSection title="Ask Lyra" icon={Sparkles} group="research" sub="About any name or your book">
      {!waiting && (
        <p className="text-sm leading-snug text-ink-3" data-ask-cost>
          {lines.map((line) => <span className="block" key={line}>{line}</span>)}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
        {waiting ? null : canAnswer ? (
          <>
            <Action quiet onClick={() => openLauncher('chat')}>Ask Lyra</Action>
            <Action quiet href={OWN_KEY_HREF} className="border-transparent bg-transparent">{ownKey ? 'Change your key' : 'Use your own key'}</Action>
          </>
        ) : (
          // Ask cannot answer without a key, so the way to add one is the card's button.
          <Action quiet={taken} className={taken ? 'font-semibold' : ''} href={OWN_KEY_HREF}>Add your own key</Action>
        )}
      </div>
    </SimpleSection>
  );
}
