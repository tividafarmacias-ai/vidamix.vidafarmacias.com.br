import { readJsonBody, readMultipartFormData, sendError, sendJson, sendNoContent, sendRevalidatedJson } from '../http/response.mjs';
import { createRouter } from '../http/router.mjs';
import { defaultSecurityHeaders } from '../http/response.mjs';
import { createCampanhaTemplate, readCampanhaWorkbook, normalizeCampanhaBackgrounds } from '../modules/campanha/campanha-service.mjs';
import { badRequest } from '../http/errors.mjs';
import { registerArtworkRoutes } from './artwork-routes.mjs';
import { registerProductRequestRoutes } from './product-request-routes.mjs';

const backgroundFormatMap = Object.freeze({
  stories: 'stories',
  feed: 'feed',
  'indoor-h': 'indoor-h',
});

function getBackgroundManager(managers, format) {
  const normalized = backgroundFormatMap[format];
  return normalized ? managers[normalized] : null;
}

function getRequestedProductId(productService, value) {
  return productService.productId(value);
}

export function createApiRouter({ productService, productRequestService, storyBackgroundService, feedBackgroundService, indoorBackgroundService, precificadorThemeService, backgroundManagers = {}, campanhaService, artworkService, storeProfileService }) {
  const router = createRouter();
  registerArtworkRoutes(router, artworkService);
  registerProductRequestRoutes(router, productRequestService);
  router.get('/api/account/store', async ({ session, response }) => {
    const store = await storeProfileService.get(session.user.id);
    sendJson(response, 200, { store });
  });
  router.put('/api/account/store', async ({ request, session, response }) => {
    const store = await storeProfileService.update(session.user.id, await readJsonBody(request, { maxBytes: 16384 }));
    if (!store) return sendError(response, 404, 'Conta nÃ£o encontrada.');
    sendJson(response, 200, { store });
  });
  const backgroundServices = { stories: storyBackgroundService, feed: feedBackgroundService, 'indoor-h': indoorBackgroundService };
  async function validateCampanhaBackgrounds(value) {
    const backgrounds = normalizeCampanhaBackgrounds(value);
    await Promise.all(Object.entries(backgrounds).map(async ([format, file]) => {
      const options = await backgroundServices[format].listStoryBackgrounds();
      if (!options.some(option => option.arquivo === file)) {
        throw badRequest('Um dos backgrounds selecionados não está mais disponível neste formato. Atualize os fundos e escolha novamente.');
      }
    }));
    return backgrounds;
  }

  router.get('/api/campanhas/template', async ({ response }) => {
    const buffer = await createCampanhaTemplate();
    response.writeHead(200, { ...defaultSecurityHeaders,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="modelo-campanha.xlsx"',
      'Content-Length': buffer.length, 'Cache-Control': 'no-store' });
    response.end(buffer);
  });
  router.get('/api/campanhas', ({ response, session }) => sendJson(response, 200, { items: campanhaService.list(session.user) }));
  router.get('/api/campanhas/active', ({ response, session }) => {
    const campaigns = campanhaService.activeCampaigns(session.user);
    sendJson(response, 200, { campaign: campaigns[0] || null, campaigns });
  });
  router.get('/api/campanhas/active/products/:id', ({ params, url, response, session }) => {
    const campaign = campanhaService.activeCampaigns(session.user).find(item => item.id === Number(url.searchParams.get('campaignId')));
    const item = campaign
      ? campaign.items.find(item => item.productId === Number(params.id) && item.available) : null;
    const product = item ? productService.getProduct(item.productId) : null;
    if (!product) return sendError(response, 404, 'Esta oferta não está mais disponível. Volte à Central para escolher uma oferta atual.');
    sendJson(response, 200, { product, priceCents: item.priceCents, oldPriceCents: item.oldPriceCents, campaignName: campaign.name, backgrounds: campaign.backgrounds });
  });
  router.get('/api/campanhas/:id', ({ params, response, session }) => {
    const campaign = /^\d+$/.test(params.id) ? campanhaService.get(Number(params.id), session.user) : null;
    if (!campaign) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, campaign);
  });
  router.delete('/api/campanhas/:id', ({ params, response, session }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
    if (!id || !campanhaService.remove(id, session.user)) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, { id, removed: true });
  });
  router.put('/api/campanhas/:id/backgrounds', async ({ params, request, response }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
    if (!id || !campanhaService.get(id)) return sendError(response, 404, 'Campanha não encontrada.');
    const body = await readJsonBody(request);
    if (!body || !Object.hasOwn(body, 'backgrounds')) throw badRequest('Informe os backgrounds da campanha.');
    const backgrounds = await validateCampanhaBackgrounds(body.backgrounds);
    const campaign = campanhaService.updateBackgrounds(id, backgrounds);
    if (!campaign) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, campaign);
  });
  router.post('/api/campanhas/validate', async ({ request, response }) => {
    const { files } = await readMultipartFormData(request, { maxBytes: 2_100_000, tooLargeMessage: 'A planilha deve ter até 2 MB.' });
    const rows = await readCampanhaWorkbook(files.find(file => file.fieldName === 'file'));
    sendJson(response, 200, campanhaService.validate(rows));
  });
  router.post('/api/campanhas', async ({ request, response, session }) => {
    if (session.user.role !== 'admin') {
      const result = campanhaService.createPersonal(await readJsonBody(request), session.user);
      return sendJson(response, 201, result);
    }
    const { files, fields } = await readMultipartFormData(request, { maxBytes: 2_100_000, tooLargeMessage: 'A planilha deve ter até 2 MB.' });
    const rows = await readCampanhaWorkbook(files.find(file => file.fieldName === 'file'));
    let backgrounds = {};
    if (fields.backgrounds !== undefined) {
      try { backgrounds = JSON.parse(fields.backgrounds); }
      catch { throw badRequest('Informe os backgrounds da campanha por formato.'); }
    }
    const result = campanhaService.create(rows, fields.name, await validateCampanhaBackgrounds(backgrounds));
    sendJson(response, result.report ? 422 : result.existing ? 200 : 201, result);
  });

  router.get('/api/health', ({ response }) => {
    sendJson(response, 200, { status: 'ok' });
  });

  router.get('/api/summary', ({ response }) => {
    sendJson(response, 200, productService.getSummary());
  });

  router.get('/api/categories', ({ response }) => {
    sendJson(response, 200, { items: productService.listCategories() });
  });

  router.get('/api/manufacturers', ({ response }) => {
    sendJson(response, 200, { items: productService.listManufacturers() });
  });
  router.post('/api/manufacturers', async ({ request, response }) => {
    sendJson(response, 201, productService.createManufacturer(await readJsonBody(request)));
  });
  router.put('/api/manufacturers/:id', async ({ params, request, response }) => {
    const id = productService.productId(params.id);
    const result = id ? productService.renameManufacturer(id, await readJsonBody(request)) : null;
    if (!result) return sendError(response, 404, 'Fabricante não encontrado.');
    sendJson(response, 200, result);
  });
  router.get('/api/product-groups', ({ response }) => {
    sendJson(response, 200, { items: productService.listGroups() });
  });
  router.post('/api/product-groups/:group/image', async ({ params, request, response }) => {
    const { files } = await readMultipartFormData(request);
    sendJson(response, 200, await productService.uploadGroupImage(params.group, files.find((file) => file.fieldName === 'image')));
  });

  router.get('/api/story-backgrounds', async ({ request, response }) => {
    sendRevalidatedJson(request, response, { items: await storyBackgroundService.listStoryBackgrounds() });
  });

  router.get('/api/feed-backgrounds', async ({ request, response }) => {
    sendRevalidatedJson(request, response, { items: await feedBackgroundService.listStoryBackgrounds() });
  });

  router.get('/api/indoor-backgrounds', async ({ request, response }) => {
    sendRevalidatedJson(request, response, { items: await indoorBackgroundService.listStoryBackgrounds() });
  });

  router.get('/api/precificador-backgrounds', async ({ request, response }) => {
    sendRevalidatedJson(request, response, { items: await precificadorThemeService.listThemes() });
  });

  router.post('/api/backgrounds/:format', async ({ params, request, response }) => {
    const precificador = params.format === 'precificador';
    const manager = getBackgroundManager(backgroundManagers, params.format);
    if (!precificador && !manager) {
      sendError(response, 404, 'Formato de background não encontrado.');
      return;
    }

    try {
      const { files, fields } = await readMultipartFormData(request, {
        maxBytes: precificador ? 65_000_000 : 45_000_000,
        tooLargeMessage: precificador ? 'O upload dos três arquivos excede 60 MB.' : 'O upload de backgrounds excede 45 MB.',
      });
      const nonEmptyFile = (file) => Boolean(file.filename && file.buffer?.length);
      if (precificador) {
        const themeFiles = Object.fromEntries(['one', 'three', 'six'].map(layout => [layout,
          files.find(file => file.fieldName === layout && nonEmptyFile(file))]));
        const result = await precificadorThemeService.addTheme({ name: fields.nome, files: themeFiles });
        sendJson(response, 201, { ...result, message: 'Tema de Precificador adicionado com sucesso.' });
        return;
      }
      const background = files.find((file) => file.fieldName === 'background' && nonEmptyFile(file));
      const wallpaper = files.find((file) => file.fieldName === 'wallpaper' && nonEmptyFile(file));
      const result = await manager.add({ name: fields.nome, background, wallpaper });
      sendJson(response, 201, { ...result, message: 'Background adicionado com sucesso.' });
    } catch (error) {
      sendError(response, 400, error.message || 'Não foi possível adicionar o background.');
    }
  });

  router.delete('/api/backgrounds/:format/:id', async ({ params, response }) => {
    if (params.format === 'precificador') {
      try {
        if (!await precificadorThemeService.removeTheme(params.id)) {
          sendError(response, 404, 'Tema de Precificador não encontrado.');
          return;
        }
        sendJson(response, 200, { removed: true });
      } catch (error) {
        sendError(response, 400, error.message || 'Não foi possível remover o tema.');
      }
      return;
    }
    const manager = getBackgroundManager(backgroundManagers, params.format);
    if (!manager) {
      sendError(response, 404, 'Formato de background não encontrado.');
      return;
    }

    try {
      if (!await manager.remove(params.id)) {
        sendError(response, 404, 'Background não encontrado.');
        return;
      }
      sendJson(response, 200, { removed: true });
    } catch (error) {
      sendError(response, 400, error.message || 'Não foi possível remover o background.');
    }
  });

  router.get('/api/products', ({ response, url }) => {
    sendJson(response, 200, productService.listProducts(url.searchParams));
  });

  router.get('/api/products/by-ean/:ean', ({ params, response }) => {
    const product = productService.getProductByEan(params.ean);
    if (!product) {
      sendError(response, 404, 'Produto não encontrado para este EAN.');
      return;
    }
    sendJson(response, 200, product);
  });

  router.get('/api/products/:id', ({ params, response }) => {
    const id = getRequestedProductId(productService, params.id);
    const product = id ? productService.getProduct(id) : null;
    if (!product) {
      sendError(response, 404, 'Produto não encontrado.');
      return;
    }
    sendJson(response, 200, product);
  });

  router.post('/api/products', async ({ request, response }) => {
    const product = productService.createProduct(await readJsonBody(request));
    sendJson(response, 201, product);
  });

  router.post('/api/products/:id/image', async ({ params, request, response }) => {
    const id = getRequestedProductId(productService, params.id);
    if (!id) {
      sendError(response, 404, 'Produto nÃ£o encontrado.');
      return;
    }
    const { files } = await readMultipartFormData(request);
    const file = files.find((entry) => entry.fieldName === 'image');
    if (!file) {
      sendError(response, 400, 'Envie um arquivo no campo image.');
      return;
    }
    const product = await productService.uploadProductImage(id, file);
    if (!product) {
      sendError(response, 404, 'Produto nÃ£o encontrado.');
      return;
    }
    sendJson(response, 200, product);
  });

  router.put('/api/products/:id', async ({ params, request, response }) => {
    const id = getRequestedProductId(productService, params.id);
    const product = id ? productService.updateProduct(id, await readJsonBody(request)) : null;
    if (!product) {
      sendError(response, 404, 'Produto não encontrado.');
      return;
    }
    sendJson(response, 200, product);
  });

  router.delete('/api/products/:id', ({ params, response }) => {
    const id = getRequestedProductId(productService, params.id);
    if (!id || !productService.deleteProduct(id)) {
      sendError(response, 404, 'Produto não encontrado.');
      return;
    }
    sendNoContent(response);
  });

  return router;
}
