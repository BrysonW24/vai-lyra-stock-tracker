import { notFound } from 'next/navigation';
import { Frame } from '@/components/ai-system/Frame';
import { JobDetail } from '@/components/ai-system/Jobs';
import { MODELS_AT } from '@/components/ai-system/groups';
import { COMING_JOBS } from '@/lib/ai/system-map/limits';
import { jobsNow, partsNow } from '@/lib/ai/system-map/now';

export const metadata = { title: 'Which model does this job' };
export const dynamic = 'force-dynamic';

export default async function JobPage({ params }: { params: Promise<{ job: string }> }) {
  const { job: id } = await params;
  const { app, night } = jobsNow();
  const job = [...app, ...night, ...COMING_JOBS].find((one) => one.id === id);
  if (!job) notFound();
  return (
    <Frame narrow title={job.name} sub="The models" backHref={MODELS_AT}>
      <JobDetail job={job} models={partsNow().find((group) => group.id === 'models')!} />
    </Frame>
  );
}
