import { kitLabelClass, SourceLine } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ShortNavToggle } from "@/components/simple/ShortNavToggle";
import { ViewModeToggle } from "@/components/simple/ViewModeToggle";
import type { ViewMode } from "@/lib/view-mode";

// As drawn: a caption 12px above the card's top, then the chips with 12px under them.
const card = "terminal-panel rounded-panel px-4 pb-[12px] pt-[12px]";
const cardTitle = `mb-[8px] ${kitLabelClass}`;

/**
 * Three choices, each one control: Theme (Light, Dark), View (Simple, Full) and the Short menu switch.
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
    <div className="mx-auto max-w-xl space-y-[12px]">
      <PageHeader backHref="/account" title="Appearance" />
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
        <ViewModeToggle mode={viewMode} hint={false} chips />
      </section>
      <section
        aria-label="Short menu"
        className="terminal-panel rounded-panel px-4"
      >
        <ul>
          <ShortNavToggle on={shortNav} />
        </ul>
      </section>
      <SourceLine words="Remembered on this device." />
    </div>
  );
}
