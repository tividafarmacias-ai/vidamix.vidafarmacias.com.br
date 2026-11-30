import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { A4_WIDTH, A4_HEIGHT, PRODUCT_LIMIT, CONTENT, LAYOUTS, addProduct, moveProduct, getLayoutSlots } from '../public/js/features/a4/model.js';
import { createA4Pdf } from '../public/js/features/a4/pdf.js';
import { withPrintDensity } from '../public/js/features/a4/png.js';
import { createArtworkDraftStore } from '../public/js/features/artwork-draft.js';
import { canAccessPage } from '../src/http/access.mjs';
import { resolvePageRoute } from '../src/routes/page-routes.mjs';
import { getAppScreen, getHeaderDestinations } from '../public/js/app-shell.js';
import { loginDestination } from '../public/js/login.js';
import { initializeSchema } from '../src/database/catalog-database.mjs';
import { createArtworkService } from '../src/modules/artworks/artwork-service.mjs';

const product = id => ({ id, nome: `Produto ${id}`, imagem_local_url: `/assets/imagens/${id}.png` });
test('A4 has physical print dimensions and exactly four distinct, non-overlapping layouts for 1–20 products', () => {
  assert.equal(A4_WIDTH, 2480); assert.equal(A4_HEIGHT, 3508);
  assert.equal(LAYOUTS.length, 4);
  for (let count = 1; count <= PRODUCT_LIMIT; count++) for (const layout of LAYOUTS) {
    const slots = getLayoutSlots(layout.id, count);
    assert.equal(slots.length, count);
    assert.deepEqual(slots.map(slot => slot.index), Array.from({ length: count }, (_, i) => i));
    for (const slot of slots) {
      assert.ok(slot.width > 0 && slot.height > 0);
      assert.ok(slot.x >= CONTENT.x && slot.y >= CONTENT.y);
      assert.ok(slot.x + slot.width <= CONTENT.x + CONTENT.width + .001);
      assert.ok(slot.y + slot.height <= CONTENT.y + CONTENT.height + .001);
      for (const other of slots.filter(item => item.index > slot.index)) {
        assert.ok(slot.x + slot.width <= other.x || other.x + other.width <= slot.x
          || slot.y + slot.height <= other.y || other.y + other.height <= slot.y, `${layout.id}/${count}: overlap`);
      }
    }
  }
  assert.equal(new Set(LAYOUTS.map(layout => JSON.stringify(getLayoutSlots(layout.id, 20)))).size, 4);
  assert.throws(() => getLayoutSlots('vitrine', 21), RangeError);
  assert.throws(() => getLayoutSlots('vitrine', -1), RangeError);
  assert.deepEqual(getLayoutSlots('vitrine', 0), []);
});

test('selection rejects duplicates, missing images and a 21st product; moving keeps prices with products', () => {
  let selection = [];
  for (let i = 1; i <= 20; i++) selection = addProduct(selection, product(i));
  assert.equal(selection.length, 20);
  assert.equal(addProduct(selection, product(21)), selection);
  assert.equal(addProduct(selection.slice(0, 3), product(2)).length, 3);
  assert.deepEqual(addProduct([], { id: 1, nome: 'Sem imagem' }), []);
  selection[0].price = '9,90';
  assert.equal(moveProduct(selection, 1, -1), selection);
  const moved = moveProduct(selection, 1, 1);
  assert.equal(moved[1].product.id, 1); assert.equal(moved[1].price, '9,90');
  assert.equal(selection[0].product.id, 1);
});

