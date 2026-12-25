// @vitest-environment jsdom
/**
 * Account > Appearance, as account-appearance-v3.html draws it: Theme, View and Short menu, one
 * control each, with a small picture of what each choice gives. The controls moved from /settings and write exactly what they wrote there, so nobody's
 * choice resets: `lyra-theme` in this browser, and the view and short-menu cookies. /settings keeps the
 * scan list, data and rules, with a row to Appearance first.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceSettings } from "@/components/account/AppearanceSettings";
import { THEME_KEY } from "@/lib/theme";
import { SHORT_NAV_COOKIE, VIEW_MODE_COOKIE } from "@/lib/view-mode";
import { installMemoryStorage } from "../../../../tests/setup/memory-storage";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  usePathname: () => "/settings",
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const clearCookie = (name: string) => {
  document.cookie = `${name}=; path=/; max-age=0`;
};

beforeEach(() => {
  installMemoryStorage();
  refresh.mockClear();
});
afterEach(() => {
  cleanup();
  clearCookie(VIEW_MODE_COOKIE);
  clearCookie(SHORT_NAV_COOKIE);
  document.documentElement.removeAttribute("data-theme");
});

describe("Account > Appearance", () => {
  it("draws the three choices, one control each, with Light chosen until the reader picks Dark", async () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Appearance" }),
    ).toBeTruthy();
    const theme = screen.getByRole("group", { name: "Theme" });
    expect(
      within(theme)
        .getByRole("button", { name: "Light" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    const view = screen.getByRole("group", { name: "View" });
    expect(
      within(view)
        .getByRole("button", { name: "Simple" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("switch", { name: "Short menu" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(screen.getByText(/Remembered on this device\./)).toBeTruthy();
  });

  it("says a theme this browser did not keep lasts for this visit only, and nothing when it is kept", async () => {
    const working = window.localStorage;
    let refuses = true;
    const storage = {
      ...working,
      getItem: working.getItem,
      setItem: (key: string, value: string) => {
        if (refuses) throw new Error("refused");
        working.setItem(key, value);
      },
    };
    Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const theme = screen.getByRole("region", { name: "Theme" });
    fireEvent.click(await within(theme).findByRole("button", { name: "Dark" }));
    expect(within(theme).getByRole("status").textContent).toBe("This browser did not keep your choice.It lasts for this visit only.");
    expect(working.getItem(THEME_KEY)).toBeNull();
    refuses = false;
    fireEvent.click(within(theme).getByRole("button", { name: "Dark" }));
    expect(within(theme).queryByRole("status")).toBeNull();
    expect(working.getItem(THEME_KEY)).toBe("dark");
  });

  it("ends on the one line with no link, so the only way out is Back", () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(screen.getByText("Remembered on this device.").textContent).toBe("Remembered on this device.");
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/account"]);
  });

  it("keeps a reader who chose Dark on Dark, and writes the same lyra-theme key", async () => {
    window.localStorage.setItem(THEME_KEY, "dark");
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const theme = screen.getByRole("group", { name: "Theme" });
    expect(
      await within(theme).findByRole("button", { name: "Dark", pressed: true }),
    ).toBeTruthy();
    fireEvent.click(within(theme).getByRole("button", { name: "Light" }));
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("writes the same view and short-menu cookies the server reads", () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    fireEvent.click(
      within(screen.getByRole("group", { name: "View" })).getByRole("button", {
        name: "Full",
      }),
    );
    expect(document.cookie).toContain(`${VIEW_MODE_COOKIE}=full`);
    fireEvent.click(screen.getByRole("switch", { name: "Short menu" }));
    expect(document.cookie).toContain(`${SHORT_NAV_COOKIE}=1`);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("presses Dark, and not Light, for a reader who saved Dark", () => {
    window.localStorage.setItem(THEME_KEY, "dark");
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const theme = screen.getByRole("group", { name: "Theme" });
    const pressed = (name: string) =>
      within(theme).getByRole("button", { name }).getAttribute("aria-pressed");
    expect(pressed("Dark")).toBe("true");
    expect(pressed("Light")).toBe("false");
  });

  it("draws Light light and Dark dark, whichever theme the page is in", () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    /** How bright a colour is in a theme's picture, 0 to 255. */
    const bright = (theme: "light" | "dark", name: string) => {
      const picture = document.querySelector<HTMLElement>(`[data-theme-picture="${theme}"]`)!;
      const parts = picture.style.getPropertyValue(name).split(" ").map(Number);
      expect(parts, `${theme} ${name}`).toHaveLength(3);
      return parts.reduce((sum, part) => sum + part, 0) / 3;
    };
    for (const pressing of ["Light", "Dark"]) {
      fireEvent.click(screen.getByRole("button", { name: pressing }));
      // Dark words on a light page, then light words on a dark one: neither picture follows the page.
      for (const surface of ["--lyra-ground-rgb", "--lyra-panel-rgb"]) {
        expect(bright("light", surface)).toBeGreaterThan(bright("light", "--lyra-ink-rgb") + 150);
        expect(bright("dark", surface)).toBeLessThan(bright("dark", "--lyra-ink-rgb") - 150);
      }
    }
  });

  it("shows the bar the switch gives: six marks, then five once it is on", () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const marks = () => document.querySelectorAll("[data-bar-picture] svg").length;
    expect(marks()).toBe(6);
    fireEvent.click(screen.getByRole("switch", { name: "Short menu" }));
    expect(marks()).toBe(5);
  });

  it("says Short menu works in Simple view", () => {
    render(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(
      screen.getByRole("switch", { name: "Short menu" }).closest("li")
        ?.textContent,
    ).toContain("Fewer tabs at the bottom, in Simple view");
  });

  it("reads the saved view and short menu from the page", async () => {
    render(<AppearanceSettings viewMode="full" shortNav />);
    expect(
      within(screen.getByRole("group", { name: "View" }))
        .getByRole("button", { name: "Full" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("switch", { name: "Short menu" })
        .getAttribute("aria-checked"),
    ).toBe("true");
  });
});

describe("the ways in", () => {
  it("/settings is the Scan list, with a way back, and rows to Appearance and Stored data", async () => {
    const page = await import("@/app/settings/page");
    render(<>{await page.default()}</>);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Scan list",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back" }).getAttribute("href")).toBe("/account/advanced");
    const more = screen.getByRole("region", { name: "More settings" });
    const rows = within(more).getAllByRole("link");
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      "/account/appearance",
      "/data",
    ]);
    expect(screen.queryByRole("group", { name: "Theme" })).toBeNull();
    // Strategy rules is reached from Advanced (its own screen), not from here.
    expect(within(more).queryByRole("link", { name: /Strategy rules/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Strategy rules" })).toBeNull();
  });
});
