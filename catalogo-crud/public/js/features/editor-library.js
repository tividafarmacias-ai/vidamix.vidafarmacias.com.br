/** Desktop libraries share one retractable column; smaller screens retain their editor layout. */
export function initEditorLibrary({ root = document, prefix, panels: definitions, onOpen = () => {} }) {
  const shell = root.querySelector(`[data-${prefix}-retractable-sidebar]`);
  if (!shell) return { close() { return false; } };
  const doc = root.ownerDocument || root;
  const media = doc.defaultView.matchMedia('(min-width: 901px)');
  const library = shell.querySelector(`#${prefix}-library-sidebar`);
  const title = shell.querySelector(`#${prefix}-library-title`);
  const closeButton = shell.querySelector(`#${prefix}-library-close`);
  const panels = definitions.map(panel => ({ ...panel, section: shell.querySelector(panel.section),
    button: shell.querySelector(`[data-${prefix}-library-panel="${panel.id}"]`) }));
  let active = null;

  function show(id, { focus = false, restoreFocus = true } = {}) {
    const previous = panels.find(panel => panel.id === active);
    const focusInLibrary = library.contains(doc.activeElement);
    active = media.matches ? id : null;
    const current = panels.find(panel => panel.id === active);
    shell.classList.toggle(`is-${prefix}-library-open`, Boolean(current));
    library.hidden = media.matches && !current;
    for (const panel of panels) {
      const open = panel === current;
      panel.section.hidden = media.matches && !open;
      panel.button.setAttribute('aria-expanded', String(open));
      const label = `${open ? 'Fechar' : 'Abrir'} ${panel.name}`;
      panel.button.setAttribute('aria-label', label);
      panel.button.title = label;
    }
    if (current) {
      if (title) title.textContent = current.title;
      onOpen(current.id);
      library.scrollTop = 0;
      if (focus) (current.section.querySelector(current.focus) || closeButton || current.button).focus({ preventScroll: true });
    } else if (media.matches && restoreFocus && focusInLibrary) {
      previous?.button.focus({ preventScroll: true });
    }
  }

  for (const panel of panels) panel.button.addEventListener('click', () => show(active === panel.id ? null : panel.id, { focus: true }));
  closeButton?.addEventListener('click', () => show(null));
  shell.querySelector(`#${prefix}-library-done`)?.addEventListener('click', () => {
    if (media.matches) show(null);
    else {
      const preview = shell.querySelector(`#${prefix}-preview-panel`);
      preview.scrollIntoView({ block: 'start' });
      preview.focus({ preventScroll: true });
    }
  });
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !active || doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    const opener = panels.find(panel => panel.id === active)?.button;
    show(null, { restoreFocus: false });
    opener?.focus({ preventScroll: true });
  });
  media.addEventListener('change', () => {
    const focused = doc.activeElement;
    const panel = panels.find(item => item.section.contains(focused) || item.button === focused) || panels.find(item => item.id === active);
    show(media.matches ? panel?.id || null : null, { restoreFocus: false });
    if ((media.matches && panel && !focused.checkVisibility())
      || (!media.matches && (panel?.button === focused || focused === closeButton))) {
      panel?.section.querySelector(panel.focus)?.focus({ preventScroll: true });
    }
  });
  show(null, { restoreFocus: false });
  return {
    close(id) {
      if (active !== id) return false;
      const opener = panels.find(panel => panel.id === active)?.button;
      show(null, { restoreFocus: false });
      opener?.focus({ preventScroll: true });
      return true;
    },
  };
}
