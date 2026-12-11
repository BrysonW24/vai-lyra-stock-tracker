/**
 * Touch sizes (board row 597). On a coarse pointer (a phone, a tablet) a control's own box reaches
 * 44px; a mouse keeps the dense size. min-* rather than h-/w-, so a `sm:h-9` beside it never wins.
 * Written as literal class strings so Tailwind's content scan generates them.
 */
export const TAP = '[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

/**
 * A link inside a sentence: on touch it grows to a 44px box with transparent padding that the
 * negative margin gives back, so the line it sits in does not move.
 */
export const TAP_INLINE =
  '[@media(pointer:coarse)]:inline-block [@media(pointer:coarse)]:min-w-11 [@media(pointer:coarse)]:py-[calc((44px-1lh)/2)] [@media(pointer:coarse)]:-my-[calc((44px-1lh)/2)]';
