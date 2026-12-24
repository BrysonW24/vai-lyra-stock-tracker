import { Notice } from '@/components/ScreenKit';
import { takenOutLine, type TakenOut } from '@/lib/feedback/personal';

/**
 * Under a post that is about to be public: what Lyra took out of it, and what it could not check. Nothing
 * is drawn when nothing was taken out and the reader's own tickers were read.
 */
export function TakenOutNotice({ takenOut, unchecked, signedOut = false }: {
  takenOut: TakenOut;
  /** The reader's own tickers could not be read. */
  unchecked: boolean;
  /** Because their sign-in is no longer there, so checking again would not help. */
  signedOut?: boolean;
}) {
  const line = takenOutLine(takenOut);
  return (
    <>
      {line ? <Notice headline={line} lines={['The post shows where each one was.']} /> : null}
      {unchecked ? (
        <Notice kind="caution" headline="Lyra could not check for tickers you hold or watch." lines={[signedOut ? 'Sign in again before you post.' : 'Lyra will check again before it posts.']} />
      ) : null}
    </>
  );
}
