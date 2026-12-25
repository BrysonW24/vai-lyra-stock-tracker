'use client';

import { useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Camera, Mail, MousePointer2, Search, Smartphone, Sparkles, type LucideIcon } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { Action, ICON, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { HowFeedbackWorks } from '@/components/feedback/HowFeedbackWorks';
import { useIssuesOn } from '@/lib/feedback/channel';
import { CopyAddress } from './CopyAddress';
import { SUPPORT_EMAIL } from './rows';

/** What the Ask row says under its name: the words to try, that it is opening, or that it did not open. */
const ASK_SAYS = { closed: '"Raise this for me"', opening: 'Opening', open: '"Raise this for me"', failed: 'That did not open: press to try again' };

/** What to put in the email, a picture each. Nothing here is a control: the email is the reader's own. */
const TELL: { name: string; icon: LucideIcon }[] = [
  { name: 'What you were doing', icon: MousePointer2 },
  { name: 'The ticker or screen', icon: Search },
  { name: 'Your device', icon: Smartphone },
  { name: 'A screenshot, if you have one', icon: Camera },
];

function TellUs() {
  return (
    <section aria-labelledby="support-tell-us" className="terminal-panel rounded-panel">
      <h2 id="support-tell-us" className="px-[16px] pb-[8px] pt-[12px] text-body font-[650] text-ink">
        Tell us
      </h2>
      <ul className="grid grid-cols-2 gap-[8px] px-[16px] pb-[16px]">
        {TELL.map(({ name, icon: Icon }) => (
          <li key={name} className="grid min-w-0 content-start gap-[6px] rounded-control border border-line p-[8px] text-sub font-semibold text-ink">
            <Icon aria-hidden size={ICON.body} strokeWidth={ICON.stroke} className="text-ink-3" />
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Support in its two drawings. Built, and wherever feedback goes nowhere public, it is support-v3.html:
 * email first. Where feedback becomes a GitHub issue it is feedback.html, 2: how that works first, then the
 * reader's own list and email. The page is built ahead (App Review opens it, and it must not need a
 * server), so it starts from the build's answer and asks again once it is open, as the feedback box does.
 */
export function SupportBody({ issuesOnAtBuild, questions, yourData }: { issuesOnAtBuild: boolean; questions: ReactNode; yourData: ReactNode }) {
  const issuesOn = useIssuesOn(issuesOnAtBuild);
  // Support has no app shell, so it brings its own Ask, and only once it is asked for. The row says it is
  // opening while the code arrives, and says so if it never does: a press is never met with nothing.
  const [asking, setAsking] = useState<keyof typeof ASK_SAYS>('closed');
  const Ask = useRef<ComponentType<{ open: boolean; onClose: () => void }> | null>(null);
  function openAsk() {
    if (asking === 'opening') return;
    if (Ask.current) return setAsking('open');
    setAsking('opening');
    import('@/components/chat/ChatWidget')
      .then((chat) => {
        Ask.current = chat.ChatWidget;
        setAsking('open');
      })
      .catch(() => setAsking('failed'));
  }
  if (!issuesOn) {
    return (
      <div className="mx-auto grid max-w-xl gap-[12px] px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px] lg:max-w-[1160px]">
        {/* "We aim to": a firm reply time is not ours to promise (ruling 21 Dec). */}
        <PageHeader title="Support" sub="We aim to reply within two business days" backFallback="/welcome" />
        {/* On a laptop the button and the last card go down the right, as drawn; the reading order stays the phone's. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-[16px]">
          <div className="grid gap-[12px] lg:col-start-2 lg:row-start-1">
            <Action wide href={`mailto:${SUPPORT_EMAIL}`}>
              <Mail aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Email support
            </Action>
            <CopyAddress />
          </div>
          <div className="grid gap-[12px] lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <TellUs />
            {questions}
          </div>
          <div className="grid gap-[12px] lg:col-start-2 lg:row-start-2">{yourData}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-xl gap-[12px] px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px] lg:max-w-[1160px]">
      <PageHeader title="Support" sub="Ask for a feature, a change or a fix" backFallback="/welcome" />
      <section aria-labelledby="how-feedback-works" className="terminal-panel grid gap-[12px] rounded-card p-[16px]">
        <h2 id="how-feedback-works" className="text-body font-[650] text-ink">
          How feedback works
        </h2>
        <HowFeedbackWorks />
      </section>
      <div className="grid gap-[12px] lg:grid-cols-2 lg:items-start">
        <div className="grid gap-[12px]">
          <ListCard label="Your feedback and email">
            <PlainRow icon={GitHubMark} name="Your feedback" second="Open or closed, with the link" href="/feedback" chevron />
            <PlainRow icon={Sparkles} name="Or ask Lyra" second={ASK_SAYS[asking]} onClick={openAsk} chevron />
            <PlainRow icon={Mail} name="Email support" second="For anything private: we aim to reply within two business days" href={`mailto:${SUPPORT_EMAIL}`} chevron />
          </ListCard>
          <CopyAddress />
          {yourData}
        </div>
        {questions}
      </div>
      {asking === 'open' && Ask.current ? <Ask.current open onClose={() => setAsking('closed')} /> : null}
    </div>
  );
}
