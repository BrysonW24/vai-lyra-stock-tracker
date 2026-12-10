/**
 * Row 619: /subscribe is written in light-palette literals, so in dark (the default, no data-theme)
 * it stayed one light panel. In dark each literal takes the matching theme token; in light nothing
 * here applies and the page is as written. Brand blue text and the brown warning text are lifted to
 * the info blue and the accent, which read at AA on the dark ground (#1E63FF was 3.9:1). The CTA
 * gradient and the white-on-blue chips read on both, so they are left alone. Same approach as the
 * welcome page (row 598); the page renders this in a <style> tag of its own.
 */
const D = ":root:not([data-theme='light']) .subscribe-page";

export const SUBSCRIBE_DARK_CSS = `
${D}.bg-\\[\\#F7F6F2\\] { background: var(--lyra-ground); }
${D}.text-\\[\\#0E1E3A\\],
${D} .text-\\[\\#0E1E3A\\] { color: rgb(var(--lyra-ink-title-rgb) / 1); }
${D} .text-\\[\\#5A6B82\\],
${D} .placeholder\\:text-\\[\\#5A6B82\\]::placeholder { color: rgb(var(--lyra-ink-2-rgb) / 1); }
${D} .text-\\[\\#1E63FF\\] { color: rgb(var(--lyra-blue-info-rgb) / 1); }
${D} .text-\\[\\#8a5a10\\] { color: rgb(var(--lyra-accent-rgb) / 1); }
${D} .bg-white\\/80,
${D} .bg-white\\/70,
${D} .bg-white\\/60,
${D} .bg-white\\/50 { background-color: rgb(var(--lyra-panel-deep-rgb) / 0.85); }
${D} .border-white\\/70,
${D} .border-\\[\\#0E1E3A\\]\\/10,
${D} .border-\\[\\#0E1E3A\\]\\/15 { border-color: rgb(var(--lyra-line-rgb) / 1); }
${D} .via-white { opacity: 0.15; }
`;
