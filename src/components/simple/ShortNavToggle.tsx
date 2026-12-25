"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BriefcaseBusiness, House, LayoutGrid, Sparkles, Star, TrendingUp, type LucideIcon } from "lucide-react";
import { ICON } from "@/components/ScreenKit";
import { SwitchRow } from "@/components/ScreenKitForms";
import { SHORT_NAV_COOKIE, VIEW_MODE_MAX_AGE } from "@/lib/view-mode";

/** Simple view's own bar on a phone, in its order, then the same bar cut short (AppShellClient draws both). */
const BAR: Record<"usual" | "short", LucideIcon[]> = {
  usual: [House, Star, BriefcaseBusiness, TrendingUp, Sparkles, LayoutGrid],
  short: [House, BriefcaseBusiness, Star, Sparkles, LayoutGrid],
};

/**
 * The "Short menu" setting on Account > Appearance: one switch row over a picture of the bar it gives. Off until the reader turns it on.
 * The choice is the same cookie the server reads to draw the bottom bar.
 */
export function ShortNavToggle({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useState(on);

  function set(next: boolean) {
    setChecked(next);
    document.cookie = `${SHORT_NAV_COOKIE}=${next ? "1" : "0"}; path=/; max-age=${VIEW_MODE_MAX_AGE}; SameSite=Lax`;
    startTransition(() => router.refresh());
  }

  return (
    <>
      <SwitchRow
        name="Short menu"
        second="Fewer tabs at the bottom, in Simple view"
        checked={checked}
        onChange={set}
        disabled={pending}
      />
      <li aria-hidden data-bar-picture className="mb-[12px] flex min-h-[44px] items-center justify-around rounded-control bg-well text-ink-2">
        {BAR[checked ? "short" : "usual"].map((Icon, place) => (
          <Icon key={place} size={ICON.body} strokeWidth={ICON.stroke} />
        ))}
      </li>
    </>
  );
}
