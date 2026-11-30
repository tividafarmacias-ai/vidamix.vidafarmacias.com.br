import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { badRequest, HttpError } from '../../http/errors.mjs';
import { referenceKey } from '../products/product-references.mjs';

const fields = Object.freeze({ nome: 255, ean: 64, subtitulo: 500, fabricante: 255,
  categoria_produtos: 255, grupo: 40, principio_ativo: 255, observacoes: 4000 });
const statuses = ['pendente', 'aprovado', 'cancelado'];
const columns = `id, user_id, user_name, data_json, status, product_id, review_note,
  reviewed_by, reviewed_by_name, created_at, reviewed_at, (image IS NOT NULL) AS has_image,
  (SELECT nome FROM products WHERE products.id = product_requests.product_id) AS product_name`;

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest('Envie os dados da solicitação.');
  return value;
}

function text(value, field, max) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw badRequest(`O campo ${field} deve conter texto.`);
  const result = value.trim();
  if (result.length > max) throw badRequest(`O campo ${field} deve ter até ${max} caracteres.`);
  return result || null;
}

function sanitize(payload) {
  object(payload);
  return Object.fromEntries(Object.entries(fields).map(([field, max]) => [field, text(payload[field], field, max)]));
}

function requireUser(user) {
  if (!user?.id || !['admin', 'cliente'].includes(user.role)) throw new HttpError(403, 'Acesso não permitido.');
}

function requireAdmin(user) {
  requireUser(user);
  if (user.role !== 'admin') throw new HttpError(403, 'Apenas administradores podem analisar solicitações.');
}

function serialize(row, user) {
  if (!row) return null;
  return { id: row.id, data: JSON.parse(row.data_json), status: row.status, productId: row.product_id, productName: row.product_name,
    imageUrl: row.has_image ? `/api/product-requests/${row.id}/image` : null,
    createdAt: row.created_at, reviewedAt: row.reviewed_at, reviewNote: row.review_note,
    ...(user.role === 'admin' ? { requester: { id: row.user_id, name: row.user_name },
      reviewer: row.reviewed_by ? { id: row.reviewed_by, name: row.reviewed_by_name } : null } : {}) };
}

async function readImage(file) {
  if (!file) return null;
  if (!file.buffer?.length) throw badRequest('A foto enviada está vazia.');
  if (file.buffer.length > 10_000_000) throw badRequest('A foto deve ter até 10 MB.');
  try {
    // Decode and re-encode untrusted uploads: strip metadata and reject SVG/HTML.
    const image = sharp(file.buffer, { limitInputPixels: 40_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp', 'avif'].includes(metadata.format)) throw new Error('format');
    return await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90 }).toBuffer();
  } catch {
    throw badRequest('Envie uma foto válida em JPG, PNG, WebP ou AVIF, com até 40 megapixels.');
  }
}

