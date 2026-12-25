"use client";

import { useEffect, useState } from "react";
import { PicturePair, ThemePicture } from "@/components/account/PicturePair";
import { getStoredTheme, setTheme, type Theme } from "@/lib/theme";

/**
 * The Theme choice on Account > Appearance, as two small pictures: Light, then Dark. Lyra is light until a
 * reader chooses otherwise. Reads the stored theme on mount (the no-FOUC script already applied it to
 * <html>), and writes both localStorage (`lyra-theme`) and the <html> attribute on change. Neither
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
    <PicturePair
      label="Theme"
      value={theme}
      onChange={choose}
      options={[
        { value: "light", label: "Light", picture: <ThemePicture theme="light" /> },
        { value: "dark", label: "Dark", picture: <ThemePicture theme="dark" /> },
      ]}
    />
  );
}
