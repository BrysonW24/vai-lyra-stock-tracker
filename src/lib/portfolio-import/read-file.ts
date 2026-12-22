import { parseBrokerFiles, splitCsv, type BrokerFile, type ParseResult, type Source } from './parse';
import { PdfError } from './pdf-layout';
import { readWorkbook, WorkbookError } from './workbook';

/** The cells of one file, or why it cannot be opened. A read that fails part way throws, as the file itself does. */
async function sourcesOf(file: File): Promise<Source[] | string> {
  if (/\.(xls|numbers)$/i.test(file.name)) return 'Lyra reads CSV, Excel (.xlsx) and PDF files, so export one of those instead.';
  const isPdf = /\.pdf$/i.test(file.name);
  if (!isPdf && !/\.xlsx$/i.test(file.name)) return [{ lines: splitCsv(await file.text()) }];
  const buffer = await file.arrayBuffer();
  try {
    return isPdf ? await (await import('./pdf')).readPdf(buffer) : await readWorkbook(buffer);
  } catch (error) {
    if (error instanceof WorkbookError || error instanceof PdfError) return error.message;
    throw error;
  }
}

/** The chosen files, opened on this device, or the first one that cannot be. */
export async function openBrokerFiles(files: File[]): Promise<BrokerFile[] | { error: string; file: string }> {
  const opened: BrokerFile[] = [];
  for (const file of files) {
    const sources = await sourcesOf(file);
    if (typeof sources === 'string') return { error: sources, file: file.name };
    opened.push({ name: file.name, sources });
  }
  return opened;
}

/** What the chosen files hold together. */
export async function readBrokerFiles(files: File[]): Promise<ParseResult> {
  const opened = await openBrokerFiles(files);
  return Array.isArray(opened) ? parseBrokerFiles(opened) : { ok: false, ...opened };
}
