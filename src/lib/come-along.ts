/**
 * What creating an account brings with it (look-around-v3.html, frame 7): the holdings and watched names a
 * visitor kept on this device while looking around. Null when the device keeps neither, so nothing is promised.
 */
export function comeAlongWords(holdings: number, names: number): { headline: string; line: string } | null {
  if (holdings < 1 && names < 1) return null;
  const moved = holdings + names === 1 ? 'It moves to your account when you sign in.' : 'They move to your account when you sign in.';
  if (holdings < 1) {
    return { headline: names === 1 ? 'The name you watch comes along' : `The ${names} names you watch come along`, line: moved };
  }
  const headline = holdings === 1 ? 'Your holding comes along' : `Your ${holdings} holdings come along`;
  if (names < 1) return { headline, line: moved };
  return { headline, line: `${names === 1 ? 'So does the name you watch.' : `So do the ${names} names you watch.`} They move to your account when you sign in.` };
}
