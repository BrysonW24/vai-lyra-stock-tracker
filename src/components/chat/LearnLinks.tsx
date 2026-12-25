import { GraduationCap } from 'lucide-react';
import { NextSteps } from '@/components/ScreenKitCards';
import { learnLinksFor } from '@/lib/ai/learn-links';

/** Under an answer: the lesson or topic in Learn that the question touches. At most two, and nothing when none fits. */
export function LearnLinks({ question }: { question: string | null | undefined }) {
  const links = learnLinksFor(question);
  if (links.length === 0) return null;
  return <NextSteps label="Learn" steps={links.map((link) => ({ kind: 'go' as const, label: `Learn: ${link.title}`, href: link.href, icon: GraduationCap }))} />;
}
