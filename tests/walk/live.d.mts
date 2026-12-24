type Commit = { sha: string; waiting: boolean; version: () => string; walks: () => boolean };

export function choose(commits: Commit[], live: string | null): { sha: string; counts: boolean; why: string };
