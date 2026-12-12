// Browser only. Reads a PDF with pdf.js and keeps the Methods section (CLAUDE.md section 12, option b).
// The file itself never leaves the browser; only the Methods blocks will be sent, once the audit
// endpoint exists. pdf.js is loaded on demand, so it costs nothing until someone submits a PDF.
import { methodsFromText, pageText, PDF_LIMITS, wordCount, type MethodsBlock, type TextItem } from "./pdf-methods";

export type PdfExtraction = {
  pages: number;
  pagesRead: number;
  hasText: boolean;
  blocks: MethodsBlock[];
  words: number;
};

export class PdfError extends Error {}

export async function extractMethodsFromPdf(
  file: File,
  onProgress?: (page: number, total: number) => void,
): Promise<PdfExtraction> {
  if (file.size > PDF_LIMITS.maxBytes) throw new PdfError("This PDF is larger than 30 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-") throw new PdfError("This file is not a PDF.");

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  // pdf.js 6 has no isEvalSupported option and its build contains no eval or new Function (checked).
  const task = pdfjs.getDocument({ data, disableFontFace: true });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    await task.destroy();
    if (name === "PasswordException") throw new PdfError("This PDF is password-protected.");
    throw new PdfError("This file could not be read as a PDF.");
  }

  try {
    const pagesRead = Math.min(doc.numPages, PDF_LIMITS.maxPages);
    const texts: string[] = [];
    for (let n = 1; n <= pagesRead; n++) {
      onProgress?.(n, pagesRead);
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const it of content.items) {
        if (!("str" in it)) continue; // marked-content tags carry no text
        items.push({
          str: it.str,
          x: it.transform[4],
          y: it.transform[5],
          width: it.width,
          height: it.height || Math.abs(it.transform[3]),
          hasEOL: it.hasEOL,
        });
      }
      texts.push(pageText(items));
      page.cleanup();
    }
    const text = texts.join("\n");
    const blocks = methodsFromText(text);
    return { pages: doc.numPages, pagesRead, hasText: /\S/.test(text), blocks, words: wordCount(blocks) };
  } finally {
    await task.destroy();
  }
}
