import { HowLyraWorks } from '@/components/HowLyraWorks';
import { PageHeader } from '@/components/ScreenKitForms';

export const metadata = { title: 'How Lyra Works' };

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader title="How Lyra Works" />
      <HowLyraWorks />
    </>
  );
}
