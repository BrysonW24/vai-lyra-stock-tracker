import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SourceLine } from '@/components/ScreenKit';
import { TrackLessons } from '@/components/education/LearnProgressViews';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { getTrack } from '@/lib/lessons';

type Props = { params: Promise<{ track: string }> };

export async function generateMetadata({ params }: Props) {
  const track = getTrack((await params).track);
  return { title: track ? track.title : 'Track not found' };
}

/** One track open (learn-home.html): what it is for, its lessons in order with Done and Next, and the way in. */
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
        <TrackLessons track={track} />
        <SourceLine words="Lessons teach how to think; Lyra never says buy or sell." />
      </div>
    </AppShell>
  );
}
