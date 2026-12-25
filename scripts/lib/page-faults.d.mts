export const ERROR_SCREENS: ReadonlyArray<{ words: string; reason: string }>;
export const BOUNDARY_LOG: string;
export const WELCOME: string;
export function landingFault(page: { reader: string; asked: string; landed: string }): string | null;
export function pageFault(page: { status: number | undefined; text: string; main?: string | null; logged?: string[] }): string | null;
