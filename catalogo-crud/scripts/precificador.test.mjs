import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { getPriceTagPage, PRODUCT_LIMIT, getPriceTagSlots, addProduct, moveProduct, normalizePriceTagDraft, getUnitOffer, getPriceTagOfferError } from '../public/js/features/precificador/model.js';
import { getDiscountLabel } from '../public/js/features/discount.js';
import { drawPriceTagPage } from '../public/js/features/precificador/renderer.js';
import { createArtworkDraftStore } from '../public/js/features/artwork-draft.js';
import { createA4Pdf } from '../public/js/features/a4/pdf.js';
import { canAccessPage } from '../src/http/access.mjs';
import { resolvePageRoute } from '../src/routes/page-routes.mjs';
import { getAppScreen, getHeaderDestinations } from '../public/js/app-shell.js';
import { loginDestination } from '../public/js/login.js';
import { initializeSchema } from '../src/database/catalog-database.mjs';
import { createArtworkService } from '../src/modules/artworks/artwork-service.mjs';

const product = id => ({ id, nome: `Produto ${id}` });

test('De/Por discount handles BRL grouping, exact and fractional discounts, and ignores invalid comparisons', () => {
  assert.equal(getDiscountLabel('40,00', '10,00'), '75% OFF');
  assert.equal(getDiscountLabel('1.200,00', '300,00'), '75% OFF');
  assert.equal(getDiscountLabel('3,00', '2,00'), '33,33% OFF');
  for (const [original, current] of [['', '10,00'], ['40,00', ''], ['0,00', '1,00'], ['10,00', '10,00'], ['10,00', '20,00'], ['abc', '1,00']]) {
    assert.equal(getDiscountLabel(original, current), '');
  }
});

test('unit offers accept custom quantities and reject empty, fractional, equal or reversed quantities before drawing', () => {
  for (const [pay, take] of [['1', '3'], ['2', '5'], ['98', '99']]) {
    const entry = { offerType: 'units', payQuantity: pay, takeQuantity: take };
    assert.deepEqual(getUnitOffer(entry), { pay: Number(pay), take: Number(take), label: `PAGUE ${pay} • LEVE ${take}` });
    assert.equal(getPriceTagOfferError(entry), '');
  }
  for (const [pay, take] of [['0', '3'], ['', '3'], ['1', ''], ['1.5', '3'], ['1', '3.5'], ['2', '2'], ['3', '1'], ['1', '100'], ['-1', '3']]) {
    const entry = { offerType: 'units', payQuantity: pay, takeQuantity: take };
    assert.equal(getUnitOffer(entry), null); assert.ok(getPriceTagOfferError(entry));
    assert.throws(() => drawPriceTagPage(null, { selection: [entry] }), RangeError);
  }
});

test('draft retains mixed offers, separate totals and incomplete edits; legacy products remain price offers', () => {
  const storage = { value: '', getItem() { return this.value; }, setItem(key, value) { this.value = value; } };
  const draft = createArtworkDraftStore('precificador', { storage });
  const entries = [
    { product: product(1), originalPrice: '40,00', price: '10,00' },
    { product: product(2), offerType: 'units', payQuantity: '2', takeQuantity: '5', bundlePrice: '29,90', price: '10,00', originalPrice: '40,00' },
    { product: product(3), offerType: 'units', payQuantity: '', takeQuantity: '3' },
  ];
  draft.save({ selection: entries });
  const restored = draft.load().selection;
  assert.equal(restored[0].offerType, 'price');
  assert.equal(restored[1].bundlePrice, '29,90'); assert.equal(restored[1].price, '10,00');
  assert.equal(getUnitOffer(restored[1]).label, 'PAGUE 2 • LEVE 5');
  assert.equal(restored[2].payQuantity, ''); assert.ok(getPriceTagOfferError(restored[2]));
  assert.equal(moveProduct(restored, 2, -1)[0].bundlePrice, '29,90');
});

test('one to six cutouts keep physical size, print margins and separation; unused positions stay blank', () => {
  for (const orientation of ['landscape', 'portrait']) {
  const PAGE = getPriceTagPage(orientation);
  const full = getPriceTagSlots(6, orientation);
  assert.equal(PRODUCT_LIMIT, 6);
  assert.equal(full[0].width / 5, orientation === 'portrait' ? 96 : 139.5);
  assert.ok(Math.abs(full[0].height / 5 - (orientation === 'portrait' ? 91.66667 : 62.66667)) < .001);
  for (let count = 0; count <= 6; count++) {
    const slots = getPriceTagSlots(count, orientation);
    assert.deepEqual(slots, full.slice(0, count));
    for (const slot of slots) {
      assert.ok(slot.x >= 35 && slot.y >= 35);
      assert.ok(slot.x + slot.width <= PAGE.width - 35 + .001);
      assert.ok(slot.y + slot.height <= PAGE.height - 35 + .001);
      for (const other of slots.filter(item => item.index > slot.index)) {
        assert.ok(slot.x + slot.width < other.x || other.x + other.width < slot.x
          || slot.y + slot.height < other.y || other.y + other.height < slot.y);
      }
    }
  }
  for (const count of [-1, 7, 1.5, NaN]) assert.throws(() => getPriceTagSlots(count), RangeError);
  }
});

