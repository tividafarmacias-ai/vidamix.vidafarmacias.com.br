import { lockArtworkDrafts } from './artwork-draft.js';
import {
  ARTWORK_FORMATS, convertArtwork, createArtworkPages, pageLabel, pageProductCount,
  readArtworkDocument, saveConvertedArtwork, artworkItems,
} from './artwork-pages.js';

const ICONS = {
  prev: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  remove: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  convert: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  left: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  right: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
function element(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function tool(name, label, action) {
  const node = element('button', 'artwork-pager-button');
  node.type = 'button'; node.innerHTML = icon(name);
  node.setAttribute('aria-label', label); node.title = label;
  node.addEventListener('click', action);
  return node;
}
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/**
 * Discreet page navigation and format conversion under the artwork preview.
 * flush(): writes the live editor state to its draft.
 * apply(page): optional hot swap; without it the editor is reloaded on the chosen page.
 */
export function mountArtworkPager({ format, mount, after, flush = () => {}, apply, isBusy = () => false, paged = true }) {
  if ((!mount && !after) || !ARTWORK_FORMATS[format]) return null;
  if (!document.querySelector('link[data-artwork-pager]')) {
    const link = element('link'); link.rel = 'stylesheet'; link.href = '/artwork-pager.css'; link.dataset.artworkPager = '';
    document.head.append(link);
  }
  const hasPages = paged && ARTWORK_FORMATS[format].paged;
  const pages = hasPages ? createArtworkPages(format, { search: location.search }) : null;
  const root = element('nav', 'artwork-pager');
  root.setAttribute('aria-label', hasPages ? 'Páginas da arte e conversão de formato' : 'Conversão de formato');
  let confirmTimer;
  let pendingDelete = false;

  const prev = tool('prev', 'Página anterior', () => go(pages.current - 1));
  const counter = element('button', 'artwork-pager-count');
  counter.type = 'button'; counter.setAttribute('aria-haspopup', 'true'); counter.setAttribute('aria-expanded', 'false');
  const next = tool('next', 'Próxima página', () => go(pages.current + 1));
  const add = tool('add', 'Nova página', () => change(() => pages.add()));
  const duplicate = tool('duplicate', 'Duplicar página', () => change(() => pages.add({ duplicate: true })));
  const remove = tool('remove', 'Excluir página', removePage);
  remove.classList.add('is-danger');
  const convert = element('button', 'artwork-pager-button artwork-pager-convert');
  convert.type = 'button'; convert.innerHTML = `${icon('convert')}<span>Converter</span>`;
  convert.title = 'Converter para outro formato'; convert.setAttribute('aria-haspopup', 'true'); convert.setAttribute('aria-expanded', 'false');

  const list = element('div', 'artwork-pager-popover artwork-pager-list'); list.hidden = true;
  const converter = element('div', 'artwork-pager-popover artwork-pager-converter'); converter.hidden = true;
  list.setAttribute('role', 'dialog'); list.setAttribute('aria-label', 'Páginas');
  converter.setAttribute('role', 'dialog'); converter.setAttribute('aria-label', 'Converter para outro formato');

  const controls = element('div', 'artwork-pager-controls');
  if (hasPages) controls.append(prev, counter, next, element('span', 'artwork-pager-separator'), add, duplicate, remove, element('span', 'artwork-pager-separator'));
  controls.append(convert);
  root.append(controls, list, converter);
  const anchor = element('div', 'artwork-pager-anchor');
  anchor.append(root);
  if (after) after.after(anchor); else mount.append(anchor);

  function busy() { return Boolean(isBusy()); }
  function sync() {
    // Without pages nothing calls sync() again, so the converter checks the editor when opened.
    if (!hasPages) return;
    const { current, count } = pages;
    counter.textContent = `${current + 1} / ${count}`;
    counter.setAttribute('aria-label', `Página ${current + 1} de ${count}. Ver todas as páginas`);
    counter.title = 'Ver todas as páginas';
    prev.disabled = busy() || current === 0;
    next.disabled = busy() || current >= count - 1;
    add.disabled = duplicate.disabled = busy() || !pages.canAdd;
    remove.disabled = busy() || count < 2;
    convert.disabled = counter.disabled = busy();
    root.classList.toggle('is-single', count < 2);
    if (remove.disabled) resetDelete();
  }
  function resetDelete() {
    clearTimeout(confirmTimer); pendingDelete = false;
    remove.classList.remove('is-confirming'); remove.innerHTML = icon('remove');
    remove.setAttribute('aria-label', 'Excluir página'); remove.title = 'Excluir página';
  }
  function leave(page) {
    if (!page) return;
    closePopovers();
    if (apply) { apply(page); sync(); return; }
    lockArtworkDrafts();
    document.body.classList.add('is-artwork-page-switching');
    location.reload();
  }
  function change(operation) {
    if (busy()) return;
    flush();
    leave(operation());
  }
  function go(index) {
    if (busy() || index < 0 || index >= pages.count) return;
    change(() => pages.go(index));
  }
  function removePage() {
    if (busy() || pages.count < 2) return;
    flush();
    const empty = !pageProductCount(format, pages.pages()[pages.current]);
    if (!pendingDelete && !empty) {
      pendingDelete = true;
      remove.classList.add('is-confirming'); remove.innerHTML = `${icon('remove')}<span>Excluir?</span>`;
      remove.setAttribute('aria-label', 'Confirmar exclusão desta página'); remove.title = 'Clique novamente para excluir';
      confirmTimer = setTimeout(resetDelete, 3500);
      return;
    }
    resetDelete();
    leave(pages.remove());
  }

  function closePopovers(except) {
    for (const [popover, trigger] of [[list, counter], [converter, convert]]) {
      if (popover === except) continue;
      popover.hidden = true; trigger.setAttribute('aria-expanded', 'false');
    }
  }
  function toggle(popover, trigger, render) {
    const open = popover.hidden;
    closePopovers(popover);
    if (open) { flush(); render(); }
    popover.hidden = !open; trigger.setAttribute('aria-expanded', String(open));
    if (open) popover.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  function renderList() {
    const all = pages.pages();
    const items = element('ol', 'artwork-pager-pages');
    all.forEach((page, index) => {
      const item = element('li');
      const choice = element('button', 'artwork-pager-page');
      choice.type = 'button';
      choice.append(element('span', 'artwork-pager-page-number', String(index + 1)), element('span', 'artwork-pager-page-name', pageLabel(format, page)));
      if (index === pages.current) choice.setAttribute('aria-current', 'page');
      choice.addEventListener('click', () => { if (index === pages.current) closePopovers(); else go(index); });
      item.append(choice); items.append(item);
    });
    const actions = element('div', 'artwork-pager-list-actions');
    actions.append(element('span', '', 'Mover esta página'));
    for (const [name, direction, label] of [['left', -1, 'Mover página para antes'], ['right', 1, 'Mover página para depois']]) {
      const control = tool(name, label, () => { flush(); if (pages.move(direction)) { sync(); renderList(); list.querySelector(`[aria-label="${label}"]`)?.focus(); } });
      control.disabled = direction < 0 ? pages.current === 0 : pages.current >= pages.count - 1;
      actions.append(control);
    }
    list.replaceChildren(element('strong', 'artwork-pager-title', 'Páginas'), items);
    if (pages.count > 1) list.append(actions);
  }

  function renderConverter(selected) {
    const source = readArtworkDocument(format);
    const total = artworkItems(format, source).length;
    converter.replaceChildren(element('strong', 'artwork-pager-title', 'Converter para'));
    if (!total) {
      converter.append(element('p', 'artwork-pager-note', 'Adicione produtos para converter esta arte em outro formato.'));
      return;
    }
    const choices = element('div', 'artwork-pager-formats');
    for (const [id, target] of Object.entries(ARTWORK_FORMATS)) {
      if (id === format) continue;
      const plan = convertArtwork(format, source, id);
      const choice = element('button', 'artwork-pager-format');
      choice.type = 'button'; choice.setAttribute('aria-pressed', String(selected === id));
      const detail = target.paged ? `${plural(plan.pages.length, 'página', 'páginas')} · ${plural(plan.products, 'produto', 'produtos')}`
        : `${plural(plan.products, 'produto', 'produtos')} no vídeo`;
      choice.append(element('strong', '', target.name), element('span', '', plan.products ? detail : 'Sem produtos compatíveis'));
      choice.disabled = !plan.products;
      choice.addEventListener('click', () => { renderConverter(id); converter.querySelector('.artwork-pager-confirm')?.focus(); });
      choices.append(choice);
    }
    converter.append(choices);
    if (!selected) {
      converter.append(element('p', 'artwork-pager-note', 'Os produtos, preços e a validade são mantidos. Páginas são adicionadas quando necessário.'));
      return;
    }
    const plan = convertArtwork(format, source, selected);
    const target = ARTWORK_FORMATS[selected];
    const notes = [];
    if (plan.skippedNoImage) notes.push(`${plural(plan.skippedNoImage, 'produto sem foto fica', 'produtos sem foto ficam')} de fora: ${target.name} usa a imagem do produto.`);
    if (plan.overflow) notes.push(selected === 'indoor-h'
      ? `O vídeo comporta ${target.perPage} produtos: ${plural(plan.overflow, 'produto fica', 'produtos ficam')} de fora.`
      : `Limite de páginas atingido: ${plural(plan.overflow, 'produto fica', 'produtos ficam')} de fora.`);
    if (['stories', 'feed'].includes(format) && ['stories', 'feed'].includes(selected)) notes.push('O fundo é escolhido novamente na biblioteca do novo formato.');
    const existing = readArtworkDocument(selected).filter(page => pageProductCount(selected, page));
    if (existing.length) notes.push(`A arte em edição em ${target.name} (${plural(existing.length, 'página', 'páginas')}) será substituída.`);
    for (const note of notes) converter.append(element('p', 'artwork-pager-note', note));
    const confirm = element('button', 'artwork-pager-confirm', `Converter e abrir ${target.name}`);
    confirm.type = 'button';
    confirm.addEventListener('click', () => {
      if (busy()) return;
      flush();
      const fresh = convertArtwork(format, readArtworkDocument(format), selected);
      if (!saveConvertedArtwork(selected, fresh.pages)) {
        converter.append(element('p', 'artwork-pager-note is-error', 'Não foi possível salvar a conversão neste navegador. Libere espaço e tente novamente.'));
        return;
      }
      location.href = target.path;
    });
    converter.append(confirm);
  }

  counter.addEventListener('click', () => toggle(list, counter, renderList));
  convert.addEventListener('click', () => { if (converter.hidden && busy()) return; toggle(converter, convert, () => renderConverter()); });
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) { closePopovers(); resetDelete(); } });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || (list.hidden && converter.hidden)) return;
    event.stopPropagation();
    const trigger = list.hidden ? convert : counter;
    closePopovers(); trigger.focus();
  });
  sync();
  return { sync, get pages() { return pages; } };
}
