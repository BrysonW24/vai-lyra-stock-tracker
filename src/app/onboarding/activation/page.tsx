import { redirect } from 'next/navigation';

/**
 * /onboarding/activation used to play a six-slide tour. First run has been the setup questions
 * since #523 and nothing in the app links here any more, so the tour is retired (rows 467 and 470):
 * an old link or bookmark lands on setup instead. The tour's components stay for a later sweep.
 */
export default function ActivationPage(): never {
  redirect('/onboarding');
}
