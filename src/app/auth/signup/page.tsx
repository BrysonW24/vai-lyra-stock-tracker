import { AuthForm } from '@/components/auth/AuthForm';

export const metadata = { title: 'Create account' };

export default function SignupPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-ground px-4">
      <AuthForm mode="signup" />
    </main>
  );
}
