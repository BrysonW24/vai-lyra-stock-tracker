/**
 * Who would answer this reader when they bring no key of their own - worked out in the browser,
 * from what GET /api/ai/status reports and the provider they have selected in settings.
 *
 * It exists so the UI can say truthfully, BEFORE anything is sent, where a question will go: the
 * chat sheet shows the free-model disclosure (and, without an account, the "Include my portfolio"
 * choice) only when the free pool is the one that answers. It must therefore agree with the
 * resolver that actually decides (resolveAiCredentials, src/lib/ai/credentials.ts) case for case -
 * including the one a per-deployment flag gets wrong: the house holds a key for ONE provider, the
 * reader has selected the other, and the free pool answers instead. A parity test pins the two
 * together.
 */
export interface AiStatusFacts {
  /** A session exists. Absent or false for a signed-out or no-account caller. */
  authenticated?: boolean;
  /** The free pool of open models is on for this deployment. */
  freeAvailable?: boolean;
  /** This signed-in reader is entitled to the house key (every signed-in account is). */
  aiIncluded?: boolean;
  /** The house holds an OpenAI key / a Google key. Reported to signed-in callers only. */
  hostedOpenAi?: boolean;
  sharedGoogle?: boolean;
  /** The server answers open-first: the free pool leads even for a reader entitled to the house key. */
  openFirst?: boolean;
}

export type Answerer = 'hosted' | 'free' | 'none';

export function whoAnswers(status: AiStatusFacts | null | undefined, provider: string | null | undefined): Answerer {
  if (!status) return 'none';
  const houseHoldsProvider = (provider === 'openai' && status.hostedOpenAi === true) || (provider === 'google' && status.sharedGoogle === true);
  const openFirst = status.openFirst === true && status.freeAvailable === true;
  if (status.authenticated === true && status.aiIncluded === true && houseHoldsProvider && !openFirst) return 'hosted';
  return status.freeAvailable === true ? 'free' : 'none';
}

/** What the reader saved on /account/ai, as far as it decides who answers them. */
export interface SavedChoice {
  mode?: string;
  provider?: string;
  apiKey?: string;
}

/** Whether Ask sends the reader's own key. In `free` mode it never does, even when a key is saved. */
export const usesOwnKey = (choice: SavedChoice | null | undefined): boolean => choice?.mode !== 'free' && Boolean(choice?.apiKey?.trim());

/**
 * The whole rule for one reader, with their saved choice: Ask and the AI page both call this, so the page
 * cannot say one thing while Ask does another. `own` needs no status, since the key goes with the question.
 * In `free` mode only the free pool answers: never the reader's key, and never the house's.
 */
export function whoAnswersReader(status: AiStatusFacts | null | undefined, choice: SavedChoice | null | undefined): Answerer | 'own' {
  if (usesOwnKey(choice)) return 'own';
  if (choice?.mode === 'free') return status?.freeAvailable === true ? 'free' : 'none';
  return whoAnswers(status, choice?.provider);
}

/** The key sheet on /account/ai: /account/ai#own-key opens it. */
export const OWN_KEY_ID = 'own-key';
