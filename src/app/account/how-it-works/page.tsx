import { HowLyraWorks } from "@/components/HowLyraWorks";
import { PageHeader } from "@/components/ScreenKitForms";

// Sentence case, as account-how-it-works.html titles it and the Advanced row already names it.
export const metadata = { title: "How Lyra works" };

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader backHref="/account" title="How Lyra works" />
      <HowLyraWorks />
    </>
  );
}
