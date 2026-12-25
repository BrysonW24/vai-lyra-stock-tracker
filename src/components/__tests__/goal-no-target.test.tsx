// @vitest-environment jsdom
/**
 * The goal panel says why a target cannot be set (Lyra-comms, 17 Dec): a goal link must not land on a
 * panel with nothing to do. Signed out, a goal needs an account; on Solo, nothing keeps one.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/GoalTargetEditor", () => ({
  GoalTargetEditor: () => <button type="button">Set target</button>,
}));

import { GoalCockpit } from "@/components/GoalCockpit";
import { computeGoalProgress } from "@/lib/goal";

afterEach(cleanup);

const goal = computeGoalProgress({
  equity: 5000,
  investedBasis: 4000,
  cashAvailable: 0,
  currency: "USD",
});
const panel = (props: Partial<Parameters<typeof GoalCockpit>[0]>) =>
  render(<GoalCockpit goal={goal} actions={[]} {...props} />);
const why = () => document.querySelector("[data-no-target]");

describe("the goal panel, for a reader who cannot set a target", () => {
  it("asks a signed-out reader to sign in", () => {
    panel({ canSetTarget: false, noTarget: "signed-out" });
    expect(why()?.textContent).toContain("A goal needs an account.");
    expect(
      screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
    ).toBe("/auth/login");
    // The mark keeps a reader sent here by a link in place while the cards above load (HashLinkHistory).
    expect(document.querySelector("#goal[data-holds-place]")).not.toBeNull();
  });

  it("tells a Solo reader that Solo keeps no goal", () => {
    panel({ canSetTarget: false, noTarget: "solo" });
    expect(why()?.textContent).toBe("Solo keeps no goal.");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("shows the target control, and no reason, to a reader who can set one", () => {
    panel({ canSetTarget: true });
    expect(screen.getByRole("button", { name: "Set target" })).toBeTruthy();
    expect(why()).toBeNull();
  });
});
