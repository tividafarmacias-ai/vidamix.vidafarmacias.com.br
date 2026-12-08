import { authFetch } from './js/auth-session.js';

const MASTER_WIDTH = 1080;
const MASTER_HEIGHT = 1440;
const HEADER_END = 0.237;
const FOOTER_START = 0.921;
const HEADER_CORRIDORS = [0.145, 0.28, 0.725, 0.89];
const elements = {
  form: document.querySelector('#background-form'),
  name: document.querySelector('#background-name'),
  file: document.querySelector('#background-file'),
  fileName: document.querySelector('#background-file-name'),
  preview: document.querySelector('#background-import-preview'),
  submit: document.querySelector('#background-submit'),
  formStatus: document.querySelector('#background-form-status'),
  count: document.querySelector('#background-count'),
  listStatus: document.querySelector('#background-list-status'),
  list: document.querySelector('#background-list'),
  toast: document.querySelector('#background-toast'),
};

let toastTimer;
let previewRequest = 0;

function setStatus(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('is-error', error);
}

function showToast(message, error = false) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  elements.toast.classList.toggle('is-error', error);
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 3500);
}

async function requestJson(url, options) {
  const response = await authFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
  return data;
}

function makeMasterCanvas(image, width = MASTER_WIDTH, height = MASTER_HEIGHT) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(image, 0, 0, width, height);
  return canvas;
}

function drawStoryPreview(master, canvas) {
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const baseHeight = Math.round(width * 4 / 3);
  const base = document.createElement('canvas');
  base.width = width;
  base.height = baseHeight;
  base.getContext('2d').drawImage(master, 0, 0, MASTER_WIDTH, MASTER_HEIGHT, 0, 0, width, baseHeight);
  const headerEnd = Math.round(baseHeight * HEADER_END);
  const footerStart = Math.round(baseHeight * FOOTER_START);
  const cut = Math.round((headerEnd + footerStart) / 2);
  const extension = canvas.height - baseHeight;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(base, 0, 0, width, cut, 0, 0, width, cut);
  context.drawImage(base, 0, cut, width, 1, 0, cut, width, extension + 1);
  context.drawImage(base, 0, cut + 1, width, footerStart - cut - 1,
    0, cut + extension + 1, width, footerStart - cut - 1);
  context.drawImage(base, 0, footerStart, width, baseHeight - footerStart,
    0, footerStart + extension, width, baseHeight - footerStart);
}

function drawFeedPreview(master, canvas) {
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const baseHeight = width * 4 / 3;
  const scaledHeight = Math.round(baseHeight);
  const base = document.createElement('canvas');
  base.width = width;
  base.height = scaledHeight;
  base.getContext('2d').drawImage(master, 0, 0, MASTER_WIDTH, MASTER_HEIGHT, 0, 0, width, scaledHeight);
  const headerEnd = Math.round(scaledHeight * HEADER_END);
  const footerStart = Math.round(scaledHeight * FOOTER_START);
  const footerHeight = scaledHeight - footerStart;
  const removedHeight = scaledHeight - canvas.height;
  const cut = Math.round((headerEnd + footerStart) / 2);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(base, 0, 0, width, headerEnd, 0, 0, width, headerEnd);
  context.drawImage(base, 0, headerEnd, width, cut - headerEnd,
    0, headerEnd, width, cut - headerEnd);
  context.drawImage(base, 0, cut + removedHeight, width, footerStart - cut - removedHeight,
    0, cut, width, footerStart - cut - removedHeight);
  context.drawImage(base, 0, footerStart, width, scaledHeight - footerStart,
    0, footerStart - removedHeight, width, footerHeight);
}

function drawExpandedBand(context, image, { sourceWidth, sourceHeight, top, height, targetWidth, cuts, stretchedPieces }) {
  const points = [0, ...cuts.map((ratio) => Math.round(sourceWidth * ratio)), sourceWidth];
  const expansion = targetWidth - sourceWidth;
  const additions = Array(points.length - 1).fill(0);
  let allocated = 0;
  stretchedPieces.forEach((pieceIndex, position) => {
    const amount = position === stretchedPieces.length - 1
      ? expansion - allocated : Math.floor(expansion / stretchedPieces.length);
    additions[pieceIndex] = amount;
    allocated += amount;
  });
  let destinationX = 0;
  for (let index = 0; index < points.length - 1; index++) {
    const sourceSegmentWidth = points[index + 1] - points[index];
    const destinationWidth = sourceSegmentWidth + additions[index];
    context.drawImage(image, points[index], top, sourceSegmentWidth, height,
      destinationX, 0, destinationWidth, height);
    destinationX += destinationWidth;
  }
}

