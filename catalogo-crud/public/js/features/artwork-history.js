import { authFetch } from '../auth-session.js';

const formats = { stories: 'Stories', feed: 'Feed', 'indoor-h': 'TV Indoor', a4: 'Impressão A4', precificador: 'Precificador' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const grid = document.getElementById('artworks-grid');
const status = document.getElementById('artworks-status');
const retry = document.getElementById('artworks-retry');
const empty = document.getElementById('artworks-empty');

function card(item) {
  const article = document.createElement('article');
  article.className = 'artwork-card';
  const video = item.contentType === 'video/mp4';
  const pdf = item.contentType === 'application/pdf';
  const fileUrl = `/api/artworks/${item.id}/file`;
  const preview = document.createElement(pdf ? 'a' : video ? 'video' : 'img');
  preview.className = 'artwork-preview';
  if (!pdf) preview.src = fileUrl;
  if (pdf) {
    preview.className += ' artwork-preview-pdf';
    preview.href = fileUrl;
    preview.target = '_blank'; preview.rel = 'noopener';
    preview.setAttribute('aria-label', `Abrir PDF de ${item.title}`);
    const sheet = document.createElement('span');
    sheet.className = 'artwork-pdf-sheet'; sheet.textContent = 'A4';
    const label = document.createElement('span'); label.textContent = 'PDF para impressão · Abrir';
    preview.append(sheet, label);
  } else if (video) {
    preview.controls = true;
    preview.preload = 'metadata';
    preview.playsInline = true;
    preview.setAttribute('aria-label', `Prévia de ${item.title}`);
  } else {
    preview.alt = item.title;
    preview.loading = 'lazy';
  }
  const info = document.createElement('div');
  info.className = 'artwork-info';
  const title = document.createElement('h2');
  title.textContent = item.title;
  const details = document.createElement('p');
  details.textContent = `${formats[item.format]} · ${pdf ? 'PDF' : video ? 'MP4' : 'PNG'} · ${(item.size / 1000000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  const date = document.createElement('p');
  const time = document.createElement('time');
  time.dateTime = item.createdAt;
  time.textContent = dateFormat.format(new Date(item.createdAt));
  date.append(time);
  const download = document.createElement('a');
  download.className = 'studio-catalog-link';
  download.href = `${fileUrl}?download=1`;
  download.download = item.filename;
  download.textContent = 'Baixar novamente';
  info.append(title, details, date, download);
  article.append(preview, info);
  return article;
}

async function load() {
  retry.hidden = true;
  empty.hidden = true;
  grid.replaceChildren();
  status.classList.remove('is-error');
  status.textContent = 'Carregando suas artes…';
  try {
    const response = await authFetch('/api/artworks', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Não foi possível carregar suas artes. Tente novamente.');
    const { items } = await response.json();
    grid.replaceChildren(...items.map(card));
    empty.hidden = items.length > 0;
    status.textContent = items.length ? `${items.length} de 5 artes salvas · Mais recentes primeiro` : 'Nenhuma arte salva ainda.';
  } catch (error) {
    status.textContent = error.message;
    status.classList.add('is-error');
    retry.hidden = false;
  }
}
retry.addEventListener('click', load);
void load();
