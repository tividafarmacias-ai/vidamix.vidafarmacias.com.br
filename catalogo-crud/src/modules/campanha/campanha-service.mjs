import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { badRequest, HttpError } from '../../http/errors.mjs';
import { configuredProductImages, productImageGroup, productImageUrl, resolveProductImage } from '../products/product-images.mjs';
import { isSupportedStoryBackground, isWallpaperBackground } from '../stories/background-service.mjs';

export const MAX_CAMPANHA_ROWS = 2000;
export const MAX_CAMPANHA_PRODUCTS = 50;
const headers = ['EAN', 'PREÇO', 'PREÇO DE', 'VIGENCIA'];

export function normalizeCampanhaBackgrounds(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Informe os backgrounds da campanha por formato.');
  const backgrounds = {};
  for (const [format, file] of Object.entries(value)) {
    if (!['stories', 'feed', 'indoor-h'].includes(format)) throw badRequest('Formato de background inválido.');
    if (file === null || file === '') continue;
    if (typeof file !== 'string' || file.length > 255 || /[\\/\u0000-\u001f]/.test(file)
      || !isSupportedStoryBackground(file) || isWallpaperBackground(file)) {
      throw badRequest('Selecione um background válido para a campanha.');
    }
    backgrounds[format] = file;
  }
  return backgrounds;
}

function campaignWithBackgrounds({ backgrounds_json, ...campaign }) {
  return { ...campaign, backgrounds: JSON.parse(backgrounds_json) };
}

export async function createCampanhaTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'VidaMix Studio';
  const sheet = workbook.addWorksheet('Campanha', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = [
    { header: headers[0], key: 'ean', width: 25, style: { numFmt: '@' } },
    { header: headers[1], key: 'price', width: 20, style: { numFmt: '#,##0.00' } },
    { header: headers[2], key: 'oldPrice', width: 20, style: { numFmt: '#,##0.00' } },
    { header: headers[3], key: 'month', width: 22, style: { numFmt: '@' } },
  ];
  sheet.getRow(1).height = 30;
  sheet.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF084F98' } };
    cell.alignment = { vertical: 'middle' };
  });
  sheet.getCell('A1').note = 'Código de barras do catálogo. Mantenha como texto para preservar zeros à esquerda.';
  sheet.getCell('B1').note = 'Preço da oferta em reais. Exemplo: 19,90. Apenas as duas primeiras casas decimais serão mantidas, sem arredondamento.';
  sheet.getCell('C1').note = 'Preço antigo opcional em reais. Deve ser maior que o preço final.';
  sheet.getCell('D1').note = 'Mês e ano no formato MM/AAAA. Exemplo: 10/2026. Use a mesma vigência em todas as linhas.';
  sheet.autoFilter = 'A1:D1';
  // Blank, formatted input rows: downloading the template never inserts fictitious products.
  for (let row = 2; row <= 101; row += 1) {
    sheet.getCell(row, 1).numFmt = '@';
    sheet.getCell(row, 2).numFmt = '#,##0.00';
    sheet.getCell(row, 2).dataValidation = { type: 'decimal', operator: 'greaterThan', formulae: [0], allowBlank: true,
      showErrorMessage: true, errorTitle: 'Preço inválido', error: 'Informe um preço maior que zero.' };
    sheet.getCell(row, 3).numFmt = '#,##0.00';
    sheet.getCell(row, 4).numFmt = '@';
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function priceCents(value) {
  let decimal;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0.01 || value >= 10000000) return null;
    decimal = String(value);
  } else {
    const text = String(value ?? '').trim().replace(/^R\$\s*/, '');
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(text)) return null;
    decimal = text.replaceAll('.', '').replace(',', '.');
  }
  // Slice decimal digits before converting to cents: multiplying a float first
  // could incorrectly truncate an exact price such as 0.29 to 28 cents.
  const [integer, fraction = ''] = decimal.split('.');
  const cents = Number(integer) * 100 + Number(fraction.slice(0, 2).padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 999999999 ? cents : null;
}

