import { redirect } from 'next/navigation';

/**
 * /today moved to Home (founder, 18 Dec): its "Needs you" facts, closest saved level and the
 * currency-not-set notice are cards on Home now. The address keeps working, so a saved or typed
 * /today lands on Home. lib/today.ts stays: Home's cards read it.
 */
export default function TodayPage(): never {
  redirect('/');
}
