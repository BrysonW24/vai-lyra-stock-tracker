import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Action, ListCard, PlainRow, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { getTrack, lessonHref } from '@/lib/lessons';

type Props = { params: Promise<{ track: string }> };

export async function generateMetadata({ params }: Props) {
  const track = getTrack((await params).track);
  return { title: track ? track.title : 'Track not found' };
}

/** One track open (learn-home.html): what it is for, its lessons in order, and the way into the first. */
export default async function TrackPage({ params }: Props) {
  const track = getTrack((await params).track);
  if (!track) notFound();
  const data = await getDashboardData();
  const count = track.lessons.length;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title={track.title} sub={`Track · ${count} ${count === 1 ? 'lesson' : 'lessons'}`} backHref="/education" />
        <p className="text-sub text-ink-2">{track.about}</p>
        <ListCard label="Lessons">
          {track.lessons.map((lesson, index) => (
            <PlainRow key={lesson.title} name={`${index + 1}. ${lesson.title}`} second={`About ${lesson.minutes} minutes`} href={lessonHref(track.id, index + 1)} chevron />
          ))}
        </ListCard>
        <Action block href={lessonHref(track.id, 1)}>
          Start lesson 1
        </Action>
        <SourceLine words="Lessons teach how to think; Lyra never says buy or sell." />
      </div>
    </AppShell>
  );
}
