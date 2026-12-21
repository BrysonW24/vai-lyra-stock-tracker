/**
 * The issues a reader raised from the feedback box, as "Your feedback" lists them. Shared by the server
 * and the browser, so an account's list and a device's list are the same shape and join into one.
 */
import type { FeedbackType } from './issue';

/** What is kept when an issue is posted: on the account, or on this device. Never the full words. */
export interface RaisedIssue {
  number: number;
  /** The link as GitHub gave it. It keeps working after the repository is renamed. */
  url: string;
  kind: FeedbackType;
  /** The first words, without the "Idea:" tag. */
  title: string;
  /** When GitHub opened it, by GitHub's clock (ISO). */
  at: string;
}

/**
 * Where an issue stands. `not_planned` is closed without being done. `missing` means GitHub has no issue at
 * that number: it was deleted, or it moved and its link still works. `unread` means its state is not known just now: it must be shown as no state at
 * all, never as open or closed.
 */
export type IssueState = 'open' | 'closed' | 'not_planned' | 'missing' | 'unread';

/** What GitHub said about a number, and when that issue was opened. */
export interface StateRead {
  state: Exclude<IssueState, 'unread'>;
  at: string | null;
}

export interface RaisedRow extends RaisedIssue {
  state: IssueState;
}

/** What GET /api/feedback/mine answers. */
export interface MineAnswer {
  ok: true;
  /** The account's own issues. Empty for a guest, on Solo and until migration 123 is applied. */
  raised: RaisedIssue[];
  states: Record<number, StateRead>;
  /** When GitHub was read (ISO). Null when it was not, so no state is shown. */
  readAt: string | null;
}

/** The newest this many are kept on a device and listed from an account. */
export const RAISED_LIMIT = 50;

const URL_RE = /^https:\/\/github\.com\/[\w.-]{1,60}\/[\w.-]{1,100}\/issues\/(\d{1,9})$/;

/** A link to one GitHub issue, and nothing else. */
export const isIssueUrl = (url: unknown): url is string => typeof url === 'string' && URL_RE.test(url);

/** A kept row, checked before it is shown as a link. Null when it is not one of ours. */
export function asRaised(input: unknown): RaisedIssue | null {
  if (!input || typeof input !== 'object') return null;
  const { number, url, kind, title, at } = input as Partial<Record<keyof RaisedIssue, unknown>>;
  if (typeof url !== 'string' || URL_RE.exec(url)?.[1] !== String(number)) return null;
  if (kind !== 'idea' && kind !== 'bug' && kind !== 'other') return null;
  if (typeof title !== 'string' || !title || typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
  return { number: Number(number), url, kind, title, at };
}

/** The account's list and this device's as one: each issue once, newest first. */
export function joinRaised(...lists: ReadonlyArray<readonly RaisedIssue[]>): RaisedIssue[] {
  const byUrl = new Map(lists.flat().map((issue) => [issue.url, issue] as const));
  return [...byUrl.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * Each issue with its state. A number means nothing in another repository, so what GitHub says
 * counts only when GitHub's issue was opened at the very moment this one was.
 */
export function withStates(raised: readonly RaisedIssue[], states: Readonly<Record<number, StateRead>>): RaisedRow[] {
  return raised.map((issue) => {
    const read = states[issue.number];
    const same = read?.state === 'missing' || (typeof read?.at === 'string' && Date.parse(read.at) === Date.parse(issue.at));
    return { ...issue, state: read && same ? read.state : 'unread' };
  });
}

/** Whole issue numbers only, each once, no more than an account's list and a device's put together. */
export function issueNumbers(input: readonly unknown[]): number[] {
  return [...new Set(input.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0 && n < 1e9))].slice(0, RAISED_LIMIT * 2);
}
