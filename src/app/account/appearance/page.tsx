import { cookies } from "next/headers";
import { AppearanceSettings } from "@/components/account/AppearanceSettings";
import {
  parseShortNav,
  parseViewMode,
  SHORT_NAV_COOKIE,
  VIEW_MODE_COOKIE,
} from "@/lib/view-mode";

export const metadata = { title: "Appearance" };

/**
 * Account > Appearance, as account-appearance.html draws it: Theme, View and Short menu. The view and
 * menu choices are cookies the server reads, so the page reads them here; the theme lives in this
 * browser and the control reads it once mounted. The account layout draws the way back to Account.
 */
export default async function AppearancePage() {
  const jar = await cookies();
  return (
    <AppearanceSettings
      viewMode={parseViewMode(jar.get(VIEW_MODE_COOKIE)?.value)}
      shortNav={parseShortNav(jar.get(SHORT_NAV_COOKIE)?.value)}
    />
  );
}
