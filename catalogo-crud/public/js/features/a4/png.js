import { A4_DPI } from './model.js';

// Browsers normally write 96 dpi. Store the intended print density in pHYs as well.
export async function withPrintDensity(blob, dpi = A4_DPI) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  if (bytes.length < 33 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) {
    throw new Error('Não foi possível preparar o PNG para impressão.');
  }
  const chunk = new Uint8Array(21), data = new DataView(chunk.buffer);
  data.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); // pHYs
  data.setUint32(8, Math.round(dpi / .0254)); data.setUint32(12, Math.round(dpi / .0254)); chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  data.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  const parts = [bytes.subarray(0, 33), chunk];
  let offset = 33;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset) + 12;
    if (offset + length > bytes.length) throw new Error('O arquivo PNG está incompleto.');
    if (view.getUint32(offset + 4) !== 0x70485973) parts.push(bytes.subarray(offset, offset + length));
    offset += length;
  }
  if (offset !== bytes.length) throw new Error('O arquivo PNG está incompleto.');
  return new Blob(parts, { type: 'image/png' });
}
