import { isClosing } from '@/lib/device-owner';
import type { FeedbackType } from '@/lib/feedback/issue';

type Draft = { type: FeedbackType; message: string };
const EMPTY: Draft = { type: 'idea', message: '' };

/**
 * What a reader has typed in the feedback sheet and not sent. Every page has a sheet of its own, and a reader
 * writing up a bug may close one to look at the screen again, so the words are kept outside it. In memory
 * only: they go when Lyra is closed or reloaded, and nothing is stored on the device.
 */
let draft: Draft = EMPTY;

export const readDraft = (): Draft => draft;
export const keepDraft = (next: Draft): void => {
  if (!isClosing()) draft = next;
};
export const forgetDraft = (): void => {
  draft = EMPTY;
};
