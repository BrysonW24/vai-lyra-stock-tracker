import { GITHUB_URL } from './landing-facts';
import { GLASS, INK, QUIET } from './landing-style';

/** GitHub's own mark. Decoration: the link around it names itself. */
export function GitHubMark({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="currentColor" aria-hidden="true" className="shrink-0">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.33.66.07-.52.28-.87.5-1.07-1.77-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.19c0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/** The header's GitHub link: the mark alone in a 44px tap, named for a screen reader. */
export function GitHubHeaderLink() {
  return (
    <a href={GITHUB_URL} target="_blank" rel="noreferrer" aria-label="Lyra on GitHub" className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-[10px] ${INK}`}>
      <GitHubMark />
    </a>
  );
}

/** "Built in the open": one bar that is a link to the code. */
export function BuiltInTheOpen() {
  return (
    <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={`${GLASS} mb-2 flex items-center gap-[10px] py-[10px] pl-[14px] pr-[10px] lg:gap-[14px] lg:py-3 lg:pl-5 lg:pr-[14px] ${INK}`}>
      <span className="lg:hidden"><GitHubMark size={24} /></span>
      <span className="hidden lg:block"><GitHubMark size={30} /></span>
      <b className="flex-1 text-[16px] font-bold tracking-[-0.01em] lg:text-[18px]">Built in the open</b>
      <span className={QUIET}>See the code</span>
    </a>
  );
}
