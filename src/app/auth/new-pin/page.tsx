import { cookies } from 'next/headers';
import { NewPinForm } from '@/components/auth/NewPinForm';
import { NEW_PIN_OPEN } from '@/lib/auth/pin-link';
import { getSessionUser } from '@/lib/supabase/server';

export const metadata = { title: 'Choose a new PIN' };
export const dynamic = 'force-dynamic';

/** Open only where the emailed link was opened in this browser and signed the reader in; otherwise it says the link did not work. */
export default async function NewPinPage() {
  const opened = (await cookies()).get(NEW_PIN_OPEN)?.value === '1';
  const user = opened ? await getSessionUser() : null;
  return (
    <main className="flex min-h-[100dvh] flex-col bg-ground px-4 sm:justify-center">
      <NewPinForm ready={Boolean(user)} />
    </main>
  );
}
