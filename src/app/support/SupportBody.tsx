'use client';

import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Clock, Cpu, Mail, Plus, Search, Sparkles } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { Action, ICON, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { HowFeedbackWorks } from '@/components/feedback/HowFeedbackWorks';
import { useIssuesOn } from '@/lib/feedback/channel';
import { SUPPORT_EMAIL } from './rows';

// Support has no app shell, so it brings its own Ask, and only once it is asked for.
const Ask = lazy(() => import('@/components/chat/ChatWidget').then((chat) => ({ default: chat.ChatWidget })));

// The address as text at every width, so it can be read and copied (ruling 21 Dec).
const ADDRESS = <p className="-mt-[4px] text-center text-sub text-ink-3">{SUPPORT_EMAIL}</p>;

/**
 * Support in its two drawings. Built, and wherever feedback goes nowhere public, it is support.html: email
 * first. Where feedback becomes a GitHub issue it is feedback.html, 2: how that works first, then the
 * reader's own list and email. The page is built ahead (App Review opens it, and it must not need a
 * server), so it starts from the build's answer and asks again once it is open, as the feedback box does.
 */
export function SupportBody({ issuesOnAtBuild, questions, yourData }: { issuesOnAtBuild: boolean; questions: ReactNode; yourData: ReactNode }) {
  const issuesOn = useIssuesOn(issuesOnAtBuild);
  const [asking, setAsking] = useState(false);
  if (!issuesOn) {
    return (
      <div className="mx-auto grid max-w-xl gap-[12px] px-[16px] pb-[max(24px,env(safe-area-inset-bottom))] pt-[12px]">
        {/* "We aim to": a firm reply time is not ours to promise (ruling 21 Dec). */}
        <PageHeader title="Support" sub="We aim to reply within two business days" backFallback="/welcome" />
        <Action wide href={`mailto:${SUPPORT_EMAIL}`}>
          <Mail aria-hidden size={ICON.small} strokeWidth={ICON.stroke} /> Email support
        </Action>
        {ADDRESS}
        <ListCard title="Tell us">
          <PlainRow icon={Clock} name="What you were doing" />
          <PlainRow icon={Search} name="The ticker or screen" />
          <PlainRow icon={Cpu} name="Your device" />
          <PlainRow icon={Plus} name="A screenshot, if you have one" />
        </ListCard>
        {questions}
        {yourData}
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
            <PlainRow icon={Sparkles} name="Or ask Lyra" second={'"Raise this for me"'} onClick={() => setAsking(true)} chevron />
            <PlainRow icon={Mail} name="Email support" second="For anything private: we aim to reply within two business days" href={`mailto:${SUPPORT_EMAIL}`} chevron />
          </ListCard>
          {ADDRESS}
          {yourData}
        </div>
        {questions}
      </div>
      {asking ? (
        <Suspense fallback={null}>
          <Ask open onClose={() => setAsking(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}
