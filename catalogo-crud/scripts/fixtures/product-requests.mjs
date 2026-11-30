import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashSync } from 'bcryptjs';
import { createApplication } from '../../src/app.mjs';
import { loadConfig } from '../../src/config.mjs';
import { initializeSchema } from '../../src/database/catalog-database.mjs';
import { createAuthService } from '../../src/modules/auth/auth-service.mjs';
import { createProductService } from '../../src/modules/products/product-service.mjs';
import { createProductRequestService } from '../../src/modules/product-requests/product-request-service.mjs';

export const password = 'Senha apenas para teste 123!';
const passwordHash = hashSync(password, 4);
export const customer = { id: '2', name: 'Cliente de teste', role: 'cliente' };
export const admin = { id: '1', name: 'Administrador de teste', role: 'admin' };

// This fixture never reads .env or connects to the real user directory/catalogue.
export async function requestFixture({ persistent = false } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'vidamix-product-requests-'));
  const config = { ...loadConfig({ NODE_ENV: 'test' }), storageDirectory: directory,
    imagesDirectory: path.join(directory, 'images'), storyBackgroundsDirectory: directory,
    feedBackgroundsDirectory: directory, indoorBackgroundsDirectory: directory,
    auth: { sessionDurationMs: 28_800_000, secureCookies: false, trustProxy: false, origin: '' } };
  await mkdir(config.imagesDirectory);
  const filename = path.join(directory, 'requests.sqlite');
  const database = new DatabaseSync(persistent ? filename : ':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  initializeSchema(database);
  const productService = createProductService({ database, imagesDirectory: config.imagesDirectory });
  const service = createProductRequestService({ database, productService, imagesDirectory: config.imagesDirectory });
  const records = [admin, customer, { id: '3', name: 'Outro cliente', role: 'cliente' }]
    .map(user => ({ ...user, email: `${user.id}@example.test`, passwordHash, active: true }));
  const authService = createAuthService({ database, config, users: {
    async findByEmail(email) { return records.find(user => user.email === email) || null; },
    async findById(id) { return records.find(user => user.id === String(id)) || null; },
  } });
  const errors = [];
  const faults = { listUnavailable: false };
  const handler = createApplication({ config, database, authService, logger: { error: error => errors.push(error) } });
  const server = createServer((request, response) => {
    if (faults.listUnavailable && request.method === 'GET' && request.url.split('?')[0] === '/api/product-requests') {
      response.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ error: 'Consulta temporariamente indisponível.' }));
      return;
    }
    handler(request, response);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = (url, options = {}) => fetch(origin + url, { redirect: 'manual', ...options });
  async function login(id = '2') {
    const response = await request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ email: `${id}@example.test`, password }) });
    if (!response.ok) throw new Error('Fixture login failed');
    const data = await response.json();
    return { Cookie: response.headers.get('set-cookie').split(';')[0], Origin: origin, 'X-CSRF-Token': data.csrfToken };
  }
  async function close() {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    database.close();
    if (path.dirname(directory) === path.resolve(tmpdir()) && path.basename(directory).startsWith('vidamix-product-requests-')) {
      await rm(directory, { recursive: true, force: true });
    }
  }
  return { directory, filename, config, database, productService, service, origin, request, login, close, errors, faults };
}
