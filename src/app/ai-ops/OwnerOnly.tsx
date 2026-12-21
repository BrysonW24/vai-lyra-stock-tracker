import Link from 'next/link';
import { Lock } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Action, IconTile } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';

/**
 * What anyone but the owner sees on the AI Ops pages, as ai-ops-mockup.html's "Not the owner" frame
 * draws it: the lock, who may open it, a quiet Sign in when signed out, and the line to the public AI
 * system card. Nothing of AI Ops is read for them. Solo has no accounts, so there it offers no Sign in.
 */
export function OwnerOnly({ title, signedIn, solo = false }: { title: string; signedIn: boolean; solo?: boolean }) {
  return (
    <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
      <PageHeader title={title} sub="Owner only" />
      <div className="terminal-panel rounded-panel">
        {/* The render's .empty: 32px above and below, 12px between, everything centred. The kit's
            EmptyState draws no second line beside an icon, so it is drawn here (kit ask K5). */}
        <div className="grid justify-items-center gap-[12px] px-[16px] py-[32px] text-center">
          <IconTile icon={Lock} group="research" row />
          <p className="text-body font-semibold text-ink">Only the owner can open this page.</p>
          {solo ? (
            <p className="text-xs leading-relaxed text-ink-3">Solo has no accounts, so it cannot be opened here.</p>
          ) : signedIn ? null : (
            <>
              <p className="text-xs leading-relaxed text-ink-3">Sign in with the owner account to see it.</p>
              <Action quiet href="/auth/login">
                Sign in
              </Action>
            </>
          )}
        </div>
      </div>
      {/* The kit's source line, with the link named for where it goes, as drawn (kit ask K4). */}
      <p className="text-xs leading-relaxed text-ink-3">
        What the AI may and may not do is public:{' '}
        <Link
          href="/transparency"
          className="-my-[calc((44px-1lh)/2)] inline-block py-[calc((44px-1lh)/2)] text-blue-info underline underline-offset-2 hover:text-ink"
        >
          AI system card
        </Link>
      </p>
    </div>
  );
}

/** The owner-only screen in the app's frame, as the render draws it under the app bar. */
export async function ownerOnlyPage(title: string, signedIn: boolean) {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <OwnerOnly title={title} signedIn={signedIn} solo={data.mode === 'solo'} />
    </AppShell>
  );
}
