import { compressPdfInBrowser } from './browserCompression';

const maximumFileBytes = 12 * 1024 * 1024;
const maximumTotalBytes = 40 * 1024 * 1024;

export type BrowserPdfOperation =
  | 'merge'
  | 'compress'
  | 'split'
  | 'extract'
  | 'organize'
  | 'image-to-pdf'
  | 'pdf-to-image';

export type BrowserProcessedFile = {
  buffer: Uint8Array;
  name: string;
  mimeType: string;
  details?: string;
};

function assertFileLimits(operation: BrowserPdfOperation, files: File[]): void {
  const maximumCount = operation === 'merge' || operation === 'image-to-pdf' ? 6 : 1;
  const minimumCount = operation === 'merge' ? 2 : 1;
  if (files.length < minimumCount) {
    throw new Error(operation === 'merge'
      ? 'Choose at least two PDF files to merge.'
      : 'Choose a file to continue.');
  }
  if (files.length > maximumCount) {
    throw new Error('Too many files were selected for this operation.');
  }
  if (files.some((file) => file.size > maximumFileBytes)) {
    throw new Error('Each file must be 12 MB or smaller.');
  }
  if (files.reduce((total, file) => total + file.size, 0) > maximumTotalBytes) {
    throw new Error('The selected files exceed the 40 MB total limit.');
  }
}

function assertPdfFiles(files: File[]): void {
  if (files.some((file) => !file.name.toLowerCase().endsWith('.pdf'))) {
    throw new Error('This operation accepts PDF files only.');
  }
}

async function loadPdf(file: File): Promise<import('pdf-lib').PDFDocument> {
  const { PDFDocument } = await import('pdf-lib');
  let document: import('pdf-lib').PDFDocument;
  try {
    document = await PDFDocument.load(await file.arrayBuffer());
  } catch {
    throw new Error(`"${file.name}" is not a readable PDF file.`);
  }
  if (document.getPageCount() < 1) {
    throw new Error(`"${file.name}" has no pages.`);
  }
  if (document.getPageCount() > 1000) {
    throw new Error('This tool supports up to 1,000 pages per PDF.');
  }
  return document;
}

function parsePageRanges(expression: string, pageCount: number): number[][] {
  const groups: number[][] = [];
  for (const rawPart of expression.split(',')) {
    const part = rawPart.trim();
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!match) throw new Error('Enter page numbers or ranges such as 1-3, 5.');

    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < start || end > pageCount) {
      throw new Error(`Page numbers must be between 1 and ${pageCount}.`);
    }

    const group: number[] = [];
    for (let page = start; page <= end; page += 1) group.push(page - 1);
    groups.push(group);
  }
  if (groups.length === 0) throw new Error('Choose at least one page.');
  return groups;
}

function parsePageSelection(expression: string, pageCount: number): number[] {
  return parsePageRanges(expression, pageCount).flat();
}

async function createZip(files: Array<{ name: string; data: Uint8Array | Blob }>): Promise<Uint8Array> {
  const JSZip = (await import('jszip')).default;
  const archive = new JSZip();
  for (const file of files) archive.file(file.name, file.data);
  return archive.generateAsync({ type: 'uint8array' });
}

