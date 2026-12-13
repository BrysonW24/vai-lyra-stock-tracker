/**
 * When the words on the privacy page last changed. Change `updated` and `fingerprint` together, only
 * when the policy text changes - the page's test fails until the fingerprint matches the words.
 */
/** The one "Last updated" date the privacy page, the terms and the support page all show. */
export const LEGAL_UPDATED = '11 December 2026';

export const POLICY = {
  updated: LEGAL_UPDATED,
  fingerprint: '4300d1b7ec6444e1',
};