function drawIndoorPreview(master, canvas) {
  const width = 810;
  const height = canvas.height;
  const source = document.createElement('canvas');
  source.width = width;
  source.height = 1080;
  source.getContext('2d').drawImage(master, 0, 0, MASTER_WIDTH, MASTER_HEIGHT, 0, 0, width, 1080);
  const headerEnd = Math.round(1080 * HEADER_END);
  const footerStart = Math.round(1080 * FOOTER_START);
  const scale = height / 1080;
  const targetWidth = canvas.width;
  const sourceWidth = width * scale;
  const sourceHeight = height;
  const scaled = document.createElement('canvas');
  scaled.width = Math.round(sourceWidth);
  scaled.height = sourceHeight;
  scaled.getContext('2d').drawImage(source, 0, 0, width, 1080, 0, 0, scaled.width, sourceHeight);
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, targetWidth, canvas.height);
  const headerCanvas = document.createElement('canvas');
  headerCanvas.width = targetWidth;
  headerCanvas.height = Math.round(headerEnd * scale);
  drawExpandedBand(headerCanvas.getContext('2d'), scaled, {
    sourceWidth: scaled.width, sourceHeight: scaled.height, top: 0, height: headerCanvas.height,
    targetWidth, cuts: HEADER_CORRIDORS, stretchedPieces: [1, 3],
  });
  const bodyCanvas = document.createElement('canvas');
  bodyCanvas.width = targetWidth;
  bodyCanvas.height = Math.round((footerStart - headerEnd) * scale);
  drawExpandedBand(bodyCanvas.getContext('2d'), scaled, {
    sourceWidth: scaled.width, sourceHeight: scaled.height, top: headerCanvas.height, height: bodyCanvas.height,
    targetWidth, cuts: [0.47, 0.53], stretchedPieces: [1],
  });
  context.drawImage(headerCanvas, 0, 0, targetWidth, headerCanvas.height);
  context.drawImage(bodyCanvas, 0, headerCanvas.height, targetWidth, bodyCanvas.height);
  context.drawImage(scaled, 0, footerStart * scale, scaled.width, canvas.height - headerCanvas.height - bodyCanvas.height,
    0, headerCanvas.height + bodyCanvas.height, targetWidth, canvas.height - headerCanvas.height - bodyCanvas.height);
}

function drawPriceTagPreview(feedCanvas, canvas) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#f1f4f7';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const margin = 18;
  const slotWidth = canvas.width - margin * 2;
  const headerSourceHeight = Math.round(feedCanvas.height * (Math.round(MASTER_HEIGHT * HEADER_END) / FEED_HEIGHT));
  const headerScale = Math.min(slotWidth / feedCanvas.width, 74 / headerSourceHeight);
  const bannerHeight = headerSourceHeight * headerScale;
  const cuts = [0, ...HEADER_CORRIDORS.map((ratio) => Math.round(feedCanvas.width * ratio)), feedCanvas.width];
  const expansion = slotWidth - feedCanvas.width * headerScale;
  let left = margin;
  context.save();
  context.beginPath();
  context.roundRect(margin, 8, slotWidth, canvas.height - 16, 10);
  context.clip();
  context.fillStyle = '#fff';
  context.fillRect(margin, 8, slotWidth, canvas.height - 16);
  for (let index = 0; index < cuts.length - 1; index++) {
    const pieceWidth = cuts[index + 1] - cuts[index];
    const added = index === 1 || index === 3 ? expansion / 2 : 0;
    const outputWidth = pieceWidth * headerScale + added;
    context.drawImage(feedCanvas, cuts[index], 0, pieceWidth, headerSourceHeight,
      left, 8, outputWidth, bannerHeight);
    left += outputWidth;
  }
  context.fillStyle = '#17334b';
  context.font = '700 15px Arial, sans-serif';
  context.textAlign = 'center';
  context.fillText('OFERTA', canvas.width / 2, bannerHeight + 38);
  context.fillStyle = '#637789';
  context.font = '12px Arial, sans-serif';
  context.fillText('Produto e preço', canvas.width / 2, bannerHeight + 57);
  context.fillStyle = '#bd2034';
  context.font = '800 20px Arial, sans-serif';
  context.fillText('R$ 00,00', canvas.width / 2, canvas.height - 22);
  context.restore();
}

