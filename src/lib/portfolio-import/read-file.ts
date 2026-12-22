import { parseBrokerCsv, parseBrokerWorkbook, type ParseResult } from './parse';
import { readWorkbook, WorkbookError } from './workbook';

/** What the chosen file holds, read on this device. A read that fails part way throws, as the file itself does. */
export async function readBrokerFile(file: File): Promise<ParseResult> {
  if (/\.(xls|numbers|pdf)$/i.test(file.name)) {
    return { ok: false, error: 'Lyra reads CSV and Excel (.xlsx) files, so export one of those instead.' };
  }
  if (!/\.xlsx$/i.test(file.name)) return parseBrokerCsv(await file.text());
  const buffer = await file.arrayBuffer();
  try {
    return parseBrokerWorkbook(await readWorkbook(buffer));
  } catch (error) {
    if (error instanceof WorkbookError) return { ok: false, error: error.message };
    throw error;
  }
}
