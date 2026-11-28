export type PdfPageThumbnail = {
  pageNumber: number;
  imageUrl: string;
};

type RenderPdfThumbnailsOptions = {
  firstPageOnly?: boolean;
  signal?: AbortSignal;
  onDocumentLoaded?: (pageCount: number) => void;
  onProgress?: (pages: PdfPageThumbnail[], pageCount: number) => void;
};

export async function renderPdfThumbnails(
  file: File,
  {
    firstPageOnly = false,
    signal,
    onDocumentLoaded,
    onProgress,
  }: RenderPdfThumbnailsOptions = {},
): Promise<PdfPageThumbnail[]> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  if (signal?.aborted) throw new DOMException('PDF preview was cancelled.', 'AbortError');

  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = await file.arrayBuffer();
  if (signal?.aborted) throw new DOMException('PDF preview was cancelled.', 'AbortError');

  const loadingTask = pdfjs.getDocument({ data });
  const cancelLoading = () => {
    void loadingTask.destroy();
  };
  signal?.addEventListener('abort', cancelLoading, { once: true });

  try {
    const document = await loadingTask.promise;
    onDocumentLoaded?.(document.numPages);
    const pageNumbers = firstPageOnly
      ? [1]
      : Array.from({ length: document.numPages }, (_, index) => index + 1);
    const previews: PdfPageThumbnail[] = [];

    for (const pageNumber of pageNumbers) {
      if (signal?.aborted) throw new DOMException('PDF preview was cancelled.', 'AbortError');
      const page = await document.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(1, 180 / baseViewport.width, 240 / baseViewport.height),
      });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('A canvas context could not be created.');

      await page.render({ canvasContext: context, viewport }).promise;
      previews.push({ pageNumber, imageUrl: canvas.toDataURL('image/jpeg', 0.78) });
      canvas.width = 0;
      canvas.height = 0;

      if (previews.length % 8 === 0 || pageNumber === pageNumbers[pageNumbers.length - 1]) {
        onProgress?.([...previews], document.numPages);
      }
    }

    return previews;
  } finally {
    signal?.removeEventListener('abort', cancelLoading);
    await loadingTask.destroy();
  }
}
