import { Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';

/** Above the last good answer when the newest did not load: what is old, the day it runs to, and Try again. */
export function LastGood({ headline, day }: { headline: string; /** Already in words: "Thu 24 Dec". */ day: string }) {
  return (
    <>
      <Notice kind="caution" headline={headline} lines={[`These are the last ones read, to ${day}.`]} />
      <TryAgain />
    </>
  );
}