function cellValue(cell) {
  // Formulas and Excel error objects are rejected, including cached results.
  return typeof cell.value === 'object' && cell.value !== null && !(cell.value instanceof Date) ? null : cell.value;
}

const invalidPriceMessage = 'Informe um preço válido entre R$ 0,01 e R$ 9.999.999,99.';

export async function readCampanhaWorkbook(file) {
  if (!file || !/\.xlsx$/i.test(file.filename || '') || !file.buffer?.length) throw badRequest('Selecione uma planilha .xlsx.');
  if (file.buffer.length > 2_000_000) throw badRequest('A planilha deve ter até 2 MB.');
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(file.buffer); } catch { throw badRequest('Não foi possível ler o XLSX. Confira se o arquivo está válido e sem senha.'); }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw badRequest('A planilha está vazia.');
  const normalize = value => String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const sheetHeaders = [1, 2, 3, 4].map(index => normalize(sheet.getCell(1, index).value));
  const hasOldPrice = sheetHeaders[2] === normalize(headers[2]) && sheetHeaders[3] === normalize(headers[3]);
  const legacyHeaders = sheetHeaders[2] === normalize('VIGENCIA');
  if (sheetHeaders[0] !== normalize(headers[0]) || sheetHeaders[1] !== normalize(headers[1]) || (!hasOldPrice && !legacyHeaders)) {
    throw badRequest('A primeira linha deve conter EAN, PREÇO, PREÇO DE (opcional) e VIGENCIA. Baixe o modelo atualizado.');
  }
  if (sheet.rowCount > MAX_CAMPANHA_ROWS + 1) throw badRequest(`Use no máximo ${MAX_CAMPANHA_ROWS} linhas de produtos.`);
  if (workbook.worksheets.slice(1).some(other => other.actualRowCount > 0)) throw badRequest('Use apenas uma aba preenchida por importação.');
  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1 || !row.values.slice(1).some(value => value !== null && String(value).trim() !== '')) return;
    const eanCell = row.getCell(1);
    let ean = String(cellValue(eanCell) ?? '').trim();
    if (typeof eanCell.value === 'number' && /^0{8,14}$/.test(eanCell.numFmt || '')) ean = ean.padStart(eanCell.numFmt.length, '0');
    let month = cellValue(row.getCell(hasOldPrice ? 4 : 3));
    if (month instanceof Date && month.getUTCDate() === 1) month = `${String(month.getUTCMonth() + 1).padStart(2, '0')}/${month.getUTCFullYear()}`;
    const rawPrice = cellValue(row.getCell(2));
    const cents = priceCents(rawPrice);
    const oldCell = hasOldPrice ? row.getCell(3) : null;
    const oldCellFilled = Boolean(oldCell && oldCell.value !== null && oldCell.value !== undefined && String(oldCell.value).trim() !== '');
    const oldRaw = oldCellFilled ? cellValue(oldCell) : null;
    const oldPriceCents = oldCellFilled ? priceCents(oldRaw) : null;
    rows.push({ line: number, ean, priceCents: cents, oldPriceCents, month: String(month ?? '').trim(),
      ...(cents === null ? { priceError: invalidPriceMessage } : {}),
      ...(oldCellFilled && oldPriceCents === null ? { oldPriceError: 'Informe um preço antigo válido.' } : {}) });
  });
  if (!rows.length) throw badRequest('Preencha pelo menos um produto antes de importar.');
  return rows;
}

