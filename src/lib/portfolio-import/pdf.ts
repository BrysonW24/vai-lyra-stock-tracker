import { getDocument, GlobalWorkerOptions, PasswordException } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PdfError, sourcesOnPages, type Word } from './pdf-layout';
import type { Source } from './parse';

const MAX_PAGES = 60;

// Node finds its own copy; a browser needs the address the build gives this file.
if (!globalThis.process?.versions?.node) {
  GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
}

/** Reads the words of a PDF on this device. Loaded only when a reader chooses one, as the reader is large. */
export async function readPdf(data: ArrayBuffer): Promise<Source[]> {
  // Only the words are wanted, so nothing is drawn and no font is added to the page.
  const task = getDocument({ data: new Uint8Array(data), disableFontFace: true, useSystemFonts: false, useWasm: false, verbosity: 0 });
  try {
    const file = await task.promise;
    if (file.numPages > MAX_PAGES) throw new PdfError('That PDF is too long, so export a shorter date range.');
    const pages: Word[][] = [];
    for (let number = 1; number <= file.numPages; number += 1) {
      const { items } = await (await file.getPage(number)).getTextContent();
      pages.push(items.flatMap((item) => ('str' in item
        ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height || Math.abs(item.transform[3]) }]
        : [])));
    }
    return sourcesOnPages(pages);
  } catch (error) {
    if (error instanceof PdfError) throw error;
    if (error instanceof PasswordException) throw new PdfError('That PDF has a password, so save a copy without one or export CSV or Excel instead.');
    throw new PdfError('That PDF is damaged or is not really a PDF, so download it again.');
  } finally {
    await task.destroy();
  }
}
