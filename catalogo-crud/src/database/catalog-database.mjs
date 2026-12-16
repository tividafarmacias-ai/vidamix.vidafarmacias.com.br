import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function nowSqlTimestamp() {
  return new Date().toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
}

export function initializeSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS created_artworks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      format TEXT NOT NULL,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      content BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_created_artworks_user ON created_artworks(user_id, id DESC);

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY,
      nome TEXT NOT NULL,
      subtitulo TEXT,
      caracteres TEXT,
      grupo TEXT,
      principio_ativo TEXT,
      ms TEXT,
      fabricante TEXT,
      categoria_id INTEGER,
      categoria_produtos TEXT,
      categoria_nome TEXT,
      frases_encarte TEXT,
      status TEXT NOT NULL DEFAULT 'ativo',
      data_vigencia_inicio TEXT,
      data_vigencia_fim TEXT,
      generico INTEGER NOT NULL DEFAULT 0,
      produto_destaque INTEGER NOT NULL DEFAULT 0,
      ean TEXT,
      direcao_imagem TEXT,
      imagem_url TEXT,
      imagem_arquivo TEXT,
      imagem_status TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_nome ON products(nome);
    CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    CREATE INDEX IF NOT EXISTS idx_products_categoria ON products(categoria_produtos);
    CREATE INDEX IF NOT EXISTS idx_products_ean ON products(ean);

    CREATE TABLE IF NOT EXISTS product_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      data_json TEXT NOT NULL,
      image BLOB,
      status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente', 'aprovado', 'cancelado')),
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      review_note TEXT,
      reviewed_by TEXT,
      reviewed_by_name TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_product_requests_user ON product_requests(user_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_product_requests_status ON product_requests(status, id DESC);

    CREATE TABLE IF NOT EXISTS manufacturers (
      id INTEGER PRIMARY KEY,
      nome TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS revista_campaigns (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      month TEXT NOT NULL,
      import_hash TEXT NOT NULL UNIQUE,
      backgrounds_json TEXT NOT NULL DEFAULT '{}',
      owner_user_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS revista_items (
      id INTEGER PRIMARY KEY,
      campaign_id INTEGER NOT NULL REFERENCES revista_campaigns(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      ean TEXT NOT NULL,
      name TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK(price_cents > 0),
      old_price_cents INTEGER CHECK(old_price_cents IS NULL OR old_price_cents > 0),
      UNIQUE(campaign_id, ean)
    );
  `);
  if (!database.prepare('PRAGMA table_info(revista_campaigns)').all().some(column => column.name === 'backgrounds_json')) {
    database.exec("ALTER TABLE revista_campaigns ADD COLUMN backgrounds_json TEXT NOT NULL DEFAULT '{}'");
  }
  if (!database.prepare('PRAGMA table_info(revista_campaigns)').all().some(column => column.name === 'owner_user_id')) {
    database.exec('ALTER TABLE revista_campaigns ADD COLUMN owner_user_id TEXT');
  }
  if (!database.prepare('PRAGMA table_info(revista_items)').all().some(column => column.name === 'old_price_cents')) {
    database.exec('ALTER TABLE revista_items ADD COLUMN old_price_cents INTEGER');
  }
  database.exec('CREATE INDEX IF NOT EXISTS idx_revista_campaigns_owner ON revista_campaigns(owner_user_id)');
}

async function importCatalogIfNeeded(database, config) {
  const existing = database.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (existing > 0) return;

  if (!existsSync(config.sourceCatalogPath)) {
    throw new Error(`Arquivo de catálogo não encontrado: ${config.sourceCatalogPath}`);
  }
  if (!existsSync(config.sourceManifestPath)) {
    throw new Error(`Manifesto de imagens não encontrado: ${config.sourceManifestPath}`);
  }

  console.log('Importando o catálogo inicial para SQLite...');
  const [catalogContent, manifestContent] = await Promise.all([
    fs.readFile(config.sourceCatalogPath, 'utf8'),
    fs.readFile(config.sourceManifestPath, 'utf8'),
  ]);
  const catalog = JSON.parse(catalogContent);
  const manifest = JSON.parse(manifestContent);

  if (!Array.isArray(catalog.produtos) || !Array.isArray(manifest.produtos)) {
    throw new Error('O catálogo ou o manifesto possui um formato inválido.');
  }

  const imagesByProductId = new Map(
    manifest.produtos.map((entry) => [
      Number(entry.produto_id),
      ['baixado', 'existente'].includes(entry.status)
        ? { arquivo: entry.arquivo, status: entry.status }
        : { arquivo: null, status: entry.status || 'sem_imagem' },
    ]),
  );

  const insert = database.prepare(`
    INSERT INTO products (
      id, nome, subtitulo, caracteres, grupo, principio_ativo, ms, fabricante,
      categoria_id, categoria_produtos, categoria_nome, frases_encarte, status,
      data_vigencia_inicio, data_vigencia_fim, generico, produto_destaque, ean,
      direcao_imagem, imagem_url, imagem_arquivo, imagem_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  database.exec('BEGIN');
  try {
    for (const product of catalog.produtos) {
      const image = imagesByProductId.get(Number(product.id)) || { arquivo: null, status: 'sem_imagem' };
      insert.run(
        Number(product.id),
        product.nome || 'Produto sem nome',
        product.subtitulo ?? null,
        product.caracteres ?? null,
        product.grupo ?? null,
        product.principio_ativo ?? null,
        product.ms ?? null,
        product.fabricante ?? null,
        product.categoria_id ?? null,
        product.categoria_produtos ?? null,
        product.categoria_nome ?? null,
        product.frases_encarte ?? null,
        product.status || 'ativo',
        product.data_vigencia_inicio ?? null,
        product.data_vigencia_fim ?? null,
        product.generico ? 1 : 0,
        product.produto_destaque ? 1 : 0,
        product.ean ?? null,
        product.direcao_imagem ?? null,
        product.imagem_url ?? null,
        image.arquivo,
        image.status,
        product.created_at || nowSqlTimestamp(),
        product.updated_at || nowSqlTimestamp(),
      );
    }

    database.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'catalog_imported_at',
      new Date().toISOString(),
    );
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  console.log(`${catalog.produtos.length} produtos importados.`);
}

export async function initializeCatalogDatabase(config) {
  await fs.mkdir(path.dirname(config.databasePath), { recursive: true });

  const database = new DatabaseSync(config.databasePath);
  try {
    database.exec('PRAGMA journal_mode = WAL');
    database.exec('PRAGMA busy_timeout = 5000');
    database.exec('PRAGMA foreign_keys = ON');
    initializeSchema(database);
    await importCatalogIfNeeded(database, config);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
