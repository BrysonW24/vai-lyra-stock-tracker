"use client";

import { useEffect } from "react";

/**
 * Opens the How Lyra works row a link points at (#pipeline, #score, #watchlist-portfolio, #plan) and scrolls
 * to it, on arrival and whenever the hash changes. Browsers that open a closed details element for a
 * fragment do it unevenly (Safari may not), so the page does not rely on them. Renders nothing.
 */
export function HowItWorksHashOpener({ group }: { group: string }) {
  useEffect(() => {
    const openTarget = () => {
      let id: string;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return; // A malformed hash ("#%") opens nothing, and never takes the page down.
      }
      if (!id) return;
      const target = document.getElementById(id);
      const row = target?.closest(`details[name="${group}"]`);
      if (!target || !(row instanceof HTMLDetailsElement)) return;
      row.open = true;
      target.scrollIntoView({ block: "start" });
    };
    openTarget();
    window.addEventListener("hashchange", openTarget);
    return () => window.removeEventListener("hashchange", openTarget);
  }, [group]);
  return null;
}
