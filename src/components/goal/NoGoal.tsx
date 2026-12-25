import { Plus } from 'lucide-react';
import { Action, EmptyState } from '@/components/ScreenKit';

export function NoGoalYet({ line = 'Set a goal to see the growth it needs', button = 'Set a goal', href = '/goal/set', quiet = false }: { line?: string; button?: string; href?: string; /** Another button on the page already holds the gradient. */ quiet?: boolean }) {
  return <EmptyState icon={Plus} line={line} action={<Action href={href} quiet={quiet}>{button}</Action>} />;
}

/** A goal belongs to an account: Solo keeps none, and the sample is nobody's. */
export function NoAccountGoal({ solo }: { solo: boolean }) {
  return (
    <section className="terminal-panel rounded-panel">
      {solo ? <NoGoalYet line="Solo keeps no goal." button="Back to Home" href="/" quiet /> : <NoGoalYet line="Sign in to set a goal" button="Sign in" href="/auth/login" />}
    </section>
  );
}
