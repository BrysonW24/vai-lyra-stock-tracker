"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SwitchRow } from "@/components/ScreenKitForms";
import { SHORT_NAV_COOKIE, VIEW_MODE_MAX_AGE } from "@/lib/view-mode";

/**
 * The "Short menu" setting on Account > Appearance: one switch row. Off until the reader turns it on.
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
    <SwitchRow
      name="Short menu"
      second="Fewer tabs at the bottom, in Simple view"
      checked={checked}
      onChange={set}
      disabled={pending}
    />
  );
}
