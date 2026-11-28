import { spawn } from 'node:child_process';
import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { HttpError } from './http';

type UploadedFile = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
};

export type PdfOperation = 'merge' | 'compress' | 'split' | 'extract' | 'organize' | 'image-to-pdf' | 'pdf-to-image';

export type ProcessedFile = {
  buffer: Buffer;
  name: string;
  mimeType: string;
  pageCount: number | null;
};

export type ProcessingSettings = {
  pageRanges?: string;
  pageOrder?: string;
  orientation?: string;
  imageFormat?: string;
  compressionLevel?: number;
};

const pdfMimeType = 'application/pdf';
const maxCompressedOutputBytes = 100 * 1024 * 1024;
const validOperations: PdfOperation[] = [
  'merge', 'compress', 'split', 'extract', 'organize', 'image-to-pdf', 'pdf-to-image',
];

export function isPdfOperation(value: string): value is PdfOperation {
  return validOperations.includes(value as PdfOperation);
}

function assertFileCount(operation: PdfOperation, files: UploadedFile[]): void {
  const imageToPdf = operation === 'image-to-pdf';
  const minimum = operation === 'merge' ? 2 : 1;
  if (files.length < minimum) {
    throw new HttpError(400, operation === 'merge' ? 'Choose at least two PDF files to merge.' : 'Choose a file to continue.');
  }
  if (files.length > (imageToPdf || operation === 'merge' ? 6 : 1)) {
    throw new HttpError(400, 'Too many files were selected for this operation.');
  }
}

function assertPdfFiles(files: UploadedFile[]): void {
  if (files.some((file) => !file.originalname.toLowerCase().endsWith('.pdf'))) {
    throw new HttpError(400, 'This operation accepts PDF files only.');
  }
}

function parsePageRanges(expression: string, pageCount: number): number[][] {
  const groups: number[][] = [];
  for (const rawPart of expression.split(',')) {
    const part = rawPart.trim();
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!match) throw new HttpError(400, 'Enter page numbers or ranges such as 1-3, 5.');

    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < start || end > pageCount) {
      throw new HttpError(400, `Page numbers must be between 1 and ${pageCount}.`);
    }
    const group: number[] = [];
    for (let page = start; page <= end; page += 1) group.push(page - 1);
    groups.push(group);
  }
  if (groups.length === 0) throw new HttpError(400, 'Choose at least one page.');
  return groups;
}

function parsePageSelection(expression: string, pageCount: number): number[] {
  return parsePageRanges(expression, pageCount).flat();
}

async function loadPdf(file: UploadedFile): Promise<PDFDocument> {
  let document: PDFDocument;
  try {
    document = await PDFDocument.load(file.buffer);
  } catch {
    throw new HttpError(422, `"${file.originalname}" is not a readable PDF file.`);
  }
  if (document.getPageCount() > 1000) {
    throw new HttpError(400, 'This development API supports up to 1,000 pages per PDF.');
  }
  return document;
}

function getCompressionParameters(level: number): { imageResolution: number; jpegQuality: number } {
  if (!Number.isInteger(level) || level < 0 || level > 100) {
    throw new HttpError(400, 'Compression level must be between 0 and 100.');
  }
  return {
    imageResolution: Math.round(300 - level * 2.28),
    jpegQuality: Math.round(95 - level * 0.6),
  };
}

