import { PageHeader } from "@/components/ScreenKitForms";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ShortNavToggle } from "@/components/simple/ShortNavToggle";
import { ViewModeToggle } from "@/components/simple/ViewModeToggle";
import type { ViewMode } from "@/lib/view-mode";

const card = "terminal-panel rounded-panel px-[16px] pb-[16px] pt-[12px]";
const cardTitle = "mb-[8px] text-body font-[650] text-ink";

/**
 * Three choices, each a small picture of what it gives (account-appearance-v3.html): Theme (Light, Dark),
 * View (Simple, Full) and the Short menu switch.
 * Each control writes what it always has: `lyra-theme` in this browser, and the view and short-menu
 * cookies, so nobody's choice resets when it moves here from /settings.
 */
export function AppearanceSettings({
  viewMode,
  shortNav,
}: {
  viewMode: ViewMode;
  shortNav: boolean;
}) {
  return (
    <div className="mx-auto max-w-xl space-y-[12px] xl:max-w-[1160px]">
      <PageHeader backHref="/account" title="Appearance" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-3 xl:items-start xl:gap-[16px]">
        <section aria-labelledby="appearance-theme" className={card}>
          <h2 id="appearance-theme" className={cardTitle}>
            Theme
          </h2>
          <ThemeToggle />
        </section>
        <section aria-labelledby="appearance-view" className={card}>
          <h2 id="appearance-view" className={cardTitle}>
            View
          </h2>
          <ViewModeToggle mode={viewMode} hint={false} pictures />
        </section>
        <section
          aria-label="Short menu"
          className="terminal-panel rounded-panel px-4"
        >
          <ul>
            <ShortNavToggle on={shortNav} />
          </ul>
        </section>
      </div>
      {/* As drawn: the line alone. It names where the choice is kept, and no page explains it further,
          so it carries no link (the kit's source line always draws one). */}
      <p className="text-xs leading-relaxed text-ink-3">Remembered on this device.</p>
    </div>
  );
}
