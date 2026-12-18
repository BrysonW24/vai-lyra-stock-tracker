import { Action, EmptyState, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';

/**
 * What anyone but the owner sees on the AI Ops pages: who may open it, a way to sign in when signed
 * out, and the public card on what the AI may and may not do. Nothing is read for them.
 */
export function OwnerOnly({ title, signedIn }: { title: string; signedIn: boolean }) {
  return (
    <main className="mx-auto max-w-xl space-y-3 p-4">
      <PageHeader title={title} sub="Owner only" />
      <div className="terminal-panel rounded-panel">
        <EmptyState
          line="Only the owner can open this page."
          second={signedIn ? undefined : 'Sign in with the owner account to see it.'}
          action={signedIn ? undefined : <Action href="/auth/login">Sign in</Action>}
        />
      </div>
      <SourceLine words="What the AI may and may not do is public." href="/transparency" />
    </main>
  );
}
