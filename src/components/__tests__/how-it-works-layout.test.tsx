// @vitest-environment jsdom
/**
 * How Lyra works, as account-how-it-works.html draws it (17 Dec): the rule as the headline, then one
 * row per section, all closed on arrival and one open at a time, each with a few short lines and its
 * full text one tap further. Every section of the page as it was keeps its row, in the same order.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HowLyraWorks } from "@/components/HowLyraWorks";
import HowItWorksPage from "@/app/account/how-it-works/page";
import { HOW_IT_WORKS_ANCHOR } from "@/lib/how-it-works-links";

afterEach(cleanup);

const TITLES = [
  "Where the data goes",
  "How the score is built",
  "What gets sent",
  "Why trust the ranking",
  "The scout",
  "What AI may do",
  "Your goal",
  "Your watchlist and portfolio",
  "Small company research",
];

const sections = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLDetailsElement>(
    'section[aria-label="Sections"] > details',
  ),
];

describe("How Lyra works", () => {
  it("leads with the rule, under the page title", () => {
    render(<HowItWorksPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: "How Lyra works" }),
    ).toBeTruthy();
    const rule = screen.getByRole("region", { name: "The rule" });
    expect(rule.textContent).toContain("The maths decides.");
    expect(rule.textContent).toContain("AI only explains.");
  });

  it("keeps every section as a row, in the same order, all closed and opening one at a time", () => {
    const { container } = render(<HowLyraWorks />);
    const rows = sections(container);
    expect(
      rows.map((row) => row.querySelector("summary span span")?.textContent),
    ).toEqual(TITLES);
    expect(rows.every((row) => !row.open)).toBe(true);
    // One shared name: the browser closes the open section when another opens.
    expect(new Set(rows.map((row) => row.getAttribute("name"))).size).toBe(1);
    expect(rows[6].querySelector("summary")?.textContent).toContain("Planned");
  });

  it("keeps the places other screens link to, with the full text one tap further", () => {
    const { container } = render(<HowLyraWorks />);
    for (const id of Object.values(HOW_IT_WORKS_ANCHOR))
      expect(container.querySelector(`#${id}`)).toBeTruthy();
    const sent = sections(container)[2];
    expect(within(sent).getByText("More detail")).toBeTruthy();
    expect(sent.textContent).toContain("held, never lost");
  });

  it("draws the five score parts with their caps", () => {
    render(<HowLyraWorks />);
    const parts = screen.getByRole("list", {
      name: "The five parts and their caps",
    });
    expect(
      within(parts)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["MACD30", "RSI25", "Price15", "Trend15", "Volume15"]);
  });

  it("opens the code-cited version in a new tab", () => {
    render(<HowLyraWorks />);
    const full = screen.getByRole("link", { name: "Read the full version" });
    expect(full.getAttribute("href")).toMatch(/HOW-LYRA-WORKS\.md$/);
    expect(full.getAttribute("target")).toBe("_blank");
  });
});
