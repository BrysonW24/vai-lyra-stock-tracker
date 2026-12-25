export const ERROR_SCREENS: ReadonlyArray<{ words: string; reason: string }>;
export const BOUNDARY_LOG: string;
export function pageFault(page: { status: number | undefined; text: string; logged?: string[] }): string | null;
