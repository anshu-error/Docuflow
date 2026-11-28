const maximumPdfBytes = 12 * 1024 * 1024;
const outputPath = '/output/compressed.pdf';

export type BrowserCompressionResult = {
  buffer: Uint8Array;
  name: string;
  mimeType: string;
  pageCount: number;
  details: string;
};

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function compressPdfInBrowser(
  file: File,
  level: number,
): Promise<BrowserCompressionResult> {
  if (file.size > maximumPdfBytes) {
    throw new Error('PDF files must be 12 MB or smaller.');
  }
  if (!Number.isInteger(level) || level < 0 || level > 100) {
    throw new Error('Compression level must be between 0 and 100.');
  }

  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let pageCount: number;
  try {
    const document = await loadingTask.promise;
    pageCount = document.numPages;
  } finally {
    await loadingTask.destroy();
  }

  const { isSupported, load } = await import('@wasm-zoo/ghostscript');
  if (!isSupported()) {
    throw new Error(
      'PDF compression requires a browser with WebAssembly and Web Worker support.',
    );
  }

  const ghostscript = await load();
  try {
    const imageResolution = Math.round(300 - level * 2.28);
    const jpegQuality = Math.round(95 - level * 0.6);
    const inputBytes = new Uint8Array(await file.arrayBuffer());
    const result = await ghostscript.exec(
      [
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
        `-sOutputFile=${outputPath}`,
        '/input/source.pdf',
      ],
      {
        files: [{ name: '/input/source.pdf', data: inputBytes }],
        dirs: ['/input', '/output'],
        outputs: [outputPath],
      },
    );

    if (result.exitCode !== 0) {
      throw new Error(
        result.stderr.trim() ||
          `Ghostscript exited with code ${result.exitCode}.`,
      );
    }

    const output = result.files.find((entry) => entry.name === outputPath);
    if (
      !output ||
      new TextDecoder().decode(output.data.subarray(0, 5)) !== '%PDF-'
    ) {
      throw new Error('Ghostscript did not return a readable compressed PDF.');
    }

    const wasReduced = output.data.byteLength < file.size;
    const buffer = wasReduced ? output.data : inputBytes;
    const details = wasReduced
      ? `Reduced from ${formatSize(file.size)} to ${formatSize(buffer.byteLength)}.`
      : `No size reduction was possible; kept the smaller original (${formatSize(file.size)}).`;

    return {
      buffer,
      name: 'compressed.pdf',
      mimeType: 'application/pdf',
      pageCount,
      details,
    };
  } finally {
    ghostscript.dispose();
  }
}