export function createCampanhaService({ database, imagesDirectory }) {
  function validate(rows) {
    const findProduct = database.prepare(`SELECT id, nome FROM products WHERE ean = ?
      ORDER BY CASE WHEN status = 'ativo' THEN 0 ELSE 1 END, id LIMIT 1`);
    const items = [], missing = [], errors = [], seen = new Set();
    let month = null;
    for (const row of rows) {
      const previousErrors = errors.length;
      if (!/^\d{8,14}$/.test(row.ean)) errors.push({ line: row.line, message: 'EAN deve conter de 8 a 14 dígitos.' });
      if (!Number.isSafeInteger(row.priceCents) || row.priceCents <= 0 || row.priceCents > 999999999) {
        errors.push({ line: row.line, message: row.priceError || invalidPriceMessage });
      }
      if (row.oldPriceError) errors.push({ line: row.line, message: row.oldPriceError });
      if (row.oldPriceCents !== null && row.oldPriceCents !== undefined
        && (!Number.isSafeInteger(row.oldPriceCents) || row.oldPriceCents <= row.priceCents || row.oldPriceCents > 999999999)) {
        errors.push({ line: row.line, message: row.oldPriceError || 'O preço antigo deve ser maior que o preço final.' });
      }
      if (!/^(0[1-9]|1[0-2])\/(20\d{2}|21\d{2})$/.test(row.month)) errors.push({ line: row.line, message: 'Vigência inválida. Use MM/AAAA, por exemplo 10/2026.' });
      else if (month && row.month !== month) errors.push({ line: row.line, message: `Vigência ${row.month} diferente da campanha (${month}). Esta linha será ignorada.` });
      if (seen.has(row.ean)) errors.push({ line: row.line, message: `EAN ${row.ean} repetido na planilha.` });
      const product = /^\d{8,14}$/.test(row.ean) ? findProduct.get(row.ean) : null;
      if (!product && /^\d{8,14}$/.test(row.ean)) missing.push({ line: row.line, ean: row.ean });
      // Only accepted rows reserve the EAN and the campaign month. An invalid
      // occurrence must not prevent a later correct row from being imported.
      if (product && errors.length === previousErrors) {
        month ??= row.month;
        seen.add(row.ean);
        items.push({ ...row, productId: product.id, name: product.nome });
      }
    }
    return { valid: items.length > 0, total: rows.length, month, items, missing, errors,
      skippedCount: rows.length - items.length };
  }

  function list(user = { role: 'admin' }) {
    const ownFilter = user?.role === 'admin' ? 'WHERE c.owner_user_id IS NULL' : 'WHERE c.owner_user_id IS NULL OR c.owner_user_id = ?';
    const rows = database.prepare(`SELECT c.id, c.name, c.month, c.backgrounds_json, c.owner_user_id AS ownerUserId,
      c.created_at AS createdAt, COUNT(i.id) AS productCount FROM revista_campaigns c
      LEFT JOIN revista_items i ON i.campaign_id = c.id ${ownFilter}
      GROUP BY c.id ORDER BY c.id DESC`).all(...(user?.role === 'admin' ? [] : [String(user?.id || '')]));
    return rows.map(row => ({ ...campaignWithBackgrounds(row), isOwn: row.ownerUserId === String(user?.id || '') }));
  }
  function get(id, user = { role: 'admin' }) {
    const campaign = database.prepare('SELECT id, name, month, backgrounds_json, owner_user_id AS ownerUserId, created_at AS createdAt FROM revista_campaigns WHERE id = ?').get(id);
    if (!campaign) return null;
    if ((user?.role === 'admin' && campaign.ownerUserId !== null)
      || (user?.role !== 'admin' && campaign.ownerUserId !== null && campaign.ownerUserId !== String(user?.id || ''))) return null;
    return { ...campaignWithBackgrounds(campaign), isOwn: campaign.ownerUserId === String(user?.id || ''), items: database.prepare(`SELECT product_id AS productId, ean, name, price_cents AS priceCents,
      old_price_cents AS oldPriceCents
      FROM revista_items WHERE campaign_id = ? ORDER BY id`).all(id) };
  }
  function activeCampaigns(user = { role: 'admin' }, now = new Date()) {
    const month = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo', month: '2-digit', year: 'numeric',
    }).format(now);
    const personal = user?.role === 'cliente' ? ' OR owner_user_id = ?' : '';
    const campaigns = database.prepare(`SELECT id, name, month, backgrounds_json, owner_user_id AS ownerUserId FROM revista_campaigns
      WHERE ((month = ? AND owner_user_id IS NULL)${personal})
      AND EXISTS (SELECT 1 FROM revista_items WHERE campaign_id = revista_campaigns.id) ORDER BY owner_user_id IS NULL, id DESC`)
      .all(...(user?.role === 'cliente' ? [month, String(user.id)] : [month]));
    const defaults = configuredProductImages(database);
    return campaigns.map(campaign => {
      const items = database.prepare(`SELECT i.product_id AS productId, i.ean, i.name, i.price_cents AS priceCents,
      i.old_price_cents AS oldPriceCents,
      p.subtitulo AS description, p.fabricante AS manufacturer, p.status, p.imagem_arquivo AS imageFile, p.grupo, p.generico
      FROM revista_items i LEFT JOIN products p ON p.id = i.product_id
      WHERE i.campaign_id = ? ORDER BY i.id`).all(campaign.id).map(({ imageFile, status, grupo, generico, ...item }) => {
      const image = resolveProductImage(imagesDirectory, defaults[productImageGroup({ grupo, generico })] || imageFile);
      return { ...item, imageUrl: image ? productImageUrl(image, imagesDirectory) : null,
        available: Boolean(item.productId && status === 'ativo' && image) };
    });
      return { ...campaignWithBackgrounds(campaign), isOwn: campaign.ownerUserId === String(user?.id || ''), items };
    });
  }
  function create(rows, name, backgrounds = {}) {
    // Recheck catalogue membership when saving, even after a successful preview.
    const report = validate(rows);
    if (!report.valid) return { report };
    const backgroundJson = JSON.stringify(normalizeCampanhaBackgrounds(backgrounds));
    const title = String(name || `Campanha ${report.month}`).trim();
    if (!title || title.length > 120) throw badRequest('O nome da campanha deve ter entre 1 e 120 caracteres.');
    const hash = createHash('sha256').update(JSON.stringify(report.items.map(({ ean, priceCents, oldPriceCents, month }) => ({
      ean, priceCents, month, ...(oldPriceCents ? { oldPriceCents } : {}),
    })).sort((a, b) => a.ean.localeCompare(b.ean)))).digest('hex');
    const existing = database.prepare('SELECT id FROM revista_campaigns WHERE import_hash = ?').get(hash);
    if (existing) return { campaign: get(existing.id), existing: true, skippedCount: report.skippedCount };
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = database.prepare('INSERT INTO revista_campaigns (name, month, import_hash, backgrounds_json, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(title, report.month, hash, backgroundJson, new Date().toISOString());
      const id = Number(result.lastInsertRowid);
      const insert = database.prepare('INSERT INTO revista_items (campaign_id, product_id, ean, name, price_cents, old_price_cents) VALUES (?, ?, ?, ?, ?, ?)');
      for (const item of report.items) insert.run(id, item.productId, item.ean, item.name, item.priceCents, item.oldPriceCents || null);
      database.exec('COMMIT');
      return { campaign: get(id), existing: false, skippedCount: report.skippedCount };
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  function createPersonal(payload, user) {
    if (!user?.id || user.role !== 'cliente') throw new HttpError(403, 'Apenas usuários normais podem criar uma campanha pessoal.');
    if (!Array.isArray(payload?.items) || !payload.items.length) throw badRequest('Selecione ao menos um produto para a campanha.');
    if (payload.items.length > MAX_CAMPANHA_PRODUCTS) throw badRequest(`Uma campanha pessoal pode ter no máximo ${MAX_CAMPANHA_PRODUCTS} produtos.`);
    const month = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', month: '2-digit', year: 'numeric' }).format(new Date());
    const title = String(payload.name || `Minha campanha ${month}`).trim();
    if (!title || title.length > 120) throw badRequest('O nome da campanha deve ter entre 1 e 120 caracteres.');
    const seen = new Set();
    const seenEans = new Set();
    const defaults = configuredProductImages(database);
    const items = payload.items.map((entry, index) => {
      const productId = Number(entry?.productId);
      if (!Number.isSafeInteger(productId) || productId <= 0 || seen.has(productId)) throw badRequest('Cada produto deve ser válido e aparecer apenas uma vez.');
      seen.add(productId);
      if (!Number.isSafeInteger(entry.priceCents) || entry.priceCents <= 0 || entry.priceCents > 999999999) throw badRequest(`Informe um preço final válido para o produto ${index + 1}.`);
      const oldPriceCents = entry.oldPriceCents === null || entry.oldPriceCents === undefined || entry.oldPriceCents === '' ? null : Number(entry.oldPriceCents);
      if (oldPriceCents !== null && (!Number.isSafeInteger(oldPriceCents) || oldPriceCents <= entry.priceCents || oldPriceCents > 999999999)) throw badRequest(`O preço antigo do produto ${index + 1} deve ser maior que o preço final.`);
      const product = database.prepare("SELECT id, nome, ean, imagem_arquivo AS imageFile, grupo, generico FROM products WHERE id = ? AND status = 'ativo'").get(productId);
      if (!product || !/^\d{8,14}$/.test(String(product.ean || ''))) throw badRequest(`O produto ${index + 1} não está disponível no catálogo.`);
      if (!resolveProductImage(imagesDirectory, defaults[productImageGroup(product)] || product.imageFile)) throw badRequest(`O produto ${product.nome} não tem uma imagem disponível para criar artes.`);
      if (seenEans.has(product.ean)) throw badRequest(`O código ${product.ean} aparece mais de uma vez no catálogo; selecione apenas um destes produtos.`);
      seenEans.add(product.ean);
      return { ...product, priceCents: entry.priceCents, oldPriceCents };
    });
    const owner = String(user.id);
    const hash = createHash('sha256').update(JSON.stringify({ owner, title, month, items })).digest('hex');
    database.exec('BEGIN IMMEDIATE');
    try {
      if (database.prepare('SELECT id FROM revista_campaigns WHERE owner_user_id = ?').get(owner)) throw new HttpError(409, 'Você já tem uma campanha. Remova a atual antes de criar outra.');
      const result = database.prepare('INSERT INTO revista_campaigns (name, month, import_hash, backgrounds_json, owner_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(title, month, hash, '{}', owner, new Date().toISOString());
      const id = Number(result.lastInsertRowid);
      const insert = database.prepare('INSERT INTO revista_items (campaign_id, product_id, ean, name, price_cents, old_price_cents) VALUES (?, ?, ?, ?, ?, ?)');
      for (const item of items) insert.run(id, item.id, item.ean, item.nome, item.priceCents, item.oldPriceCents);
      database.exec('COMMIT');
      return { campaign: get(id, user), existing: false };
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  function updateBackgrounds(id, backgrounds) {
    const value = JSON.stringify(normalizeCampanhaBackgrounds(backgrounds));
    const result = database.prepare('UPDATE revista_campaigns SET backgrounds_json = ? WHERE id = ?').run(value, id);
    return result.changes ? get(id) : null;
  }
  function remove(id, user = { role: 'admin' }) {
    const campaign = database.prepare('SELECT id, owner_user_id AS ownerUserId FROM revista_campaigns WHERE id = ?').get(id);
    if (!campaign) return false;
    if ((user?.role === 'admin' && campaign.ownerUserId !== null)
      || (user?.role !== 'admin' && campaign.ownerUserId !== String(user?.id || ''))) return false;
    database.exec('BEGIN IMMEDIATE');
    try {
      database.prepare('DELETE FROM revista_items WHERE campaign_id = ?').run(id);
      database.prepare('DELETE FROM revista_campaigns WHERE id = ?').run(id);
      database.exec('COMMIT');
      return true;
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  function active(user = { role: 'admin' }, now = new Date()) {
    if (user instanceof Date) return activeCampaigns({ role: 'admin' }, user)[0] || null;
    return activeCampaigns(user, now)[0] || null;
  }
  return { validate, list, get, active, activeCampaigns, create, createPersonal, updateBackgrounds, remove };
}
