import { AccountSettings } from '@/components/AccountSettings';
import { PlainRow } from '@/components/ScreenKit';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';

export const metadata = { title: 'Advanced' };

export default function AdvancedPage() {
  return (
    <div className="space-y-2.5">
      <AccountSettings section="advanced" />
      <nav aria-label="More settings" className="terminal-panel rounded-panel px-4">
        <ul>
          <PlainRow name="Scan list and strategy rules" value="" href="/settings" />
          <PlainRow name="How Lyra works" value="" href="/account/how-it-works" />
          <PlainRow name="Change my setup" value="" href={CHANGE_SETUP_HREF} />
          <PlainRow name="What's new" value="" href="/whats-new" />
        </ul>
      </nav>
    </div>
  );
}