function compressWithGhostscript(input: Buffer, level: number): Promise<Buffer> {
  const configuredBinary = process.env.GS_BINARY?.trim();
  const binary = configuredBinary ?? (process.platform === 'win32' ? 'gswin64c' : 'gs');
  const { imageResolution, jpegQuality } = getCompressionParameters(level);
  const args = [
    '-dSAFER',
    '-dBATCH',
    '-dNOPAUSE',
    '-dQUIET',
    '-sDEVICE=pdfwrite',
    '-dCompatibilityLevel=1.5',
    '-dPDFSETTINGS=/default',
    '-dDownsampleColorImages=true',
    '-dColorImageDownsampleType=/Bicubic',
    `-dColorImageResolution=${imageResolution}`,
    '-dDownsampleGrayImages=true',
    '-dGrayImageDownsampleType=/Bicubic',
    `-dGrayImageResolution=${imageResolution}`,
    '-dAutoFilterColorImages=false',
    '-dColorImageFilter=/DCTEncode',
    '-dAutoFilterGrayImages=false',
    '-dGrayImageFilter=/DCTEncode',
    `-dJPEGQ=${jpegQuality}`,
    '-dPassThroughJPEGImages=false',
    '-dDetectDuplicateImages=true',
    '-dCompressFonts=true',
    '-dSubsetFonts=true',
    '-sOutputFile=-',
    '-',
  ];

  return new Promise((resolve, reject) => {
    let settled = false;
    let outputBytes = 0;
    const outputChunks: Buffer[] = [];
    const errorChunks: Buffer[] = [];
    const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new HttpError(504, 'PDF compression took too long.')));
    }, 60_000);
    timer.unref();

    function finish(callback: () => void): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    }

    child.stdout.on('data', (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > maxCompressedOutputBytes) {
        child.kill();
        finish(() => reject(new HttpError(413, 'The compressed output exceeded the size limit.')));
        return;
      }
      outputChunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => errorChunks.push(chunk));
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        finish(() => reject(new HttpError(
          503,
          configuredBinary
            ? 'Ghostscript could not be started. Check the GS_BINARY setting.'
            : 'PDF compression requires Ghostscript. Install it on the API server or set GS_BINARY.',
        )));
      } else {
        finish(() => reject(new HttpError(503, 'Ghostscript could not be started. Check the GS_BINARY setting.')));
      }
    });
    child.on('close', (code) => {
      if (settled) return;
      const output = Buffer.concat(outputChunks);
      if (code !== 0 || !output.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        const diagnostics = Buffer.concat(errorChunks).toString('utf8').trim();
        console.error('Ghostscript compression failed:', diagnostics || `exit code ${code}`);
        finish(() => reject(new HttpError(422, 'Ghostscript could not compress this PDF.')));
        return;
      }
      finish(() => resolve(output));
    });
    child.stdin.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') {
        finish(() => reject(new HttpError(422, 'Ghostscript could not read this PDF.')));
      }
    });
    child.stdin.end(input);
  });
}

