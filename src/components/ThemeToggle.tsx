"use client";

import { useEffect, useState } from "react";
import { Chips } from "@/components/ScreenKitForms";
import { getStoredTheme, setTheme, type Theme } from "@/lib/theme";

/**
 * The Theme choice on Account > Appearance, as the kit's chips: Light, then Dark. Lyra is light until a
 * reader chooses otherwise. Reads the stored theme on mount (the no-FOUC script already applied it to
 * <html>), and writes both localStorage (`lyra-theme`) and the <html> attribute on change. Neither chip
 * is pressed until the saved theme is read, so a reader who saved Dark never sees Light pressed first.
 */
export function ThemeToggle() {
  const [theme, setThemeState] = useState<Theme | null>(null);

  useEffect(() => {
    setThemeState(getStoredTheme());
  }, []);

  function choose(next: Theme) {
    setThemeState(next);
    setTheme(next);
  }

  return (
    <Chips
      label="Theme"
      even
      value={theme}
      onChange={choose}
      options={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ]}
    />
  );
}
