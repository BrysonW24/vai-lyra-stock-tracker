/**
 * Whose words each thing a model is given holds. Every model call labels every input it renders
 * into its prompt, and the type makes it so: an input without a label fails the type check
 * (the same rule as the Vivacity SaaS, with Lyra's four kinds).
 *
 * - reader: what the person using Lyra typed or supplied, their own book included;
 * - outlet: text a news source or another third party wrote;
 * - engine: what Lyra's deterministic code computed;
 * - ours:   text Lyra's authors wrote - instructions, curated docs, curated evidence.
 */
export type Whose = 'reader' | 'outlet' | 'engine' | 'ours';

export type Labels<Input> = { readonly [Field in keyof Required<Input>]: Whose };
