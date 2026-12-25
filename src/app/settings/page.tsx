import { Database, Palette } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlainRow } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { SettingsPanel } from "@/components/SettingsPanel";
import { getDashboardData } from "@/lib/data";

export const metadata = { title: "Scan list" };

/**
 * The names Lyra scans, where your data lives and the strategy rules. Theme, view and the short menu
 * moved to Account > Appearance (account-appearance.html); the first row here goes there, so a reader
 * who came for them still finds them in one tap.
 */
export default async function SettingsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="pb-28 xl:pb-6">
        <PageHeader backHref="/account/advanced" title="Scan list" />
        <SettingsPanel
          data={data}
          navigation={
            <>
              <PlainRow name="Appearance" href="/account/appearance" icon={Palette} chevron />
              {/* Off the Explore menu, so it is reached from here. */}
              <PlainRow name="Stored data" href="/data" icon={Database} chevron />
            </>
          }
        />
      </div>
    </AppShell>
  );
}
