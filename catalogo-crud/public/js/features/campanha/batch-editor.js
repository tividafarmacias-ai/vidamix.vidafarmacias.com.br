import { loadCampaignSelection } from './selection.js';
import { exportArtworkBatch } from './zip.js';
import { saveCreatedArtwork } from '../created-artworks.js';

export async function initCampaignBatchEditor({ format, request, prepare, render, setBusy, isBusy }) {
  if (!new URLSearchParams(window.location.search).has('selection')) return false;
  const panel = document.createElement('section');
  panel.className = 'campanha-batch-panel';
  panel.setAttribute('aria-label', 'Exportação em lote da campanha');
  panel.innerHTML = '<div><strong>Artes da campanha em lote</strong><p class="campanha-batch-help">Uma arte por produto, com preço da campanha e ajuste automático. Confira o fundo no editor antes de gerar o ZIP.</p></div><div class="campanha-batch-actions"><a href="/campanha/ofertas">← Voltar à seleção</a><button type="button" data-batch-start disabled>Baixar lote em ZIP</button><button type="button" data-batch-cancel hidden>Cancelar</button><a data-batch-download hidden>Baixar ZIP novamente</a></div><p data-batch-status role="status" aria-live="polite">Carregando seleção…</p><progress data-batch-progress max="100" value="0" hidden aria-label="Progresso do lote"></progress>';
  document.querySelector('main').before(panel);
  document.body.classList.add('has-campanha-batch');
  const start = panel.querySelector('[data-batch-start]');
  const cancel = panel.querySelector('[data-batch-cancel]');
  const progress = panel.querySelector('progress');
  const status = panel.querySelector('[data-batch-status]');
  const link = panel.querySelector('[data-batch-download]');
  let controller, downloadUrl, batch;
  const say = (message, error = false) => { status.textContent = message; status.classList.toggle('is-error', error); };
  const clearDownload = () => {
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = null; link.hidden = true; link.removeAttribute('href');
  };
  cancel.addEventListener('click', () => { controller?.abort(); cancel.disabled = true; say('Cancelando lote…'); });
  window.addEventListener('pagehide', () => { controller?.abort(); clearDownload(); });
  window.addEventListener('beforeunload', event => { if (controller) { event.preventDefault(); event.returnValue = ''; } });
  try {
    batch = await loadCampaignSelection(window.location.search, request);
    await prepare(batch);
    say(`${batch.items.length} artes de ${format === 'feed' ? 'Feed' : 'Stories'} · ${batch.campaign.name}. Confira o fundo e clique em Baixar lote em ZIP.`);
    start.disabled = false;
  } catch (error) { say(error.message, true); }
  start.addEventListener('click', async () => {
    if (controller || !batch) return;
    if (isBusy()) { say('Aguarde a exportação atual terminar para gerar o lote.', true); return; }
    controller = new AbortController();
    const { signal } = controller;
    clearDownload();
    start.disabled = true; cancel.hidden = false; cancel.disabled = false;
    progress.hidden = false; progress.value = 0;
    const surfaces = [...document.querySelectorAll('main, .stories-topbar, .site-header')];
    const previousInert = surfaces.map(element => element.inert);
    surfaces.forEach(element => { element.inert = true; });
    setBusy(true);
    cancel.focus();
    try {
      say('Conferindo os preços e a disponibilidade da campanha…');
      batch = await loadCampaignSelection(window.location.search, url => request(url, { signal }));
      signal.throwIfAborted();
      const recent = [];
      const blob = await exportArtworkBatch({
        items: batch.items, format, signal,
        render: async (item, renderSignal) => {
          const artwork = await render(item, renderSignal);
          recent.push({ blob: artwork, format, title: item.product.nome, filename: `${format}-${item.product.id}.png` });
          if (recent.length > 5) recent.shift();
          return artwork;
        },
        onProgress: (done, total) => { progress.value = done / total * 100; say(`Gerando artes: ${done} de ${total}…`); },
      });
      signal.throwIfAborted();
      downloadUrl = URL.createObjectURL(blob);
      link.href = downloadUrl;
      link.download = `campanha-${batch.campaign.id}-${format}.zip`;
      link.hidden = false;
      link.click();
      cancel.hidden = true;
      say('ZIP pronto. Salvando as últimas artes em Artes criadas…');
      let failures = 0;
      for (const artwork of recent) {
        try { await saveCreatedArtwork(artwork); } catch { failures += 1; }
      }
      say(`${batch.items.length} artes prontas! O ZIP contém um PNG por produto. ` + (failures
        ? `${failures} arte(s) não foram salvas no histórico. Verifique sua conexão e exporte novamente para salvar.`
        : 'As últimas artes foram salvas em Artes criadas.'));
    } catch (error) {
      say(error.name === 'AbortError' ? 'Lote cancelado. A seleção foi mantida para tentar novamente.' : error.message, error.name !== 'AbortError');
    } finally {
      controller = null; setBusy(false);
      surfaces.forEach((element, index) => { element.inert = previousInert[index]; });
      start.disabled = false; cancel.hidden = true; progress.hidden = true;
      start.focus();
    }
  });
  return true;
}