test('A4 draft restores layout, text, prices, background source and names without mixing Feed and Stories drafts', () => {
  const data = new Map(); const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const draft = createArtworkDraftStore('a4', { storage, search: '?productId=1' });
  draft.save({ selection: [{ product: product(1), price: '12,90', label: 'Nome curto' }], layout: 'dupla', title: 'Ofertas', footer: 'Até sexta',
    backgroundMode: 'soft', background: { arquivo: 'Natal.webp', source: 'feed', url: '/feed-backgrounds/Natal.webp', nome: 'Natal' } });
  const restored = createArtworkDraftStore('a4', { storage, search: '?productId=1' }).load();
  assert.equal(restored.layout, 'dupla'); assert.equal(restored.title, 'Ofertas'); assert.equal(restored.footer, 'Até sexta');
  assert.equal(restored.background.source, 'feed'); assert.equal(restored.backgroundMode, 'soft');
  draft.save({ ...restored, background: { ...restored.background, source: 'stories', url: '/story-backgrounds/Natal.webp' } });
  assert.equal(draft.load().background, null);
  assert.equal(draft.load().selection[0].price, '12,90');
  assert.equal(restored.selection[0].label, 'Nome curto'); assert.equal(restored.selection[0].price, '12,90');
  assert.equal(createArtworkDraftStore('feed', { storage }).load(), null);
  assert.equal(createArtworkDraftStore('a4', { storage, search: '?productId=2' }).load(), null);
  draft.save({ selection: Array.from({ length: 25 }, (_, i) => ({ product: product(i + 1) })), layout: 'invalid' });
  assert.equal(draft.load().selection.length, 20); assert.equal(draft.load().layout, 'vitrine');
});

test('clients and admins can open A4 from home/navigation and return to it after login', () => {
  for (const role of ['cliente', 'admin']) {
    assert.equal(canAccessPage(role, 'a4.html'), true);
    assert.ok(getHeaderDestinations(role).some(item => item.href === '/artes/a4'));
    for (const route of ['/artes/a4', '/a4.html']) {
      assert.equal(resolvePageRoute(route), 'a4.html'); assert.equal(getAppScreen(route), 'a4');
      assert.equal(loginDestination(`${route}?productId=9`, role, 'https://test.example'), '/artes/a4?productId=9');
    }
  }
  assert.equal(canAccessPage('unknown', 'a4.html'), false);
});

test('PNG embeds 300 dpi once and preserves every pixel', async () => {
  const source = await sharp({ create: { width: 10, height: 20, channels: 3, background: '#084f98' } }).png().toBuffer();
  const once = await withPrintDensity(new Blob([source]));
  const twice = Buffer.from(await (await withPrintDensity(once)).arrayBuffer());
  const meta = await sharp(twice).metadata();
  assert.equal(meta.density, 300); assert.equal(meta.width, 10); assert.equal(meta.height, 20);
  assert.equal(twice.toString('latin1').split('pHYs').length, 2);
  assert.deepEqual(await sharp(twice).raw().toBuffer(), await sharp(source).raw().toBuffer());
});

test('PDF has one A4 page, original JPEG bytes and valid binary offsets; history stores PDF and enforces ownership', async () => {
  const jpeg = await sharp({ create: { width: 4, height: 8, channels: 3, background: '#084f98' } }).jpeg().toBuffer();
  const pdf = createA4Pdf(new Uint8Array(jpeg), 4, 8);
  const bytes = Buffer.from(await pdf.arrayBuffer()), text = bytes.toString('latin1');
  assert.equal(pdf.type, 'application/pdf');
  assert.match(text, /\/Count 1\b/); assert.match(text, /\/MediaBox \[0 0 595\.27559 841\.88976\]/);
  assert.match(text, /\/PrintScaling \/None/); assert.ok(bytes.includes(jpeg));
  const offset = Number(text.match(/startxref\n(\d+)/)[1]); assert.equal(text.slice(offset, offset + 4), 'xref');
  const entries = text.slice(offset).split('\n').slice(3, 8);
  entries.forEach((line, i) => assert.ok(text.slice(Number(line.slice(0, 10))).startsWith(`${i + 1} 0 obj\n`)));
  const database = new DatabaseSync(':memory:');
  try {
    initializeSchema(database); const service = createArtworkService({ database });
    const file = { buffer: bytes, filename: 'página.pdf', contentType: 'application/pdf' };
    const item = service.create('owner', { format: 'a4', title: 'Ofertas' }, file);
    assert.equal(item.contentType, 'application/pdf'); assert.equal(item.filename, 'pagina.pdf');
    assert.deepEqual(Buffer.from(service.get('owner', item.id).content), bytes);
    assert.equal(service.get('another', item.id), null);
    assert.throws(() => service.create('owner', { format: 'feed' }, file), /PNG ou MP4/);
    assert.throws(() => service.create('owner', { format: 'a4' }, { ...file, buffer: bytes.subarray(0, -20) }), /PNG ou MP4/);
    assert.throws(() => service.create('owner', { format: 'a4' }, { ...file, contentType: 'image/png' }), /PNG ou MP4/);
  } finally { database.close(); }
});
