import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { TopicView } from '@/components/education/EducationHub';
import { getDashboardData } from '@/lib/data';
import { getModule, topicExample, topicNames } from '@/lib/education';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const topic = getModule((await params).id);
  return { title: topic ? topicNames(topic.title).short : 'Topic not found' };
}

/** One topic (learn-topic.html): its idea first, the blocks as rows, and a live example the latest scan holds. */
export default async function TopicPage({ params }: Props) {
  const topic = getModule((await params).id);
  if (!topic) notFound();
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl pb-28 xl:pb-6">
        <TopicView module={topic} example={topicExample(topic.id, data.signals, data.mode === 'demo')} sample={data.mode === 'demo'} />
      </div>
    </AppShell>
  );
}
