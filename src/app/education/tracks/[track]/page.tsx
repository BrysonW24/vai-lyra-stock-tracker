import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { TrackLessons } from '@/components/education/LearnProgressViews';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { getModule, getModuleHref, topicNames } from '@/lib/education';
import { namedTrack } from '@/lib/lessons';

type Props = { params: Promise<{ track: string }> };

export async function generateMetadata({ params }: Props) {
  const track = namedTrack((await params).track);
  return { title: track ? track.title : 'Track not found' };
}

/** One track open (learn-home.html): its name and Back, then `TrackLessons`, with the topic pages its lessons lead to. */
export default async function TrackPage({ params }: Props) {
  const track = namedTrack((await params).track);
  if (!track) notFound();
  const data = await getDashboardData();
  const topics = [...new Set(track.lessons.flatMap((lesson) => lesson.topic ?? []))].flatMap((id) => {
    const topic = getModule(id);
    return topic ? [{ label: topicNames(topic.title).short, href: getModuleHref(topic.id) }] : [];
  });
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title={track.title} backHref="/education" />
        <TrackLessons track={track} topics={topics} />
      </div>
    </AppShell>
  );
}
