import { DualLauncher } from '@/components/DualLauncher';
import { VisualShowcase } from '@/components/visual/VisualShowcase';

export const metadata = { title: 'Visual library' };

export default function VisualLibraryPage() {
  return (
    <>
      <VisualShowcase />
      {/* This page is drawn outside the app's own frame, which is what opens Ask: without it the example rows that ask did nothing. */}
      <DualLauncher floating={false} />
    </>
  );
}