async function createPdfFromImages(files: UploadedFile[], orientation: string): Promise<ProcessedFile> {
  const result = await PDFDocument.create();
  for (const file of files) {
    const extension = file.originalname.toLowerCase();
    let image;
    try {
      if (extension.endsWith('.png')) image = await result.embedPng(file.buffer);
      else if (extension.endsWith('.jpg') || extension.endsWith('.jpeg')) image = await result.embedJpg(file.buffer);
      else throw new HttpError(400, 'Image to PDF accepts PNG and JPG images only.');
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(422, `"${file.originalname}" is not a valid PNG or JPG image.`);
    }

    const pageWidth = orientation === 'Landscape' ? 842 : 595;
    const pageHeight = orientation === 'Landscape' ? 595 : 842;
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

  const buffer = Buffer.from(await result.save({ useObjectStreams: true }));
  return { buffer, name: 'images.pdf', mimeType: pdfMimeType, pageCount: files.length };
}

async function renderPdfPages(file: UploadedFile, format: string): Promise<ProcessedFile> {
  const normalizedFormat = format.toLowerCase() === 'jpg' ? 'jpeg' : 'png';
  const pdf = await loadPdf(file);
  let document: Awaited<ReturnType<typeof getDocument>['promise']> | undefined;

  try {
    Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
    document = await getDocument({ data: new Uint8Array(file.buffer) }).promise;
    if (document.numPages > 40) {
      throw new HttpError(400, 'PDF to images supports up to 40 pages per file.');
    }

    const archive = new JSZip();
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1.5, 4000 / base.width, 4000 / base.height);
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      await page.render({
        canvasContext: context as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;
      const extension = normalizedFormat === 'jpeg' ? 'jpg' : 'png';
      const imageBuffer = normalizedFormat === 'jpeg'
        ? canvas.toBuffer('image/jpeg')
        : canvas.toBuffer('image/png');
      archive.file(`page-${String(pageNumber).padStart(3, '0')}.${extension}`, imageBuffer);
    }
    const buffer = await archive.generateAsync({ type: 'nodebuffer' });
    return {
      buffer,
      name: 'pdf-pages.zip',
      mimeType: 'application/zip',
      pageCount: pdf.getPageCount(),
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error('PDF rendering failed:', error);
    throw new HttpError(422, 'This PDF could not be rendered. It may be damaged or encrypted.');
  } finally {
    await document?.destroy();
  }
}

export async function processPdfOperation(
  operation: PdfOperation,
  files: UploadedFile[],
  settings: ProcessingSettings,
): Promise<ProcessedFile> {
  assertFileCount(operation, files);
  if (operation === 'image-to-pdf') {
    return createPdfFromImages(files, settings.orientation ?? 'Portrait');
  }

  assertPdfFiles(files);
  if (operation === 'pdf-to-image') {
    return renderPdfPages(files[0], settings.imageFormat ?? 'PNG');
  }

  if (operation === 'merge') {
    const merged = await PDFDocument.create();
    for (const file of files) {
      const source = await loadPdf(file);
      if (merged.getPageCount() + source.getPageCount() > 1000) {
        throw new HttpError(400, 'Merged PDFs are limited to 1,000 pages.');
      }
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    }
    const buffer = Buffer.from(await merged.save({ useObjectStreams: true }));
    return { buffer, name: 'merged.pdf', mimeType: pdfMimeType, pageCount: merged.getPageCount() };
  }

  const source = await loadPdf(files[0]);
  const pageCount = source.getPageCount();
  let selectedPages: number[];

  if (operation === 'compress') {
    const level = settings.compressionLevel ?? 50;
    const buffer = await compressWithGhostscript(files[0].buffer, level);
    return { buffer, name: 'compressed.pdf', mimeType: pdfMimeType, pageCount };
  }

  if (operation === 'split') {
    if (pageCount > 100) throw new HttpError(400, 'Split PDF supports documents with up to 100 pages.');
    const groups = settings.pageRanges?.trim()
      ? parsePageRanges(settings.pageRanges, pageCount)
      : source.getPageIndices().map((page) => [page]);
    const archive = new JSZip();
    for (const [index, pagesToCopy] of groups.entries()) {
      const part = await PDFDocument.create();
      const pages = await part.copyPages(source, pagesToCopy);
      pages.forEach((page) => part.addPage(page));
      archive.file(`part-${String(index + 1).padStart(3, '0')}.pdf`, await part.save({ useObjectStreams: true }));
    }
    return {
      buffer: await archive.generateAsync({ type: 'nodebuffer' }),
      name: 'split-pages.zip',
      mimeType: 'application/zip',
      pageCount: null,
    };
  }

  if (operation === 'organize') {
    if (!settings.pageOrder?.trim()) selectedPages = source.getPageIndices();
    else {
      selectedPages = parsePageSelection(settings.pageOrder, pageCount);
      if (selectedPages.length !== pageCount || new Set(selectedPages).size !== pageCount) {
        throw new HttpError(400, `Page order must list every page from 1 to ${pageCount} exactly once.`);
      }
    }
  } else {
    selectedPages = settings.pageRanges?.trim()
      ? parsePageSelection(settings.pageRanges, pageCount)
      : source.getPageIndices();
  }

  const output = await PDFDocument.create();
  const pages = await output.copyPages(source, selectedPages);
  pages.forEach((page) => output.addPage(page));
  const buffer = Buffer.from(await output.save({ useObjectStreams: true }));
  const name = operation === 'organize' ? 'organized.pdf' : 'extracted-pages.pdf';
  return { buffer, name, mimeType: pdfMimeType, pageCount: output.getPageCount() };
}
