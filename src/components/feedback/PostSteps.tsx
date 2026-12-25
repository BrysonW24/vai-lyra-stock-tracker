/**
 * The three things GitHub can say about a post, as feedback-v3.html draws them: three short bars over three
 * words. `done` is how many are behind it (0 for the empty page, which only explains them) and the last one
 * done is the step it is at, in bold ink. Nothing here says a post is being worked on: Lyra does not know that.
 */
export function PostSteps({ steps, done }: { steps: readonly [string, string, string]; done: 0 | 1 | 2 | 3 }) {
  return (
    <div data-post-steps>
      <div aria-hidden className="flex items-center gap-[8px]">
        {steps.map((step, at) => (
          <span key={step} data-on={at < done || undefined} className={`h-[4px] flex-1 rounded-full ${at < done ? 'bg-blue' : 'bg-well'}`} />
        ))}
      </div>
      <ol className="mt-[8px] grid grid-cols-3 text-small text-ink-3">
        {steps.map((step, at) => (
          <li key={step} aria-current={at === done - 1 ? 'step' : undefined} className={`min-w-0 break-words ${at === done - 1 ? 'font-bold text-ink' : ''}`}>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}
