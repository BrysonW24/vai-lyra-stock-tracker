/**
 * When the words on the privacy page last changed. Change `updated` and `fingerprint` together, only
 * when the policy text changes - the page's test fails until the fingerprint matches the words.
 */
/** The one "Last updated" date the privacy page, the terms and the support page all show. */
export const LEGAL_UPDATED = '17 December 2026';

export const POLICY = {
  updated: LEGAL_UPDATED,
  fingerprint: '13b80a1ff8425346',
};
