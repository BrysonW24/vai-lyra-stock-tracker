import { Frame } from '@/components/ai-system/Frame';
import { Jobs, ModelKey } from '@/components/ai-system/Jobs';
import { MAP } from '@/components/ai-system/groups';
import { kitLabelClass } from '@/components/ScreenKit';
import { COMING_JOBS } from '@/lib/ai/system-map/limits';
import { jobsNow, partsNow } from '@/lib/ai/system-map/now';

export const metadata = { title: 'Which model does which job' };
export const dynamic = 'force-dynamic';

export default function ModelsPage() {
  const { app, night, free, all } = jobsNow();
  const models = partsNow().find((group) => group.id === 'models')!;
  return (
    <Frame title="The models" sub="Which one does which job" backHref={MAP}>
      <section aria-label="Jobs on free, open models" className="terminal-panel grid gap-[4px] rounded-panel p-[16px]">
        <h2 className={kitLabelClass}>Jobs on free, open models</h2>
        <p className="text-title text-ink-2"><b className="text-figure font-bold leading-none tracking-[-0.02em] tabular-nums text-ink">{free}</b> of {all}</p>
        <p className="text-xs text-ink-3">If you add your own key, your model answers you instead.</p>
      </section>
      <ModelKey models={models} ids={[...new Set([...app, ...night].flatMap((job) => job.order))]} />
      <Jobs label="In the app" jobs={app} models={models} />
      <Jobs label="On a schedule" jobs={night} models={models} />
      <Jobs label="Not built yet" jobs={COMING_JOBS} models={models} />
    </Frame>
  );
}
