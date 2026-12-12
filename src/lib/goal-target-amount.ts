const MAX_GOAL_TARGET = 1e12;
const DECIMAL_AMOUNT = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;

export const GOAL_TARGET_ERROR = 'Enter an amount from 0.01 to 1,000,000,000,000 with up to two decimal places.';

export function parseGoalTarget(draft: string): number | undefined {
  const text = draft.trim();
  if (!DECIMAL_AMOUNT.test(text)) return undefined;
  const amount = Number(text);
  return amount > 0 && amount <= MAX_GOAL_TARGET ? amount : undefined;
}
