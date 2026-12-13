/**
 * Langfuse labels that ride along with a model call without changing anybody's signature: the one
 * door (src/lib/ai/model.ts) and the circle chat set them around a call, and the gateway reads them
 * for every provider that call asks. Labels only: there is no slot here for a prompt or an answer.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface TraceLabels {
  /** The product surface, usually the PromptSpec feature: chat, explain_signal, circle_chat. */
  component?: string;
  /** `<component>.<step>`; defaults to `<component>.answer`. */
  name?: string;
  /** Every provider asked for one answer shares this id, so the fall-through and its score sit in one trace. */
  traceId?: string | null;
  promptVersion?: string | null;
}

const store = new AsyncLocalStorage<TraceLabels>();

/** Run `work` with these labels on every model call it makes. Never changes what `work` returns or throws. */
export function withTraceLabels<T>(labels: TraceLabels, work: () => T): T {
  return store.run(labels, work);
}

/** The labels of the call in progress, or none. */
export function currentTraceLabels(): TraceLabels | undefined {
  return store.getStore();
}
