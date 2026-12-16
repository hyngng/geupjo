import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';
import { browser } from 'wxt/browser';

const workerSrc = pdfWorkerUrl.startsWith('http:') || pdfWorkerUrl.startsWith('https:')
  ? pdfWorkerUrl
  : new URL(pdfWorkerUrl, browser.runtime.getURL('/options.html')).href;
GlobalWorkerOptions.workerSrc = workerSrc;

/** Extract selectable PDF text locally. Scanned image OCR is intentionally not implied. */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const task = getDocument({
    data: bytes,
    useWorkerFetch: false,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
  });
  const document = await task.promise;
  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const line = content.items.flatMap((item) => 'str' in item && item.str ? [item.str] : []).join(' ');
      pages.push(line);
      if (pages.join('\n').length >= 500_000) break;
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}
