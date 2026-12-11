import { HowLyraWorks } from '@/components/HowLyraWorks';
import { PageHeading } from '@/components/PageHeading';

export const metadata = { title: 'How Lyra Works' };

export default function HowItWorksPage() {
  return (
    <>
      <PageHeading>How Lyra Works</PageHeading>
      <HowLyraWorks />
    </>
  );
}
