// @vitest-environment jsdom
/**
 * "/?goal=1" asks Home for the goal panel (Lyra-comms, 17 Dec). The panel is off by default, so the
 * goal-pace action and the /goal reply on Telegram led nowhere. Asked for, it is drawn first for that
 * visit; the reader's own layout is not changed or saved, and their view is not switched. When the
 * panel cannot be read, Home says so instead of showing nothing.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandLayout } from "@/components/CommandLayout";
import { COMMAND_LAYOUT_KEY } from "@/lib/command-layout";
import { installMemoryStorage } from "../../../tests/setup/memory-storage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

const IDS = ["markets-tape", "book", "watching", "goal-cockpit"];
const sections = IDS.map((id) => ({ id, node: <p>{`widget ${id}`}</p> }));
const ASKED = { id: "goal-cockpit", missing: "Your goal could not load" };
const asked = () =>
  document.querySelector("[data-asked]")?.getAttribute("data-widget") ?? null;
const inGrid = () =>
  [...document.querySelectorAll("[data-home-widgets] > [data-widget]")].map(
    (cell) => cell.getAttribute("data-widget"),
  );

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe("Home, asked for the goal panel", () => {
  it("draws the goal panel first when the reader has it off, and saves nothing", () => {
    render(<CommandLayout sections={sections} asked={ASKED} />);
    expect(asked()).toBe("goal-cockpit");
    expect(inGrid()).not.toContain("goal-cockpit");
    expect(window.localStorage.getItem(COMMAND_LAYOUT_KEY)).toBeNull();
  });

  it("leaves Home as it was when nothing asks", () => {
    render(<CommandLayout sections={sections} />);
    expect(asked()).toBeNull();
    expect(document.body.textContent).not.toContain("widget goal-cockpit");
  });

  it("draws it once, in its own place, for a reader who already shows it", () => {
    window.localStorage.setItem(
      COMMAND_LAYOUT_KEY,
      JSON.stringify({ order: IDS, hidden: [], seen: IDS }),
    );
    render(<CommandLayout sections={sections} asked={ASKED} />);
    expect(asked()).toBeNull();
    expect(inGrid()).toContain("goal-cockpit");
    expect(
      document.body.textContent?.match(/widget goal-cockpit/g),
    ).toHaveLength(1);
  });

  it("says the goal could not load when its panel could not be read, rather than nothing", () => {
    render(
      <CommandLayout
        sections={[...sections.slice(0, 3), { id: "goal-cockpit", node: null }]}
        asked={ASKED}
      />,
    );
    expect(asked()).toBeNull();
    expect(
      document
        .querySelector("[data-asked-missing]")
        ?.textContent?.replace(/\s+/g, " "),
    ).toContain("Your goal could not load");
  });

  it("says nothing extra when nothing asks, even if the panel could not be read", () => {
    render(
      <CommandLayout
        sections={[...sections.slice(0, 3), { id: "goal-cockpit", node: null }]}
      />,
    );
    expect(document.querySelector("[data-asked-missing]")).toBeNull();
  });
});
