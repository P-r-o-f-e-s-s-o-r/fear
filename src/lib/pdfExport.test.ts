import { describe, expect, it } from 'vitest';
import { A4_HEIGHT_PT, A4_WIDTH_PT, buildPdfFromJpegPages } from './pdfExport';

describe('buildPdfFromJpegPages', () => {
  it('generates a valid PDF 1.4 binary header, A4 MediaBox, catalog, xref, and EOF marker', () => {
    const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([
      {
        bytes: dummyJpeg,
        pixelWidth: 1654,
        pixelHeight: 2339,
        pageWidthPt: A4_WIDTH_PT,
        pageHeightPt: A4_HEIGHT_PT,
      },
    ]);

    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/Count 1');
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('xref\n0 6\n');
    expect(text.endsWith('%%EOF')).toBe(true);
  });

  it('supports multiple pages with matching /Count and xref entries', () => {
    const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([
      { bytes: dummyJpeg, pixelWidth: 10, pixelHeight: 10, pageWidthPt: 595, pageHeightPt: 842 },
      { bytes: dummyJpeg, pixelWidth: 10, pixelHeight: 10, pageWidthPt: 595, pageHeightPt: 842 },
    ]);

    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).toContain('/Count 2');
    expect(text).toContain('/Kids [3 0 R 6 0 R]');
    expect(text).toContain('xref\n0 9\n');
  });
});
