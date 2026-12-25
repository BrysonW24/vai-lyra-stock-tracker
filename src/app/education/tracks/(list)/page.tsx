import { AppShell } from '@/components/AppShell';
import { LessonsList } from '@/components/education/LessonsList';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Lessons' };

/**
 * Every lesson as a picture (learn-lessons-list-visual-d-v3.html), opened from Learn. It sits in a folder of its own so
 * that its loading and failed screens are not also shown for one track's page, which shares the address.
 */
export default async function LessonsPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-[12px] pb-28 xl:pb-6">
        <LessonsList />
      </div>
    </AppShell>
  );
}