async function mergePdfs(files: File[]): Promise<BrowserProcessedFile> {
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  for (const file of files) {
    const source = await loadPdf(file);
    if (merged.getPageCount() + source.getPageCount() > 1000) {
      throw new Error('Merged PDFs are limited to 1,000 pages.');
    }
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  return {
    buffer: await merged.save({ useObjectStreams: true }),
    name: 'merged.pdf',
    mimeType: 'application/pdf',
  };
}

async function splitPdf(file: File, settings: FormData): Promise<BrowserProcessedFile> {
  const source = await loadPdf(file);
  const pageCount = source.getPageCount();
  if (pageCount > 100) throw new Error('Split PDF supports documents with up to 100 pages.');

  const expression = String(settings.get('pageRanges') ?? '').trim();
  const groups = expression
    ? parsePageRanges(expression, pageCount)
    : source.getPageIndices().map((page) => [page]);
  const outputs: Array<{ name: string; data: Uint8Array }> = [];
  for (const [index, pagesToCopy] of groups.entries()) {
    const part = await (await import('pdf-lib')).PDFDocument.create();
    const pages = await part.copyPages(source, pagesToCopy);
    pages.forEach((page) => part.addPage(page));
    outputs.push({
      name: `part-${String(index + 1).padStart(3, '0')}.pdf`,
      data: await part.save({ useObjectStreams: true }),
    });
  }
  return { buffer: await createZip(outputs), name: 'split-pages.zip', mimeType: 'application/zip' };
}

async function extractPdf(file: File, settings: FormData): Promise<BrowserProcessedFile> {
  const source = await loadPdf(file);
  const pageCount = source.getPageCount();
  const expression = String(settings.get('pageRanges') ?? '').trim();
  const selectedPages = expression
    ? parsePageSelection(expression, pageCount)
    : source.getPageIndices();
  const output = await (await import('pdf-lib')).PDFDocument.create();
  const pages = await output.copyPages(source, selectedPages);
  pages.forEach((page) => output.addPage(page));
  return {
    buffer: await output.save({ useObjectStreams: true }),
    name: 'extracted-pages.pdf',
    mimeType: 'application/pdf',
  };
}

async function organizePdf(file: File, settings: FormData): Promise<BrowserProcessedFile> {
  const source = await loadPdf(file);
  const pageCount = source.getPageCount();
  const expression = String(settings.get('pageOrder') ?? '').trim();
  let selectedPages = source.getPageIndices();
  if (expression) {
    selectedPages = parsePageSelection(expression, pageCount);
    if (selectedPages.length !== pageCount || new Set(selectedPages).size !== pageCount) {
      throw new Error(`Page order must list every page from 1 to ${pageCount} exactly once.`);
    }
  }

  const output = await (await import('pdf-lib')).PDFDocument.create();
  const pages = await output.copyPages(source, selectedPages);
  pages.forEach((page) => output.addPage(page));
  return {
    buffer: await output.save({ useObjectStreams: true }),
    name: 'organized.pdf',
    mimeType: 'application/pdf',
  };
}

async function imageToPdf(files: File[], settings: FormData): Promise<BrowserProcessedFile> {
  const { PDFDocument } = await import('pdf-lib');
  const result = await PDFDocument.create();
  const landscape = settings.get('orientation') === 'Landscape';
  const pageWidth = landscape ? 842 : 595;
  const pageHeight = landscape ? 595 : 842;

  for (const file of files) {
    const extension = file.name.toLowerCase();
    let image;
    try {
      if (extension.endsWith('.png')) image = await result.embedPng(await file.arrayBuffer());
      else if (extension.endsWith('.jpg') || extension.endsWith('.jpeg')) {
        image = await result.embedJpg(await file.arrayBuffer());
      } else {
        throw new Error('Image to PDF accepts PNG and JPG images only.');
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'Image to PDF accepts PNG and JPG images only.') {
        throw error;
      }
      throw new Error(`"${file.name}" is not a valid PNG or JPG image.`);
    }

    const page = result.addPage([pageWidth, pageHeight]);
    const scale = Math.min(pageWidth / image.width, pageHeight / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, {
      x: (pageWidth - width) / 2,
      y: (pageHeight - height) / 2,
      width,
      height,
    });
  }
  return {
    buffer: await result.save({ useObjectStreams: true }),
    name: 'images.pdf',
    mimeType: 'application/pdf',
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('A PDF page could not be exported as an image.'));
    }, type, quality);
  });
}

async function pdfToImages(file: File, settings: FormData): Promise<BrowserProcessedFile> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const outputs: Array<{ name: string; data: Blob }> = [];

  try {
    const document = await loadingTask.promise;
    if (document.numPages > 40) {
      throw new Error('PDF to images supports up to 40 pages per file.');
    }

    const jpeg = settings.get('imageFormat') === 'JPG';
    const mimeType = jpeg ? 'image/jpeg' : 'image/png';
    const extension = jpeg ? 'jpg' : 'png';
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 4000 / base.width, 4000 / base.height);
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('A canvas context could not be created.');

      await page.render({ canvasContext: context, viewport }).promise;
      outputs.push({
        name: `page-${String(pageNumber).padStart(3, '0')}.${extension}`,
        data: await canvasToBlob(canvas, mimeType, jpeg ? 0.92 : undefined),
      });
      canvas.width = 0;
      canvas.height = 0;
    }

    return {
      buffer: await createZip(outputs),
      name: 'pdf-pages.zip',
      mimeType: 'application/zip',
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function processPdfInBrowser(
  operation: BrowserPdfOperation,
  files: File[],
  settings: FormData,
): Promise<BrowserProcessedFile> {
  assertFileLimits(operation, files);
  if (operation === 'image-to-pdf') return imageToPdf(files, settings);
  if (operation === 'compress') {
    return compressPdfInBrowser(files[0], Number(settings.get('compressionLevel') ?? 50));
  }
  if (operation === 'pdf-to-image') return pdfToImages(files[0], settings);

  assertPdfFiles(files);
  if (operation === 'merge') return mergePdfs(files);
  if (operation === 'split') return splitPdf(files[0], settings);
  if (operation === 'extract') return extractPdf(files[0], settings);
  return organizePdf(files[0], settings);
}
