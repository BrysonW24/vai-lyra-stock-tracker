import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { LessonPlayer } from '@/components/education/LessonPlayer';
import { getDashboardData } from '@/lib/data';
import { namedLesson } from '@/lib/lessons';

type Props = { params: Promise<{ track: string; n: string }> };

/** The lesson the address names, with its track, or nothing when there is no such lesson. */
async function named(params: Props['params']) {
  const { track, n } = await params;
  return namedLesson(track, n);
}

export async function generateMetadata({ params }: Props) {
  const found = await named(params);
  return { title: found ? found.lesson.title : 'Lesson not found' };
}

/** One lesson (learn-lesson.html): its cards, one question, then the win. */
export default async function LessonPage({ params }: Props) {
  const found = await named(params);
  if (!found) notFound();
  const { track, lesson, n } = found;
  const following = track.lessons[n];
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl pb-28 xl:pb-6">
        <LessonPlayer
          trackId={track.id}
          trackTitle={track.title}
          trackLength={track.lessons.length}
          n={n}
          lesson={lesson}
          next={following ? { n: n + 1, title: following.title } : null}
        />
      </div>
    </AppShell>
  );
}
