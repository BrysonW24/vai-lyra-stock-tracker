import { Database, Palette, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ListCard, PlainRow } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ScanCoverageLine } from "@/components/ScanCoverageLine";
import { getDashboardData } from "@/lib/data";

export const metadata = { title: "Scan list and strategy rules" };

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
        <PageHeader title="Scan list and strategy rules" />
        <ScanCoverageLine data={data} className="mb-3" />
        <SettingsPanel
          data={data}
          navigation={
            <ListCard label="More settings">
              <PlainRow
                name="Appearance"
                second="Theme, view and the short menu"
                href="/account/appearance"
                icon={Palette}
                chevron
              />
              <PlainRow
                name="Strategy rules"
                second="The eight fixed values behind the score"
                href="/settings/rules"
                icon={SlidersHorizontal}
                group="learn"
                chevron
              />
              {/* Off the Explore menu, so it is reached from here. */}
              <PlainRow
                name="Stored data"
                second="What Lyra keeps, as stored"
                href="/data"
                icon={Database}
                group="research"
                chevron
              />
            </ListCard>
          }
        />
      </div>
    </AppShell>
  );
}
