import { readJsonBody, readMultipartFormData, sendError, sendJson, sendNoContent, sendRevalidatedJson } from '../http/response.mjs';
import { createRouter } from '../http/router.mjs';
import { defaultSecurityHeaders } from '../http/response.mjs';
import { createRevistaTemplate, readRevistaWorkbook, normalizeRevistaBackgrounds } from '../modules/revista/revista-service.mjs';
import { badRequest } from '../http/errors.mjs';
import { registerArtworkRoutes } from './artwork-routes.mjs';
import { registerProductRequestRoutes } from './product-request-routes.mjs';
import { isGeneratedBackgroundTheme } from '../modules/stories/background-theme-manager.mjs';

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

export function createApiRouter({ productService, productRequestService, storyBackgroundService, feedBackgroundService, indoorBackgroundService, backgroundManagers = {}, backgroundThemeManager = null, revistaService, artworkService }) {
  const router = createRouter();
  registerArtworkRoutes(router, artworkService);
  registerProductRequestRoutes(router, productRequestService);
  const backgroundServices = { stories: storyBackgroundService, feed: feedBackgroundService, 'indoor-h': indoorBackgroundService };
  async function validateRevistaBackgrounds(value) {
    const backgrounds = normalizeRevistaBackgrounds(value);
    await Promise.all(Object.entries(backgrounds).map(async ([format, file]) => {
      const options = await backgroundServices[format].listStoryBackgrounds();
      if (!options.some(option => option.arquivo === file)) {
        throw badRequest('Um dos backgrounds selecionados não está mais disponível neste formato. Atualize os fundos e escolha novamente.');
      }
    }));
    return backgrounds;
  }

  router.get('/api/revista/template', async ({ response }) => {
    const buffer = await createRevistaTemplate();
    response.writeHead(200, { ...defaultSecurityHeaders,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="modelo-revista.xlsx"',
      'Content-Length': buffer.length, 'Cache-Control': 'no-store' });
    response.end(buffer);
  });
  router.get('/api/revista/campaigns', ({ response }) => sendJson(response, 200, { items: revistaService.list() }));
  router.get('/api/revista/active', ({ response }) => sendJson(response, 200, { campaign: revistaService.active() }));
  router.get('/api/revista/active/products/:id', ({ params, url, response }) => {
    const campaign = revistaService.active();
    const item = campaign?.id === Number(url.searchParams.get('campaignId'))
      ? campaign.items.find(item => item.productId === Number(params.id) && item.available) : null;
    const product = item ? productService.getProduct(item.productId) : null;
    if (!product) return sendError(response, 404, 'Esta oferta não está mais disponível na revista vigente. Volte à Central para escolher uma oferta atual.');
    sendJson(response, 200, { product, priceCents: item.priceCents, campaignName: campaign.name, backgrounds: campaign.backgrounds });
  });
  router.get('/api/revista/campaigns/:id', ({ params, response }) => {
    const campaign = /^\d+$/.test(params.id) ? revistaService.get(Number(params.id)) : null;
    if (!campaign) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, campaign);
  });
  router.delete('/api/revista/campaigns/:id', ({ params, response }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
    if (!id || !revistaService.remove(id)) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, { id, removed: true });
  });
  router.put('/api/revista/campaigns/:id/backgrounds', async ({ params, request, response }) => {
    const id = /^\d+$/.test(params.id) ? Number(params.id) : 0;
    if (!id || !revistaService.get(id)) return sendError(response, 404, 'Campanha não encontrada.');
    const body = await readJsonBody(request);
    if (!body || !Object.hasOwn(body, 'backgrounds')) throw badRequest('Informe os backgrounds da revista.');
    const backgrounds = await validateRevistaBackgrounds(body.backgrounds);
    const campaign = revistaService.updateBackgrounds(id, backgrounds);
    if (!campaign) return sendError(response, 404, 'Campanha não encontrada.');
    sendJson(response, 200, campaign);
  });
  for (const action of ['validate', 'campaigns']) {
    router.post(`/api/revista/${action}`, async ({ request, response }) => {
      const { files, fields } = await readMultipartFormData(request, { maxBytes: 2_100_000, tooLargeMessage: 'A planilha deve ter até 2 MB.' });
      const rows = await readRevistaWorkbook(files.find(file => file.fieldName === 'file'));
      if (action === 'validate') return sendJson(response, 200, revistaService.validate(rows));
      let backgrounds = {};
      if (fields.backgrounds !== undefined) {
        try { backgrounds = JSON.parse(fields.backgrounds); }
        catch { throw badRequest('Informe os backgrounds da revista por formato.'); }
      }
      const result = revistaService.create(rows, fields.name, await validateRevistaBackgrounds(backgrounds));
      sendJson(response, result.report ? 422 : result.existing ? 200 : 201, result);
    });
  }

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

  router.get('/api/background-themes', async ({ response }) => {
    const [stories, indoor] = await Promise.all([
      storyBackgroundService.listStoryBackgrounds(),
      indoorBackgroundService.listStoryBackgrounds(),
    ]);
    const indoorByFile = new Map(indoor.map((item) => [item.arquivo, item]));
    const items = stories
      .filter((item) => isGeneratedBackgroundTheme(item.arquivo))
      .map((item) => {
        const file = encodeURIComponent(item.arquivo);
        const indoorTheme = indoorByFile.get(item.arquivo);
        return {
          ...item,
          stories_preview_url: item.preview_url,
          feed_preview_url: `/feed-backgrounds/${file}?variant=render-v1`,
          indoor_preview_url: `/indoor-backgrounds/${file}?variant=render-v1`,
          indoor_cover_preview_url: indoorTheme?.wallpaper_preview_url || null,
        };
      });
    sendJson(response, 200, { items });
  });

  router.post('/api/background-themes', async ({ request, response }) => {
    if (!backgroundThemeManager) return sendError(response, 404, 'Gerenciador de temas indisponível.');
    try {
      const { files, fields } = await readMultipartFormData(request, {
        maxBytes: 81_000_000,
        tooLargeMessage: 'O conjunto de imagens do tema excede 80 MB.',
      });
      const uploads = Object.fromEntries(['stories', 'feed', 'indoorBackground', 'indoorCover'].map((fieldName) => [
        fieldName,
        files.filter((file) => file.fieldName === fieldName),
      ]));
      if (Object.values(uploads).some((filesForField) => filesForField.length !== 1)) {
        return sendError(response, 400, 'Envie uma imagem para Stories, uma para Feed e duas para TV Indoor (fundo e capa).');
      }
      const result = await backgroundThemeManager.add({
        name: fields.nome,
        stories: uploads.stories[0],
        feed: uploads.feed[0],
        indoorBackground: uploads.indoorBackground[0],
        indoorCover: uploads.indoorCover[0],
      });
      sendJson(response, 201, result);
    } catch (error) {
      sendError(response, 400, error.message || 'Não foi possível gerar o tema.');
    }
  });

  router.delete('/api/background-themes/:id', async ({ params, response }) => {
    if (!backgroundThemeManager) return sendError(response, 404, 'Gerenciador de temas indisponível.');
    try {
      if (!await backgroundThemeManager.remove(params.id)) {
        sendError(response, 404, 'Tema não encontrado.');
        return;
      }
      sendJson(response, 200, { removed: true });
    } catch (error) {
      sendError(response, 400, error.message || 'Não foi possível remover o tema.');
    }
  });

  router.post('/api/backgrounds/:format', async ({ params, request, response }) => {
    const manager = getBackgroundManager(backgroundManagers, params.format);
    if (!manager) {
      sendError(response, 404, 'Formato de background não encontrado.');
      return;
    }

    try {
      const { files, fields } = await readMultipartFormData(request, {
        maxBytes: 45_000_000,
        tooLargeMessage: 'O upload de backgrounds excede 45 MB.',
      });
      const background = files.find((file) => file.fieldName === 'background');
      const wallpaper = files.find((file) => file.fieldName === 'wallpaper');
      const result = await manager.add({ name: fields.nome, background, wallpaper });
      sendJson(response, 201, { ...result, message: 'Background adicionado com sucesso.' });
    } catch (error) {
      sendError(response, 400, error.message || 'Não foi possível adicionar o background.');
    }
  });

  router.delete('/api/backgrounds/:format/:id', async ({ params, response }) => {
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