test('text labels accept products without photos, enforce six items and keep prices when reordered', () => {
  let selection = [];
  for (let id = 1; id <= 6; id++) selection = addProduct(selection, product(id));
  assert.equal(selection.length, 6);
  assert.equal(addProduct(selection, product(7)), selection);
  assert.equal(addProduct(selection.slice(0, 2), product(1)).length, 2);
  assert.deepEqual(addProduct([], { id: 1 }), []);
  selection[0].price = '12,90'; selection[0].label = 'Nome curto';
  const moved = moveProduct(selection, 1, 1);
  assert.equal(moved[1].price, '12,90'); assert.equal(moved[1].label, 'Nome curto');
});

test('photo checkbox defaults off and draft restores it independently of A4, including products with no image', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const draft = createArtworkDraftStore('precificador', { storage, search: '?productId=1' });
  const selection = [{ product: product(1), price: '9,90', originalPrice: '12,90', label: 'Produto na etiqueta' }];
  draft.save({ selection });
  assert.equal(draft.load().includeImages, false);
  assert.equal(draft.load().orientation, 'landscape');
  assert.equal(draft.load().selection.length, 1);
  assert.equal(normalizePriceTagDraft({ selection, includeImages: 'true' }).includeImages, false);
  draft.save({ selection, title: 'OFERTA', footer: 'Até sexta', includeImages: true, backgroundMode: 'soft', orientation: 'portrait',
    background: { source: 'stories', arquivo: 'Natal.webp', url: '/story-backgrounds/Natal.webp', nome: 'Natal' } });
  const restored = createArtworkDraftStore('precificador', { storage, search: '?productId=1' }).load();
  assert.equal(restored.includeImages, true); assert.equal(restored.footer, 'Até sexta');
  assert.equal(restored.orientation, 'portrait');
  assert.equal(restored.background.source, 'stories'); assert.equal(restored.backgroundMode, 'soft');
  assert.equal(restored.selection[0].price, '9,90'); assert.equal(restored.selection[0].label, 'Produto na etiqueta');
  assert.equal(createArtworkDraftStore('a4', { storage }).load(), null);
  assert.equal(createArtworkDraftStore('precificador', { storage, search: '?productId=2' }).load(), null);
  draft.save({ selection: Array.from({ length: 10 }, (_, i) => ({ product: product(i + 1) })) });
  assert.equal(draft.load().selection.length, 6);
});

test('clients and admins can open Precificador from navigation and resume the requested product after login', () => {
  for (const role of ['cliente', 'admin']) {
    assert.equal(canAccessPage(role, 'precificador.html'), true);
    assert.ok(getHeaderDestinations(role).some(item => item.href === '/artes/precificador'));
    for (const route of ['/artes/precificador', '/precificador.html']) {
      assert.equal(resolvePageRoute(route), 'precificador.html');
      assert.equal(getAppScreen(route), 'precificador');
      assert.equal(loginDestination(`${route}?productId=1`, role, 'https://example.test'), '/artes/precificador?productId=1');
    }
  }
  assert.equal(canAccessPage(null, 'precificador.html'), false);
});

test('history accepts Precificador PDF/PNG with ownership, rejects video and mismatched content types', async () => {
  const bitmap = sharp({ create: { width: 6, height: 8, channels: 3, background: '#fff' } });
  const jpeg = await bitmap.clone().jpeg().toBuffer();
  const pdf = Buffer.from(await createA4Pdf(new Uint8Array(jpeg), 6, 8).arrayBuffer());
  const png = await bitmap.png().toBuffer();
  const database = new DatabaseSync(':memory:');
  try {
    initializeSchema(database); const service = createArtworkService({ database });
    for (const [buffer, contentType, filename] of [[pdf, 'application/pdf', 'etiquetas.pdf'], [png, 'image/png', 'etiquetas.png']]) {
      const item = service.create('owner', { format: 'precificador', title: 'PDV' }, { buffer, contentType, filename });
      assert.equal(item.format, 'precificador'); assert.equal(item.contentType, contentType);
      assert.deepEqual(Buffer.from(service.get('owner', item.id).content), buffer);
      assert.equal(service.get('another', item.id), null);
    }
    assert.throws(() => service.create('owner', { format: 'precificador' }, { buffer: pdf, contentType: 'image/png' }), /PNG ou MP4/);
    assert.throws(() => service.create('owner', { format: 'precificador' }, { buffer: pdf.subarray(0, -20), contentType: 'application/pdf' }), /PNG ou MP4/);
    const mp4 = Buffer.alloc(32); mp4.writeUInt32BE(24); mp4.write('ftypisom', 4);
    assert.throws(() => service.create('owner', { format: 'precificador' }, { buffer: mp4, contentType: 'video/mp4' }), /PNG ou MP4/);
  } finally { database.close(); }
});
