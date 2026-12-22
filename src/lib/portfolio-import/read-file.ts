import { parseBrokerFiles, splitCsv, type ParseResult, type Source } from './parse';
import { readWorkbook, WorkbookError } from './workbook';

/** The cells of one file, or why it cannot be opened. A read that fails part way throws, as the file itself does. */
async function sourcesOf(file: File): Promise<Source[] | string> {
  if (/\.(xls|numbers|pdf)$/i.test(file.name)) return 'Lyra reads CSV and Excel (.xlsx) files, so export one of those instead.';
  if (!/\.xlsx$/i.test(file.name)) return [{ lines: splitCsv(await file.text()) }];
  const buffer = await file.arrayBuffer();
  try {
    return await readWorkbook(buffer);
  } catch (error) {
    if (error instanceof WorkbookError) return error.message;
    throw error;
  }
}

/** What the chosen files hold together, read on this device. */
export async function readBrokerFiles(files: File[]): Promise<ParseResult> {
  const read: { name: string; sources: Source[] }[] = [];
  for (const file of files) {
    const sources = await sourcesOf(file);
    if (typeof sources === 'string') return { ok: false, error: sources, file: file.name };
    read.push({ name: file.name, sources });
  }
  return parseBrokerFiles(read);
}
