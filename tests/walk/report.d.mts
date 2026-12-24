import type { PageReport } from './walker';

export function reportOf(pages: PageReport[], walked?: string): string;
export function missingPages(pages: PageReport[], wanted: number): string[];
