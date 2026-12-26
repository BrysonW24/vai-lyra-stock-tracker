import Link from 'next/link';
import type { ReactNode } from 'react';
import { PageHeader, StepHeader } from '@/components/ScreenKitForms';

/**
 * One of the joining screens (join-in-five-v3.html): the bar across the top, then the words, the picture and the
 * buttons down a phone. A laptop has the words and buttons on the left and the picture on the right.
 */
export function JoinLayout({ step, of, onSkip, title, sub, onBack, backHref, notice, error, picture, laptopOnly = false, children }: {
  step: number;
  of: number;
  onSkip?: () => void;
  title: string;
  sub?: ReactNode;
  onBack?: () => void;
  backHref?: string;
  notice?: ReactNode;
  error?: ReactNode;
  picture?: ReactNode;
  /** A phone has no room for this picture, so only a laptop shows it. */
  laptopOnly?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="grid w-full min-w-0 gap-[12px]">
      {notice}
      <StepHeader step={step} of={of} onSkip={onSkip} />
      <div className="grid min-w-0 gap-[12px] lg:grid-cols-[2fr_3fr] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-[16px]">
        <div className="grid min-w-0 gap-[8px]">
          <PageHeader title={title} sub={sub} onBack={onBack} backHref={backHref} />
          {error}
        </div>
        {picture ? <div className={`min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 ${laptopOnly ? 'hidden lg:block' : ''}`}>{picture}</div> : null}
        {children ? <div className="grid min-w-0 gap-[12px]">{children}</div> : null}
      </div>
    </div>
  );
}

/** The one small line under the buttons. Support opens for anyone: a page behind the setup gate would send them back here. */
export function HowItWorks({ says }: { says: string }) {
  return (
    <p className="text-xs text-ink-3">
      {says} · <Link href="/support" className="inline-flex min-h-11 items-center text-blue-info">How it works</Link>
    </p>
  );
}
