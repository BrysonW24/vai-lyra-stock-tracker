/**
 * AI-settings copy that depends on whether a HOSTED AI key actually exists on this deployment -
 * NOT on whether Supabase is configured.
 *
 * A deployment can have full accounts, DB, cloud sync and notifications (Supabase set) and yet
 * have no hosted AI key: there, AI is bring-your-own-key only, and the UI must say so rather than
 * promise a hosted model that isn't there. resolveAiCredentials() already enforces this at runtime
 * (it only ever hands out a hosted key that exists); this keeps the words honest to match.
 *
 * `hostedAvailable` is the same signal the chat uses: GET /api/ai/status -> hostedAvailable
 * (= a hosted OpenAI key or a shared Google key is configured server-side).
 *
 * `freeAnswers` (v0.140.0) is true when the free pool of open models is what answers THIS reader
 * with no key of their own (GET /api/ai/status -> answersFrom === 'free'): everyone except an
 * entitled signed-in reader, who still gets the hosted model first. When it is true, that is what
 * the copy must say first - whatever else is configured.
 */
export interface AiHostingCopy {
  /** Section-header subtitle for the AI settings page. */
  headerSubtitle: string;
  /** Panel subtitle above the model picker. */
  panelSubtitle: string;
  /** Label on the OpenAI optgroup in the model picker. */
  openaiOptgroupLabel: string;
  /** Label on the OpenAI option in the model picker. */
  openaiOptionLabel: string;
  /** Note under the key box when the OpenAI entry is selected and no hosted key comes with it. */
  openaiKeyNote: string;
}

export function aiHostingCopy(hostedAvailable: boolean, freeAnswers = false): AiHostingCopy {
  if (freeAnswers) {
    return {
      headerSubtitle:
        'Lyra answers with a free open-source model - nothing to set up. A key of your own is optional - add one below only to use a model of your choice.',
      panelSubtitle:
        'Free by default: an open-source model hosted by Cloudflare or Groq, with a daily allowance shared by everyone. Your own key, if you add one, has no such limit, and it is saved only in this browser and sent with each question.',
      openaiOptgroupLabel: 'Free by default',
      openaiOptionLabel: 'Free open model (or your OpenAI key)',
      openaiKeyNote:
        'The key is optional. Leave it empty and the free open model answers; paste an OpenAI key only if you want that model instead. It is saved only in this browser and sent with each question.',
    };
  }
  if (hostedAvailable) {
    return {
      headerSubtitle:
        'Choose the model that powers Lyra explanations - the hosted beta by default, or bring your own key.',
      panelSubtitle: 'Hosted OpenAI beta by default. Optional BYOK when you want control.',
      openaiOptgroupLabel: 'Hosted beta',
      openaiOptionLabel: 'OpenAI GPT-5.5',
      openaiKeyNote: "Hosted beta uses Lyra's server-side OpenAI key when available. Add your own key here only if you want to override it; browser keys are never stored on Lyra's servers.",
    };
  }
  return {
    headerSubtitle:
      'No hosted model on this deployment - choose a provider and add your own key to switch AI on. It is saved only in this browser and sent with each question.',
    panelSubtitle: 'Bring your own provider key to switch AI on. It is saved only in this browser and sent with each question.',
    openaiOptgroupLabel: 'Your own key',
    openaiOptionLabel: 'OpenAI GPT-5.5 (BYOK)',
    openaiKeyNote:
      'No hosted key here - paste your own OpenAI key to turn AI on. It is saved only in this browser and sent with each question.',
  };
}
