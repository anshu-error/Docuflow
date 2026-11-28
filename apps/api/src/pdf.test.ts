import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { processPdfOperation } from './pdf';

async function createPdf(pageCount: number): Promise<Buffer> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) document.addPage([200, 300]);
  return Buffer.from(await document.save());
}

function hasGhostscript(): boolean {
  const binary = process.env.GS_BINARY?.trim() || (process.platform === 'win32' ? 'gswin64c' : 'gs');
  const result = spawnSync(binary, ['--version'], { stdio: 'ignore' });
  return !result.error && result.status === 0;
}

async function createImageHeavyPdf(): Promise<Buffer> {
  const canvas = createCanvas(600, 600);
  const context = canvas.getContext('2d');
  const image = context.createImageData(600, 600);
  let seed = 123456789;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    seed = (1664525 * seed + 1013904223) >>> 0;
    image.data[offset] = seed & 255;
    image.data[offset + 1] = (seed >>> 8) & 255;
    image.data[offset + 2] = (seed >>> 16) & 255;
    image.data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0);

  const document = await PDFDocument.create();
  const embeddedImage = await document.embedPng(canvas.toBuffer('image/png'));
  document.addPage([600, 600]).drawImage(embeddedImage, { x: 0, y: 0, width: 600, height: 600 });
  return Buffer.from(await document.save());
}

test('merges PDFs and reports the resulting page count', async () => {
  const result = await processPdfOperation('merge', [
    { originalname: 'one.pdf', mimetype: 'application/pdf', buffer: await createPdf(1) },
    { originalname: 'two.pdf', mimetype: 'application/pdf', buffer: await createPdf(2) },
  ], {});

  assert.equal(result.pageCount, 3);
  assert.equal((await PDFDocument.load(result.buffer)).getPageCount(), 3);
});

test('compresses an image-heavy PDF and keeps it readable', { skip: !hasGhostscript() }, async () => {
  const file = { originalname: 'source.pdf', mimetype: 'application/pdf', buffer: await createImageHeavyPdf() };
  const result = await processPdfOperation('compress', [file], { compressionLevel: 80 });

  assert.ok(result.buffer.length < file.buffer.length, 'compressed output should be smaller than the input');
  assert.equal(result.pageCount, 1);
  assert.equal((await PDFDocument.load(result.buffer)).getPageCount(), 1);
});

test('does not silently return an uncompressed PDF when Ghostscript cannot start', async () => {
  const previousBinary = process.env.GS_BINARY;
  process.env.GS_BINARY = 'docuflow-missing-ghostscript-binary';
  try {
    const file = { originalname: 'source.pdf', mimetype: 'application/pdf', buffer: await createPdf(1) };
    await assert.rejects(
      processPdfOperation('compress', [file], {}),
      /Ghostscript could not be started\. Check the GS_BINARY setting\./,
    );
  } finally {
    if (previousBinary === undefined) delete process.env.GS_BINARY;
    else process.env.GS_BINARY = previousBinary;
  }
});

test('rejects compression levels outside the percentage range', async () => {
  const file = { originalname: 'source.pdf', mimetype: 'application/pdf', buffer: await createPdf(1) };

  await assert.rejects(processPdfOperation('compress', [file], { compressionLevel: -1 }), /between 0 and 100/);
  await assert.rejects(processPdfOperation('compress', [file], { compressionLevel: 101 }), /between 0 and 100/);
});

test('extracts selected page ranges and rejects out-of-range pages', async () => {
  const file = { originalname: 'source.pdf', mimetype: 'application/pdf', buffer: await createPdf(3) };
  const result = await processPdfOperation('extract', [file], { pageRanges: '1, 3' });

  assert.equal(result.pageCount, 2);
  await assert.rejects(processPdfOperation('split', [file], { pageRanges: '1-4' }), /between 1 and 3/);
});

test('organizes pages in the requested order', async () => {
  const source = await PDFDocument.create();
  source.addPage([100, 100]);
  source.addPage([200, 100]);
  source.addPage([300, 100]);
  const file = {
    originalname: 'source.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from(await source.save()),
  };
  const result = await processPdfOperation('organize', [file], { pageOrder: '3, 1, 2' });
  const organized = await PDFDocument.load(result.buffer);

  assert.deepEqual(organized.getPages().map((page) => page.getWidth()), [300, 100, 200]);
});

test('splits selected ranges into separate PDFs in a ZIP archive', async () => {
  const file = { originalname: 'source.pdf', mimetype: 'application/pdf', buffer: await createPdf(3) };
  const result = await processPdfOperation('split', [file], { pageRanges: '1-2, 3' });
  const zip = await JSZip.loadAsync(result.buffer);

  assert.equal(result.mimeType, 'application/zip');
  assert.equal(await PDFDocument.load(await zip.file('part-001.pdf')!.async('uint8array')).then((pdf) => pdf.getPageCount()), 2);
  assert.equal(await PDFDocument.load(await zip.file('part-002.pdf')!.async('uint8array')).then((pdf) => pdf.getPageCount()), 1);
});

test('converts an image to PDF and renders PDF pages to a ZIP of images', async () => {
  const image = createCanvas(24, 16).toBuffer('image/png');
  const pdf = await processPdfOperation('image-to-pdf', [
    { originalname: 'source.png', mimetype: 'image/png', buffer: image },
  ], { orientation: 'Landscape' });
  assert.equal(pdf.pageCount, 1);

  const archive = await processPdfOperation('pdf-to-image', [
    { originalname: pdf.name, mimetype: pdf.mimeType, buffer: pdf.buffer },
  ], { imageFormat: 'PNG' });
  const zip = await JSZip.loadAsync(archive.buffer);
  assert.ok(zip.file('page-001.png'));
});
