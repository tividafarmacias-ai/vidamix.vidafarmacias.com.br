/** Opens one desktop library at a time, returning its entire column to the canvas on close. */
export function initStoriesSidebar({ root = document, onOpen = () => {} } = {}) {
  const shell = root.querySelector('[data-retractable-sidebar]');
  if (!shell) return { syncPanel() {}, syncViewport() {} };
  const doc = root.ownerDocument || root;
  const media = doc.defaultView.matchMedia('(min-width: 901px)');
  const sidebar = shell.querySelector('#story-library-sidebar');
  const title = shell.querySelector('#story-library-title');
  const close = shell.querySelector('#story-library-close');
  const panels = [
    { id: 'background', name: 'seleção de fundos', title: 'Seleção de fundos', section: root.querySelector('#story-background-section') },
    { id: 'products', name: 'seleção de produtos', title: 'Seleção de produtos', section: root.querySelector('#story-product-section') },
  ];
  for (const panel of panels) panel.button = shell.querySelector(`[data-story-library-panel="${panel.id}"]`);
  let active = null;
  let beforeTour;

  function show(id, { focus = false, restoreFocus = true } = {}) {
    const previous = panels.find((panel) => panel.id === active);
    const focusInSidebar = sidebar.contains(doc.activeElement);
    active = media.matches ? id : null;
    const current = panels.find((panel) => panel.id === active);
    shell.classList.toggle('is-story-library-open', Boolean(current));
    sidebar.hidden = !current;
    for (const panel of panels) {
      const open = panel === current;
      // The mobile editor moves these same sections into its dialog.
      panel.section.hidden = media.matches && !open;
      panel.button.setAttribute('aria-expanded', String(open));
      const label = `${open ? 'Fechar' : 'Abrir'} ${panel.name}`;
      panel.button.setAttribute('aria-label', label);
      panel.button.title = label;
    }
    if (current) {
      title.textContent = current.title;
      onOpen(current.id);
      sidebar.scrollTop = 0;
      if (focus) {
        const target = current.id === 'products'
          ? current.section.querySelector('#story-product-search')
          : current.section.querySelector('.story-background-option.is-selected, .story-background-option');
        (target || close).focus({ preventScroll: true });
      }
    } else if (media.matches && restoreFocus && focusInSidebar) {
      previous?.button.focus({ preventScroll: true });
    }
  }

  for (const panel of panels) {
    panel.button.addEventListener('click', () => show(active === panel.id ? null : panel.id, { focus: true }));
  }
  close.addEventListener('click', () => show(null));
  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !active || doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    const opener = panels.find((panel) => panel.id === active)?.button;
    show(null, { restoreFocus: false });
    opener?.focus({ preventScroll: true });
  });
  function syncViewport(focused = doc.activeElement) {
    const focusedPanel = panels.find((panel) => panel.section.contains(focused));
    show(media.matches ? focusedPanel?.id || null : null, { restoreFocus: false });
  }
  media.addEventListener('change', () => syncViewport());
  doc.addEventListener('story:reveal-target', (event) => {
    if (!media.matches) return;
    if (beforeTour === undefined) beforeTour = active;
    const panel = panels.find((item) => item.section.contains(event.detail?.target));
    show(panel?.id || null, { restoreFocus: false });
  });
  doc.addEventListener('story:tour-end', () => {
    if (beforeTour === undefined) return;
    show(beforeTour, { restoreFocus: false });
    beforeTour = undefined;
  });
  show(null, { restoreFocus: false });
  return {
    syncViewport,
    syncPanel(section, collapsed) {
      if (collapsed && panels.some((panel) => panel.id === active && panel.section === section)) show(null);
    },
  };
}
