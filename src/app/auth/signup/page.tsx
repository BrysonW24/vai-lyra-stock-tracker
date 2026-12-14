import { AuthForm } from '@/components/auth/AuthForm';

export const metadata = { title: 'Create account' };

export default function SignupPage() {
  return (
    <main className="flex min-h-[100dvh] flex-col bg-ground px-4 sm:justify-center">
      <AuthForm mode="signup" />
    </main>
  );
}
