import { badRequest } from '../http/errors.mjs';
import { defaultSecurityHeaders, readJsonBody, readMultipartFormData, sendError, sendJson } from '../http/response.mjs';

export function registerProductRequestRoutes(router, service) {
  router.get('/api/product-requests', ({ session, url, response }) => {
    sendJson(response, 200, service.list(session.user, url.searchParams));
  });
  router.get('/api/product-requests/:id', ({ session, params, response }) => {
    const item = service.get(session.user, params.id);
    if (!item) return sendError(response, 404, 'Solicitação não encontrada.');
    sendJson(response, 200, item);
  });
  for (const method of ['GET', 'HEAD']) router.add(method, '/api/product-requests/:id/image', ({ session, params, request, response }) => {
    const image = service.getImage(session.user, params.id);
    if (!image) return sendError(response, 404, 'Foto não encontrada.');
    response.writeHead(200, { ...defaultSecurityHeaders, 'Content-Type': 'image/webp',
      'Content-Length': image.length, 'Cache-Control': 'private, no-store' });
    response.end(request.method === 'HEAD' ? undefined : Buffer.from(image));
  });
  router.post('/api/product-requests', async ({ session, request, response }) => {
    let data, file;
    if (String(request.headers['content-type']).toLowerCase().startsWith('multipart/form-data')) {
      const { fields, files } = await readMultipartFormData(request, { maxBytes: 10_100_000, tooLargeMessage: 'A foto deve ter até 10 MB.' });
      if (files.length > 1 || files.some(item => item.fieldName !== 'image')) throw badRequest('Envie apenas uma foto no campo image.');
      data = fields;
      file = files[0];
    } else data = await readJsonBody(request, { maxBytes: 40_000 });
    sendJson(response, 201, await service.create(session.user, data, file));
  });
  for (const action of ['approve', 'cancel']) router.post(`/api/product-requests/:id/${action}`, async ({ session, params, request, response }) => {
    const body = await readJsonBody(request, { maxBytes: 40_000 });
    sendJson(response, 200, await service[action](session.user, params.id, body));
  });
}
