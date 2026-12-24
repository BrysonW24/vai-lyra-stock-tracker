import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SourceLine } from '@/components/ScreenKit';
import { getDashboardData } from '@/lib/data';
import { RULES } from './groups';

/**
 * A page of "How Lyra's AI works", inside the app's own frame. Public: someone with no account gets the
 * frame without the signed-in controls, as on Updates and What's New. `narrow` is a list or one part.
 */
export async function Frame({ title, sub, backHref, beside, narrow = false, children }: { title: string; sub: string; backHref: string; beside?: ReactNode; narrow?: boolean; children: ReactNode }) {
  const data = await getDashboardData();
  return (
    <AppShell data={data} publicPage>
      <div className={`mx-auto flex flex-col gap-[12px] pb-28 xl:pb-6 ${narrow ? 'max-w-xl' : 'max-w-[1032px]'}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-[24px] gap-y-[8px]">
          <PageHeader title={title} sub={sub} backHref={backHref} />
          {beside}
        </div>
        {children}
        <SourceLine words="A check compares this list with the app's code on every change." href={RULES} linkLabel="Rules and checks" />
      </div>
    </AppShell>
  );
}
