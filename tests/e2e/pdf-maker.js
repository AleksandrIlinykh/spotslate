// The PDFs of the reader's tests, made by the test: PDFs with text, and scans (images of text, with none of their own).

// Builds a small text PDF: one page per entry, each a list of lines [x, y, text] in points from the bottom left (as
// PDF places them), set in Helvetica, every line its own text run.
export function makePdf(pages, { width = 420, height = 340, size = 14 } = {}) {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  const kids = [];
  for (const lines of pages) {
    const stream = lines.map(([x, y, text]) => `BT /F1 ${size} Tf ${x} ${y} Td (${escape(text)}) Tj ET`).join('\n');
    const contents = objects.push(`<</Length ${Buffer.byteLength(stream, 'latin1')}>>\nstream\n${stream}\nendstream`);
    const resources = '<</Font<</F1 3 0 R>>>>';
    kids.push(objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents ${contents} 0 R/Resources${resources}>>`));
  }
  objects[1] = `<</Type/Pages/Kids[${kids.map((id) => `${id} 0 R`).join(' ')}]/Count ${kids.length}>>`;
  return pdfOf(objects);
}

// Builds a PDF that is a scan: a page per JPEG (each `pixels` wide and high) over the whole page, and no text at all;
// with `lang`, the document says it is in that language (/Lang in its catalog).
export function makeScanPdf(jpegs, { width, height, pixels: [pixelWidth, pixelHeight], lang }) {
  const objects = [`<</Type/Catalog/Pages 2 0 R${lang ? `/Lang(${lang})` : ''}>>`, ''];
  const stream = `q ${width} 0 0 ${height} 0 0 cm /Im1 Do Q`;
  const contents = objects.push(`<</Length ${stream.length}>>\nstream\n${stream}\nendstream`);
  const kids = jpegs.map((jpeg) => {
    const image = objects.push(
      `<</Type/XObject/Subtype/Image/Width ${pixelWidth}/Height ${pixelHeight}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>\nstream\n${jpeg.toString('latin1')}\nendstream`,
    );
    return objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width} ${height}]/Contents ${contents} 0 R/Resources<</XObject<</Im1 ${image} 0 R>>>>>>`);
  });
  objects[1] = `<</Type/Pages/Kids[${kids.map((id) => `${id} 0 R`).join(' ')}]/Count ${kids.length}>>`;
  return pdfOf(objects);
}

// A scanned page `width` by `height` points with `rows` drawn on it in 14 pt type, at 4 pixels a point: a JPEG.
export async function drawScan(page, rows, { width, height }) {
  const jpeg = await page.evaluate(
    ({ rows, width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width * 4;
      canvas.height = height * 4;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000';
      ctx.font = '56px Arial, sans-serif';
      for (const [x, y, text] of rows) ctx.fillText(text, x * 4, y * 4);
      return canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    },
    { rows, width, height },
  );
  return Buffer.from(jpeg, 'base64');
}

// Opens the reader and in it a PDF of scanned pages (each a list of rows), as a picked file, without waiting; with
// `lang`, the PDF says it is in that language.
export async function openScans(page, extensionId, pages, size = { width: 420, height: 160 }, { lang } = {}) {
  await page.goto(`chrome-extension://${extensionId}/pdf.html`);
  const jpegs = [];
  for (const rows of pages) jpegs.push(await drawScan(page, rows, size));
  const pdf = makeScanPdf(jpegs, { ...size, pixels: [size.width * 4, size.height * 4], lang });
  await page.locator('#file').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf });
}

// The PDF file of `objects`, numbered from 1, with its cross-reference table.
function pdfOf(objects) {
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(pdf, 'latin1');
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

const escape = (text) => text.replace(/[\\()]/g, '\\$&');