async function renderPreviews(file) {
  const requestId = ++previewRequest;
  elements.submit.disabled = true;
  elements.preview.hidden = true;
  try {
    const image = await createImageBitmap(file);
    if (requestId !== previewRequest) { image.close(); return; }
    if (image.width < 600 || image.height < 800 || Math.abs(image.width / image.height - 0.75) > 0.012) {
      image.close();
      setStatus(elements.formStatus, 'A imagem deve ter proporção 3:4. Use, por exemplo, 1080 × 1440 px.', true);
      return;
    }
    setStatus(elements.formStatus, 'Prévia pronta. Confira os recortes antes de gerar os fundos.');
    const master = makeMasterCanvas(image);
    image.close();
    const stories = document.querySelector('#preview-stories');
    const feed = document.querySelector('#preview-feed');
    const indoor = document.querySelector('#preview-indoor');
    drawStoryPreview(master, stories);
    drawFeedPreview(master, feed);
    drawIndoorPreview(master, indoor);
    drawPriceTagPreview(feed, document.querySelector('#preview-precificador'));
    if (requestId !== previewRequest) return;
    elements.preview.hidden = false;
    elements.submit.disabled = false;
  } catch {
    setStatus(elements.formStatus, 'Não foi possível abrir esta imagem. Tente usar PNG, JPG ou WEBP.', true);
  }
}

function makeImage(url, alt, className = '') {
  const image = document.createElement('img');
  image.src = url;
  image.alt = alt;
  image.loading = 'lazy';
  if (className) image.className = className;
  image.addEventListener('error', () => image.replaceWith(document.createTextNode('Prévia indisponível')));
  return image;
}

function renderCard(item) {
  const card = document.createElement('article');
  card.className = 'background-card';
  const previews = document.createElement('div');
  previews.className = 'background-theme-previews';
  const formats = [
    ['Stories', item.stories_preview_url || item.preview_url, 'story'],
    ['Feed', item.feed_preview_url, 'feed'],
    ['TV Indoor', item.indoor_preview_url, 'indoor'],
    ['Precificador', item.feed_preview_url, 'price'],
  ];
  for (const [label, url, className] of formats) {
    const figure = document.createElement('figure');
    figure.className = `background-theme-preview background-theme-preview-${className}`;
    figure.append(makeImage(url, `${item.nome} — ${label}`));
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(caption);
    previews.append(figure);
  }

  const content = document.createElement('div');
  content.className = 'background-card-content';
  const title = document.createElement('h3');
  title.textContent = item.nome || 'Tema sem nome';
  const meta = document.createElement('p');
  meta.textContent = 'Stories · Feed · TV Indoor · Precificador';
  const remove = document.createElement('button');
  remove.className = 'background-remove-button';
  remove.type = 'button';
  remove.textContent = 'Remover tema';
  remove.addEventListener('click', () => removeTheme(item));
  content.append(title, meta, remove);
  card.append(previews, content);
  return card;
}

async function loadThemes() {
  elements.list.replaceChildren();
  elements.list.setAttribute('aria-busy', 'true');
  setStatus(elements.listStatus, 'Carregando temas…');
  try {
    const response = await requestJson('/api/background-themes');
    const items = Array.isArray(response.items) ? response.items : [];
    elements.count.textContent = `${items.length} ${items.length === 1 ? 'tema' : 'temas'}`;
    elements.list.replaceChildren(...items.map(renderCard));
    setStatus(elements.listStatus, items.length ? '' : 'Ainda não há temas importados.');
  } catch (error) {
    setStatus(elements.listStatus, error.message, true);
  } finally {
    elements.list.setAttribute('aria-busy', 'false');
  }
}

async function removeTheme(item) {
  if (!window.confirm(`Remover o tema “${item.nome || 'sem nome'}” e todos os fundos gerados?`)) return;
  try {
    await requestJson(`/api/background-themes/${encodeURIComponent(item.arquivo)}`, { method: 'DELETE' });
    showToast('Tema removido.');
    await loadThemes();
  } catch (error) {
    showToast(error.message, true);
  }
}

elements.file.addEventListener('change', () => {
  const file = elements.file.files?.[0];
  elements.fileName.textContent = file?.name || 'Nenhum arquivo escolhido';
  setStatus(elements.formStatus, '');
  elements.preview.hidden = true;
  elements.submit.disabled = true;
  if (file) void renderPreviews(file);
  else previewRequest++;
});

elements.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!elements.file.files?.length || elements.submit.disabled) {
    setStatus(elements.formStatus, 'Selecione uma imagem mestre 3:4 para continuar.', true);
    return;
  }
  elements.submit.disabled = true;
  setStatus(elements.formStatus, 'Gerando e salvando Stories, Feed e TV Indoor…');
  try {
    await requestJson('/api/background-themes', { method: 'POST', body: new FormData(elements.form) });
    elements.form.reset();
    elements.fileName.textContent = 'Nenhum arquivo escolhido';
    elements.preview.hidden = true;
    setStatus(elements.formStatus, 'Tema importado. Os fundos dos formatos já estão disponíveis.');
    showToast('Tema gerado nos formatos da plataforma.');
    await loadThemes();
  } catch (error) {
    setStatus(elements.formStatus, error.message, true);
  } finally {
    elements.submit.disabled = !elements.file.files?.length;
  }
});

void loadThemes();
