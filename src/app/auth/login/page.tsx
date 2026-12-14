import { AuthForm } from '@/components/auth/AuthForm';

export const metadata = { title: 'Sign in' };

// Human wording for /auth/callback failure codes - a failed confirmation link used to
// bounce silently to /welcome with no explanation at all. A headline, then further lines.
const CALLBACK_ERRORS: Record<string, string[]> = {
  confirm_failed: ['That link did not work.', 'It may have expired or been used.', 'Sign in with your PIN, or sign up again.'],
  missing_code: ['That link was incomplete.', 'Open the newest email and tap the button again.'],
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-[100dvh] flex-col bg-ground px-4 sm:justify-center">
      <AuthForm mode="login" linkProblem={error ? CALLBACK_ERRORS[error] : undefined} />
    </main>
  );
}
