/**
 * Tiny PDF writer for invoices (T6.6). No extra npm package is needed.
 * Supports plain text lines in Helvetica / Helvetica-Bold on A4 pages, with automatic page breaks.
 */

const PAGE_WIDTH = 595; // A4 in points
const PAGE_HEIGHT = 842;
const MARGIN = 50;
const LINE_HEIGHT = 16;

/** Escapes text for a PDF string and replaces characters Helvetica cannot show. */
function pdfText(value) {
  return String(value)
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * lines: [{ text, bold?, size?, x? , gap? }]  (gap = extra space before the line)
 * Returns a Buffer containing a valid PDF document.
 */
export function buildPdf(lines, { title = 'Document' } = {}) {
  const pages = [[]];
  let y = PAGE_HEIGHT - MARGIN;
  for (const line of lines) {
    const size = line.size || 11;
    y -= (line.gap || 0) + Math.max(LINE_HEIGHT, size + 4);
    if (y < MARGIN) {
      pages.push([]);
      y = PAGE_HEIGHT - MARGIN - Math.max(LINE_HEIGHT, size + 4);
    }
    const font = line.bold ? 'F2' : 'F1';
    pages[pages.length - 1].push(
      `BT /${font} ${size} Tf ${line.x ?? MARGIN} ${y} Td (${pdfText(line.text)}) Tj ET`,
    );
  }

  // Object numbers: 1 catalog, 2 pages, 3 font, 4 bold font, 5 info, then (page, content) pairs.
  const objects = [];
  const pageObjNums = pages.map((_, i) => 6 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = `<< /Title (${pdfText(title)}) /Producer (CuteCart) >>`;
  pages.forEach((ops, i) => {
    const stream = ops.join('\n');
    objects[pageObjNums[i]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageObjNums[i] + 1} 0 R >>`;
    objects[pageObjNums[i] + 1] =
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });

  let out = '%PDF-1.4\n';
  const offsets = [];
  for (let n = 1; n < objects.length; n += 1) {
    offsets[n] = Buffer.byteLength(out, 'latin1');
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefAt = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n += 1)
    out += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
