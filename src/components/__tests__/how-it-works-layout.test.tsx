// @vitest-environment jsdom
/**
 * How Lyra works, as account-how-it-works.html draws it (17 Dec): the rule as the headline, then one
 * row per section, all closed on arrival and one open at a time, each with a few short lines and its
 * full text one tap further. Every section of the page as it was keeps its row, in the same order.
 * A link to #pipeline, #score or #watchlist-portfolio opens its row (Lyra-comms review, 17 Dec).
 */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HowLyraWorks } from "@/components/HowLyraWorks";
import HowItWorksPage from "@/app/account/how-it-works/page";
import { HOW_IT_WORKS_ANCHOR } from "@/lib/how-it-works-links";

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const TITLES = [
  "Where the data goes",
  "How the score is built",
  "What gets sent",
  "Why trust the ranking",
  "The scout",
  "What AI may do",
  "Your goal",
  "Your watchlist and portfolio",
  "Import from a broker",
  "Check a trade first",
  "Plan a trade",
  "Insider trades",
  "Small company research",
];

/** What a row shows once open, leaving out what sits behind its More detail. */
const shown = (row: HTMLDetailsElement) => {
  const body = row
    .querySelector(":scope > div")!
    .cloneNode(true) as HTMLElement;
  body.querySelectorAll("details").forEach((more) => more.remove());
  return body.textContent ?? "";
};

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
    expect(rule.textContent).toContain("AI explains.");
    expect(rule.textContent).not.toContain("only");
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
  });

  it("says what Your goal does today, and tags only the plain-words part Planned", () => {
    const { container } = render(<HowLyraWorks />);
    const goal = sections(container)[6];
    expect(goal.querySelector("summary")?.textContent).not.toContain("Planned");
    expect(shown(goal)).toContain(
      "set a target amount and see your pace on Home",
    );
    const planned = within(goal).getByText("Planned");
    expect(planned.parentElement?.textContent).toContain(
      "Tell Lyra your goal in plain words.",
    );
  });

  it("says the alert floor and cap are defaults", () => {
    const { container } = render(<HowLyraWorks />);
    const sent = shown(sections(container)[2]);
    expect(sent).toContain("Below relevance 40 is dropped, by default.");
    expect(sent).toContain("At most 6 alerts an hour, by default.");
  });

  it.each(Object.values(HOW_IT_WORKS_ANCHOR))(
    "opens the row #%s points at, on arrival",
    (id) => {
      window.history.replaceState(null, "", `/account/how-it-works#${id}`);
      const { container } = render(<HowLyraWorks feedback />);
      const open = sections(container).filter((row) => row.open);
      expect(open).toHaveLength(1);
      expect(open[0].querySelector(`#${id}`)).toBeTruthy();
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    },
  );

  it("opens nothing, and does not throw, for a malformed hash", () => {
    window.history.replaceState(null, "", "/account/how-it-works#%");
    const { container } = render(<HowLyraWorks />);
    expect(sections(container).some((row) => row.open)).toBe(false);
    expect(screen.getByRole("region", { name: "The rule" })).toBeTruthy();
  });

  it("opens the row when the hash changes on the page", () => {
    const { container } = render(<HowLyraWorks />);
    expect(sections(container).some((row) => row.open)).toBe(false);
    act(() => {
      window.history.replaceState(null, "", "/account/how-it-works#score");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(sections(container)[1].open).toBe(true);
  });

  it("shows how often scores update where the Watchlist link lands, not behind More detail", () => {
    const { container } = render(<HowLyraWorks />);
    const pipeline = shown(sections(container)[0]);
    expect(pipeline).toContain("The scan runs about twice an hour.");
    expect(pipeline).toContain(
      "On Solo, scores are recomputed from daily prices.",
    );
  });

  it("keeps the fixed-rules sentence under More detail", () => {
    const { container } = render(<HowLyraWorks />);
    const pipeline = sections(container)[0];
    expect(pipeline.textContent).toContain(
      "Lyra uses fixed rules to score and rank stocks and choose which alerts to send.",
    );
    expect(shown(pipeline)).not.toContain("fixed rules");
  });

  it("keeps the places other screens link to, with the full text one tap further", () => {
    // With feedback on: its section is first, and drawn only where feedback becomes a GitHub issue.
    const { container } = render(<HowLyraWorks feedback />);
    for (const id of Object.values(HOW_IT_WORKS_ANCHOR))
      expect(container.querySelector(`#${id}`)).toBeTruthy();
    const sent = sections(container)[3];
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

  it("says how to import from a broker: where it is, what it reads, and what leaves the device", () => {
    const { container } = render(<HowLyraWorks />);
    const text = shown(container.querySelector<HTMLDetailsElement>(`details:has(> #${HOW_IT_WORKS_ANCHOR.brokerImport})`)!);
    expect(text).toContain("On Portfolio, choose Add holding, then Import from a broker.");
    expect(text).toContain("CommSec, Stake and Interactive Brokers");
    // CommSec first, in full: the same steps the import screen gives.
    const steps = within(container).getByRole("list", { name: "Getting your file from CommSec" });
    expect(within(steps).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Open Trade, Manage Orders, then Confirmations",
      "Tick Buy and Sell, and set From to before your first trade",
      "Press Search, then Download CSV",
    ]);
    expect(text).toContain("Your file is read on this device and is never uploaded.");
    expect(text).toContain("When you press Save in an account, the names you tick are sent, with their sales in this file.");
  });

  it("says what the check before a trade shows, and that it logs nothing", () => {
    const { container } = render(<HowLyraWorks />);
    const text = shown(container.querySelector<HTMLDetailsElement>(`details:has(> #${HOW_IT_WORKS_ANCHOR.tradeCheck})`)!);
    expect(text).toContain("On Portfolio, open Check a trade first.");
    // True for a buy only (trade-check.ts: overLimit needs side "buy"), so the help says a buy.
    expect(text).toContain("When a buy would take one name over your size limit, it says so.");
    expect(text).toContain("the maximum position size you chose in setup, or 20% of your holdings if you chose none.");
    expect(text).not.toContain("Over 20% in one name, it says so.");
    expect(text).toContain("the date your shares reach 12 months");
    expect(text).toContain("The check logs nothing and places no order.");
  });
});
