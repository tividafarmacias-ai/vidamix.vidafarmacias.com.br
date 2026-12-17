import { A4_WIDTH, A4_HEIGHT, A4_WIDTH_MM, A4_HEIGHT_MM } from './model.js';

const isJpeg = value => value instanceof Uint8Array && value.length >= 4 && value[0] === 0xff && value[1] === 0xd8;
const validSize = value => Number.isSafeInteger(value) && value >= 1;

// Raster pages with an explicit A4 MediaBox. No external service or CDN is needed.
// Offsets are counted in bytes so binary JPEG content cannot corrupt the PDF xref table.
export function createA4PdfPages(pages, orientation = 'portrait') {
  if (!Array.isArray(pages) || !pages.length || pages.some(page => !isJpeg(page?.jpeg) || !validSize(page.width) || !validSize(page.height))) {
    throw new Error('Não foi possível preparar a imagem para o PDF.');
  }
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let length = 0;
  const append = value => { const bytes = typeof value === 'string' ? encoder.encode(value) : value; parts.push(bytes); length += bytes.length; };
  const object = (id, content) => { offsets[id] = length; append(`${id} 0 obj\n${content}\nendobj\n`); };
  const size = value => { const landscape = value === 'landscape';
    return [((landscape ? A4_HEIGHT_MM : A4_WIDTH_MM) / 25.4 * 72).toFixed(5), ((landscape ? A4_WIDTH_MM : A4_HEIGHT_MM) / 25.4 * 72).toFixed(5)]; };
  // Objects 1 and 2 are the catalogue and page tree; each page then uses three objects.
  const pageId = index => 3 + index * 3;
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
  object(2, `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach(({ jpeg, width, height, orientation: pageOrientation = orientation }, index) => {
    const [pageWidth, pageHeight] = size(pageOrientation);
    const commands = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Artwork Do\nQ\n`;
    const id = pageId(index);
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Artwork ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    offsets[id + 1] = length;
    append(`${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    append(jpeg);
    append('\nendstream\nendobj\n');
    object(id + 2, `<< /Length ${encoder.encode(commands).length} >>\nstream\n${commands}endstream`);
  });
  const count = pageId(pages.length);
  const xref = length;
  append(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) append(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export function createA4Pdf(jpeg, width = A4_WIDTH, height = A4_HEIGHT, orientation = 'portrait') {
  return createA4PdfPages([{ jpeg, width, height }], orientation);
}
