import { Database, Palette } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlainRow } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { SettingsPanel } from "@/components/SettingsPanel";
import { ScanSettings } from "@/components/settings/ScanSettings";
import { getDashboardData } from "@/lib/data";
import { env } from "@/lib/env";
import { readScanLines } from "@/lib/watch-lines";

/** The site with accounts calls this page Settings; Solo keeps the Scan list. */
const accounts = Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export const metadata = { title: accounts ? "Settings" : "Scan list" };

/**
 * With an account, the names Lyra scans with their prices, then the other settings (learn-settings-v3.html).
 * On Solo, the names it has daily prices for and where your data lives (account-scan-list-v3.html).
 */
export default async function SettingsPage() {
  const data = await getDashboardData();

  if (data.mode === "supabase") {
    return (
      <AppShell data={data}>
        <div className="pb-28 xl:pb-6">
          <PageHeader backHref="/account/advanced" title="Settings" sub="What Lyra scans" />
          {/* Not waited for: the list is drawn at once and the lines join it. */}
          <ScanSettings data={data} lines={readScanLines(data)} readAt={new Date().toISOString()} />
        </div>
      </AppShell>
    );
  }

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
