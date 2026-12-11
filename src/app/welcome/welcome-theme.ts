/**
 * Row 598: the welcome page is written in light-palette literals. In dark (the default, no
 * data-theme) each takes the matching token, so the page follows the theme instead of staying
 * light. Brand blue is lifted in dark, and the signal colours darkened in light (row 646). The page
 * renders this in a <style> tag of its own, so it ships only with /welcome.
 */
export const WELCOME_DARK_CSS = `
:root:not([data-theme='light']) .welcome-page.bg-\\[\\#F7F6F2\\] { background: var(--lyra-ground); }
:root:not([data-theme='light']) .welcome-page .text-\\[\\#0E1E3A\\],
:root:not([data-theme='light']) .welcome-page .text-\\[\\#0e1e3a\\],
:root:not([data-theme='light']) .welcome-page .text-\\[\\#3a4a63\\],
:root:not([data-theme='light']) .welcome-page.text-\\[\\#0E1E3A\\] { color: rgb(var(--lyra-ink-title-rgb) / 1); }
:root:not([data-theme='light']) .welcome-page .text-\\[\\#5A6B82\\],
:root:not([data-theme='light']) .welcome-page .text-\\[\\#5A6772\\] { color: rgb(var(--lyra-ink-2-rgb) / 1); }
:root:not([data-theme='light']) .welcome-page .bg-white,
:root:not([data-theme='light']) .welcome-page .bg-white\\/90,
:root:not([data-theme='light']) .welcome-page .bg-white\\/85,
:root:not([data-theme='light']) .welcome-page .bg-white\\/75,
:root:not([data-theme='light']) .welcome-page .bg-white\\/70,
:root:not([data-theme='light']) .welcome-page .bg-white\\/65,
:root:not([data-theme='light']) .welcome-page .bg-white\\/60,
:root:not([data-theme='light']) .welcome-page .bg-white\\/55,
:root:not([data-theme='light']) .welcome-page .bg-\\[\\#eaf1ff\\],
:root:not([data-theme='light']) .welcome-page .bg-\\[\\#e7f6ef\\],
:root:not([data-theme='light']) .welcome-page .bg-\\[\\#fdf3e4\\],
:root:not([data-theme='light']) .welcome-page .bg-\\[\\#F5E9D2\\]\\/80 { background-color: rgb(var(--lyra-panel-deep-rgb) / 0.85); }
:root:not([data-theme='light']) .welcome-page .border-white\\/80,
:root:not([data-theme='light']) .welcome-page .border-white\\/70,
:root:not([data-theme='light']) .welcome-page .border-black\\/5,
:root:not([data-theme='light']) .welcome-page .border-\\[\\#0E1E3A\\]\\/10,
:root:not([data-theme='light']) .welcome-page .border-\\[\\#cdddff\\],
:root:not([data-theme='light']) .welcome-page .border-\\[\\#c3e8d5\\],
:root:not([data-theme='light']) .welcome-page .border-\\[\\#f2d4ae\\] { border-color: rgb(var(--lyra-line-rgb) / 1); }
/* Row 646: brand-blue words were 3.9:1 on the dark ground; this blue is 7.4:1. */
:root:not([data-theme='light']) .welcome-page .text-\\[\\#1E63FF\\] { color: #6B9BFF; }
/* Row 646: in light the example figures were 2.8:1 (green) and 3.6:1 (red) at 12-13px; these are 4.6:1 or better on cream and their tints. */
:root[data-theme='light'] .welcome-page .text-\\[\\#1FA971\\] { color: #137A4A; }
:root[data-theme='light'] .welcome-page .text-\\[\\#E5484D\\] { color: #C62828; }
/* Row 646: the rest of the 4.5:1 sweep (status badges, the Illustrative chip). */
:root:not([data-theme='light']) .welcome-page .text-\\[\\#b45a1d\\] { color: #F0A066; }
:root:not([data-theme='light']) .welcome-page .text-\\[\\#8A6420\\] { color: #E0B86A; }
:root[data-theme='light'] .welcome-page .text-\\[\\#189a66\\] { color: #137A4A; }
:root[data-theme='light'] .welcome-page .text-\\[\\#b45a1d\\] { color: #9A4A12; }
:root[data-theme='light'] .welcome-page .text-\\[\\#8A6420\\] { color: #6E4F14; }
/* Brand blue reads 4.1:1 on the light tinted panels; this shade is 5.5:1 or better on all of them. */
:root[data-theme='light'] .welcome-page .text-\\[\\#1E63FF\\] { color: #1650D0; }
`;