export function createProductRequestService({ database, productService, imagesDirectory }) {
  function rowFor(user, id, { image = false } = {}) {
    requireUser(user);
    if (!/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) return null;
    return database.prepare(`SELECT ${image ? 'image' : columns} FROM product_requests WHERE id = ?
      ${user.role === 'admin' ? '' : 'AND user_id = ?'}`)
      .get(Number(id), ...(user.role === 'admin' ? [] : [String(user.id)])) || null;
  }

  function pending(user, id) {
    const row = rowFor(user, id);
    if (!row) throw new HttpError(404, 'Solicitação não encontrada.');
    if (row.status !== 'pendente') throw new HttpError(409, 'Esta solicitação já foi analisada. Atualize a lista.');
    return row;
  }

  async function create(user, payload, file = null) {
    requireUser(user);
    const data = sanitize(payload);
    if (!Object.values(data).some(Boolean) && !file) throw badRequest('Informe ao menos um dado do produto ou envie uma foto.');
    const image = await readImage(file);
    const result = database.prepare(`INSERT INTO product_requests (user_id, user_name, data_json, image, created_at)
      VALUES (?, ?, ?, ?, ?)`).run(String(user.id), user.name || 'Cliente', JSON.stringify(data), image, new Date().toISOString());
    return get(user, Number(result.lastInsertRowid));
  }

  function get(user, id) { return serialize(rowFor(user, id), user); }

  function list(user, params = new URLSearchParams()) {
    requireUser(user);
    const status = params.get('status') || '';
    if (status && !statuses.includes(status)) throw badRequest('Status de solicitação inválido.');
    const requestedPage = Number(params.get('page') || 1);
    const requestedSize = Number(params.get('pageSize') || 20);
    const pageSize = Number.isSafeInteger(requestedSize) ? Math.max(1, Math.min(50, requestedSize)) : 20;
    const owner = user.role === 'admin' ? '1 = 1' : 'user_id = ?';
    const values = user.role === 'admin' ? [] : [String(user.id)];
    const counts = Object.fromEntries(statuses.map(item => [item, 0]));
    for (const row of database.prepare(`SELECT status, COUNT(*) AS total FROM product_requests WHERE ${owner} GROUP BY status`).all(...values)) {
      counts[row.status] = row.total;
    }
    const total = status ? counts[status] : Object.values(counts).reduce((sum, count) => sum + count, 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Number.isSafeInteger(requestedPage) ? Math.min(totalPages, Math.max(1, requestedPage)) : 1;
    const rows = database.prepare(`SELECT ${columns} FROM product_requests WHERE ${owner} ${status ? 'AND status = ?' : ''}
      ORDER BY id DESC LIMIT ? OFFSET ?`).all(...values, ...(status ? [status] : []), pageSize, (page - 1) * pageSize);
    return { items: rows.map(row => serialize(row, user)), counts, pagination: { page, pageSize, total, totalPages } };
  }

  function review(id, user, status, note, productId = null) {
    database.prepare(`UPDATE product_requests SET status = ?, product_id = ?, review_note = ?, reviewed_by = ?,
      reviewed_by_name = ?, reviewed_at = ? WHERE id = ? AND status = 'pendente'`)
      .run(status, productId, note, String(user.id), user.name || 'Administrador', new Date().toISOString(), Number(id));
  }

  async function approve(user, id, payload) {
    requireAdmin(user);
    const row = pending(user, id);
    object(payload);
    const data = sanitize({ ...JSON.parse(row.data_json), ...object(payload.product || {}) });
    const note = text(payload.reviewNote, 'mensagem ao cliente', 2000);
    if (!data.nome) throw badRequest('Complete o nome do produto antes de aprovar.');
    if (data.ean && !/^\d{8,14}$/.test(data.ean)) throw badRequest('O EAN do cadastro deve ter de 8 a 14 dígitos, ou ficar vazio.');
    // Prepare the file before the synchronous transaction, without holding a DB lock across await.
    let imageFile = null;
    try {
      const image = row.has_image ? rowFor(user, id, { image: true }).image : null;
      if (image) {
        imageFile = `imagens/solicitacao-${id}-${randomUUID()}.webp`;
        await fs.mkdir(path.join(imagesDirectory, 'imagens'), { recursive: true });
        await fs.writeFile(path.join(imagesDirectory, imageFile), image, { flag: 'wx' });
      }
      productService.listManufacturers(); // Seed legacy names before the transaction.
      database.exec('BEGIN IMMEDIATE');
      try {
        pending(user, id); // Another administrator may have decided while the image was being saved.
        if (data.ean && database.prepare('SELECT id FROM products WHERE ean = ?').get(data.ean)) {
          throw new HttpError(409, 'Já existe um produto com este EAN. Confira o catálogo antes de aprovar.');
        }
        if (data.fabricante) {
          const existing = database.prepare('SELECT nome FROM manufacturers WHERE name_key = ?').get(referenceKey(data.fabricante));
          data.fabricante = existing?.nome || productService.createManufacturer({ nome: data.fabricante }).nome;
        }
        const { observacoes, ...productData } = data;
        const product = productService.createProduct({ ...productData, imagem_arquivo: imageFile });
        review(id, user, 'aprovado', note, product.id);
        const result = get(user, id);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      if (imageFile) await fs.unlink(path.join(imagesDirectory, imageFile)).catch(() => {});
      throw error;
    }
  }

  function cancel(user, id, payload) {
    requireAdmin(user);
    object(payload);
    const note = text(payload.reviewNote, 'mensagem ao cliente', 2000);
    database.exec('BEGIN IMMEDIATE');
    try {
      pending(user, id);
      review(id, user, 'cancelado', note);
      const result = get(user, id);
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  return { create, list, get, approve, cancel, getImage: (user, id) => rowFor(user, id, { image: true })?.image || null };
}
