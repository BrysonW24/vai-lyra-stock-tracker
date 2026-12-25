import { ForgotPinForm } from '@/components/auth/ForgotPinForm';

export const metadata = { title: 'Forgot your PIN' };

export default function ForgotPinPage() {
  return (
    <main className="flex min-h-[100dvh] flex-col bg-ground px-4 sm:justify-center">
      <ForgotPinForm />
    </main>
  );
}
