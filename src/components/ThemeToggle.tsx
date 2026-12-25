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
  // True when the choice shows now and this browser did not keep it for the next visit.
  const [notKept, setNotKept] = useState(false);

  useEffect(() => {
    setThemeState(getStoredTheme());
  }, []);

  function choose(next: Theme) {
    setThemeState(next);
    setTheme(next);
    // Read back: a browser that refuses to keep anything still shows the choice, for this visit only.
    setNotKept(getStoredTheme() !== next);
  }

  return (
    <>
    <PicturePair
      label="Theme"
      value={theme}
      onChange={choose}
      options={[
        { value: "light", label: "Light", picture: <ThemePicture theme="light" /> },
        { value: "dark", label: "Dark", picture: <ThemePicture theme="dark" /> },
      ]}
    />
    {notKept ? (
      <div role="status" className="mt-[8px] text-small text-ink-2">
        <p>This browser did not keep your choice.</p>
        <p>It lasts for this visit only.</p>
      </div>
    ) : null}
    </>
  );
}
