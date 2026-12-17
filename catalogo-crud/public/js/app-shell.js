import { sessionReady, logout } from './auth-session.js';

const indoorDestination = { screen: 'indoor', href: '/artes/indoor-h', label: 'TV Indoor', icon: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8m-4-4v4m-2-14 6 4-6 4z"/>' };
const destinations = [
  { screen: 'home', href: '/', label: 'Início', icon: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>' },
  { screen: 'catalogue', href: '/catalogo', label: 'Catálogo', icon: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>' },
  { screen: 'stories', href: '/artes/stories', label: 'Stories', icon: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 5h4m-5 7h6m-3-3v6m-1 4h2"/>' },
  { screen: 'feed', href: '/artes/feed', label: 'Feed', icon: '<rect x="3" y="2" width="18" height="20" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>' },
  { screen: 'campanha', href: '/campanha/ofertas', label: 'Campanha', icon: '<path d="M12 5v16M3 3h5a4 4 0 0 1 4 2 4 4 0 0 1 4-2h5v16h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3z"/>' },
];

const headerDestinations = [
  destinations.find(({ screen }) => screen === 'home'),
  ...destinations.filter(({ screen }) => screen === 'catalogue' || screen === 'campanha'),
  { screen: 'backgrounds', href: '/backgrounds', label: 'Fundos', icon: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-6 5 7"/>' },
  ...destinations.filter(({ screen }) => screen === 'stories' || screen === 'feed'),
  indoorDestination,
  { screen: 'a4', href: '/artes/a4', label: 'Impressão A4', icon: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7"/>' },
  { screen: 'precificador', href: '/artes/precificador', label: 'Precificador', icon: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M12 3v18M3 9h18M3 15h18"/>' },
  { screen: 'artworks', href: '/artes-criadas', label: 'Artes criadas', icon: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m3 16 5-5 4 4 4-6 5 7M7 7h2"/>' },
  { screen: 'requests', href: '/solicitacoes-produtos', label: 'Solicitações', icon: '<path d="M9 4H5v17h14V4h-4M9 3h6v4H9zM8 12h8m-8 4h5"/>' },
  { screen: 'store', href: '/conta/loja', label: 'Dados da loja', icon: '<path d="M3 10h18l-2-6H5zM5 10v10h14V10M9 20v-6h6v6M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>' },
];

const creationScreens = ['stories', 'feed', 'indoor', 'a4', 'precificador'];

export function getHeaderDestinations(role) {
  if (role === 'admin') return headerDestinations;
  if (role === 'cliente') return headerDestinations.filter(({ screen }) => ['home', 'catalogue', 'campanha', 'stories', 'feed', 'indoor', 'a4', 'precificador', 'artworks', 'requests', 'store'].includes(screen));
  return [];
}

export function getAppScreen(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return ({
    '/': 'home', '/index.html': 'home',
    '/artes-criadas': 'artworks', '/artes-criadas.html': 'artworks',
    '/catalogo': 'catalogue', '/catalogo.html': 'catalogue',
    '/solicitacoes-produtos': 'requests', '/solicitacoes-produtos.html': 'requests',
    '/campanha/ofertas': 'campanha', '/campanha-ofertas.html': 'campanha',
    '/campanha': 'campanha', '/campanha.html': 'campanha',
    '/backgrounds': 'backgrounds', '/backgrounds.html': 'backgrounds',
    '/artes/stories': 'stories', '/stories.html': 'stories',
    '/artes/feed': 'feed', '/feed.html': 'feed',
    '/artes/indoor-h': 'indoor', '/indoor-h.html': 'indoor',
    '/artes/a4': 'a4', '/a4.html': 'a4',
    '/artes/precificador': 'precificador', '/precificador.html': 'precificador',
    '/conta/loja': 'store', '/conta-loja.html': 'store',
  })[path] || null;
}

export function initAppHeader(win, doc, screen, session = null) {
  const header = doc.querySelector('[data-app-header]');
  if (!header || header.dataset.initialized) return;
  header.dataset.initialized = 'true';
  const inner = header.querySelector('.site-header-inner');
  const editor = header.classList.contains('site-header-editor');
  const name = doc.createElement('span');
  name.className = 'app-screen-name';
  name.textContent = screen === 'offline' ? 'Sem conexão'
    : headerDestinations.find((destination) => destination.screen === screen)?.label || 'VidaMix Studio';
  if (!editor) inner.append(name);

  const nav = doc.createElement('nav');
  nav.id = 'site-navigation';
  nav.className = 'site-nav';
  nav.setAttribute('aria-label', 'Formatos de criação');
  const links = doc.createElement('div');
  links.className = 'site-nav-links';
  const accountMenu = doc.createElement('div');
  accountMenu.className = 'site-account-menu';
  const accountToggle = doc.createElement('button');
  accountToggle.type = 'button';
  accountToggle.className = 'site-account-toggle';
  accountToggle.setAttribute('aria-label', session ? 'Menu da minha conta' : 'Opções da conta');
  accountToggle.setAttribute('aria-controls', 'site-account-dropdown');
  const dropdown = doc.createElement('div');
  dropdown.id = 'site-account-dropdown';
  dropdown.className = 'site-account-dropdown';
  const actions = doc.createElement('div');
  actions.className = 'site-nav-actions';
  const brand = header.querySelector('.site-brand');
  if (brand) {
    brand.href = session ? '/' : '/login';
    brand.setAttribute('aria-label', 'VidaMix Studio');
  }
  const createLink = (destination) => {
    const link = doc.createElement('a');
    link.href = destination.href;
    const icon = doc.createElement('span');
    icon.className = 'site-nav-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${destination.icon}</svg>`;
    const label = doc.createElement('span');
    label.textContent = destination.label;
    link.append(icon, label);
    if (destination.screen === screen) link.setAttribute('aria-current', 'page');
    return link;
  };
  const available = getHeaderDestinations(session?.user.role);
  for (const destination of available.filter(({ screen }) => creationScreens.includes(screen))) links.append(createLink(destination));
  if (session) {
    const account = doc.createElement('div');
    account.className = 'site-account';
    const avatar = doc.createElement('span');
    avatar.className = 'site-account-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = (session.user.name || 'Minha conta').trim().charAt(0).toLocaleUpperCase('pt-BR');
    const toggleLabel = doc.createElement('span');
    toggleLabel.className = 'site-account-toggle-label';
    toggleLabel.textContent = 'Minha conta';
    const chevron = doc.createElement('span');
    chevron.className = 'site-account-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    accountToggle.append(avatar, toggleLabel, chevron);
    const details = doc.createElement('span');
    details.className = 'site-account-details';
    const accountName = doc.createElement('span');
    accountName.className = 'site-account-name';
    accountName.textContent = session.user.name || 'Minha conta';
    const accountRole = doc.createElement('span');
    accountRole.className = 'site-account-role';
    accountRole.textContent = session.user.role === 'admin' ? 'Administrador' : 'Cliente';
    account.title = `${accountName.textContent} · ${accountRole.textContent}`;
    details.append(accountName, accountRole);
    account.append(details);
    const shortcuts = doc.createElement('nav');
    shortcuts.className = 'site-account-links';
    shortcuts.setAttribute('aria-label', 'Biblioteca e minha área');
    for (const destination of available.filter(({ screen }) => !creationScreens.includes(screen))) shortcuts.append(createLink(destination));
    const exit = doc.createElement('button');
    exit.type = 'button';
    exit.className = 'site-logout';
    const exitIcon = doc.createElement('span');
    exitIcon.className = 'site-nav-icon';
    exitIcon.setAttribute('aria-hidden', 'true');
    exitIcon.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v16h5M9 12h12m-4-4 4 4-4 4"/></svg>';
    const exitLabel = doc.createElement('span');
    exitLabel.textContent = 'Sair';
    exit.append(exitIcon, exitLabel);
    exit.addEventListener('click', async () => {
      exit.disabled = true;
      exitLabel.textContent = 'Saindo…';
      try { await logout(); }
      catch (error) {
        exit.disabled = false;
        exitLabel.textContent = 'Tentar novamente';
        accountName.textContent = error.message;
        accountRole.textContent = '';
        account.setAttribute('role', 'alert');
      }
    });
    dropdown.append(account, shortcuts);
    actions.append(exit);
  } else {
    accountToggle.textContent = 'Opções';
    const login = doc.createElement('a');
    login.href = '/login';
    login.textContent = 'Entrar';
    actions.append(login);
  }
  dropdown.append(actions);
  accountMenu.append(accountToggle, dropdown);
  nav.append(links);

  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'site-menu-toggle';
  toggle.setAttribute('aria-controls', nav.id);
  toggle.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path class="site-menu-open-icon" d="M4 6h16M4 12h16M4 18h16"/><path class="site-menu-close-icon" d="m6 6 12 12M6 18 18 6"/></svg>';
  if (editor) {
    const editorHeading = inner.querySelector('.stories-topbar, .indoor-heading, .a4-heading');
    if (editorHeading) inner.insertBefore(toggle, editorHeading);
    else inner.append(toggle);
    inner.append(nav, accountMenu);
  } else {
    inner.append(toggle, nav, accountMenu);
  }

  // The theme can mount before the session resolves or after this header.
  const theme = header.querySelector('.app-theme-toggle');
  if (theme) actions.prepend(theme);

  const compact = win.matchMedia('(max-width: 1060px)');
  const updateMenuPosition = () => {
    const bottom = header.getBoundingClientRect?.().bottom;
    if (Number.isFinite(bottom)) {
      nav.style.setProperty('--site-menu-top', `${Math.ceil(bottom)}px`);
      dropdown.style.setProperty('--site-menu-top', `${Math.ceil(bottom)}px`);
    }
  };
  const setAccountOpen = (open) => {
    accountToggle.setAttribute('aria-expanded', String(open));
    dropdown.hidden = !open;
    if (open) updateMenuPosition();
  };
  const setOpen = (open) => {
    const collapsed = editor || compact.matches;
    const expanded = collapsed && open;
    header.classList.toggle('site-header-compact', collapsed);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Fechar formatos de criação' : 'Abrir formatos de criação');
    nav.hidden = collapsed && !expanded;
    if (expanded) updateMenuPosition();
  };
  toggle.addEventListener('click', () => {
    setAccountOpen(false);
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });
  accountToggle.addEventListener('click', () => {
    setOpen(false);
    setAccountOpen(accountToggle.getAttribute('aria-expanded') !== 'true');
  });
  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (accountToggle.getAttribute('aria-expanded') === 'true') {
      setAccountOpen(false);
      accountToggle.focus();
    } else if (toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });
  doc.addEventListener('click', (event) => {
    if ((!nav.contains(event.target) && !toggle.contains(event.target))
      || (event.target.closest?.('a[href]') && nav.contains(event.target))) setOpen(false);
    if (!accountMenu.contains(event.target)
      || (event.target.closest?.('a[href]') && dropdown.contains(event.target))) setAccountOpen(false);
  });
  doc.addEventListener('focusin', (event) => {
    if (!nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    if (!accountMenu.contains(event.target)) setAccountOpen(false);
  });
  const closeMenus = () => { setOpen(false); setAccountOpen(false); };
  compact.addEventListener('change', closeMenus);
  win.addEventListener('resize', updateMenuPosition);
  win.visualViewport?.addEventListener('resize', updateMenuPosition);
  win.addEventListener('pageshow', closeMenus);
  toggle.hidden = !session;
  closeMenus();
}

export function hasSoftwareKeyboard({ editable, layoutHeight, visibleHeight, scale = 1 }) {
  // Safari can pan the visual viewport while the keyboard remains open. Panning
  // changes offsetTop, but does not reduce how much height the keyboard occupies.
  return Boolean(editable && Math.abs(scale - 1) < 0.05
    && layoutHeight - visibleHeight > Math.max(120, layoutHeight * 0.18));
}

export function initNavigationFeedback(win, doc) {
  let indicator;
  let timer;
  const hide = () => {
    if (indicator) indicator.hidden = true;
    win.clearTimeout(timer);
  };
  const show = () => {
    if (!indicator) {
      indicator = doc.createElement('div');
      indicator.className = 'app-navigation-loading';
      indicator.setAttribute('role', 'status');
      indicator.setAttribute('aria-live', 'polite');
      indicator.innerHTML = '<span class="app-navigation-progress" aria-hidden="true"></span><span class="app-navigation-message">Carregando tela…</span>';
      doc.body.append(indicator);
    }
    indicator.hidden = false;
    win.clearTimeout(timer);
    // A canceled unload prompt or a failed navigation must not leave stale UI.
    timer = win.setTimeout(hide, 15000);
  };
  doc.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const destination = new URL(link.href, win.location.href);
    if (destination.origin !== win.location.origin || !getAppScreen(destination.pathname)) return;
    if (destination.pathname === win.location.pathname && destination.search === win.location.search) return;
    // Allow other click handlers (including editor guards) to cancel navigation.
    Promise.resolve().then(() => { if (!event.defaultPrevented) show(); });
  });
  win.addEventListener('pageshow', hide);
  win.addEventListener('pagehide', hide);
  win.addEventListener('load', hide);
  if (doc.readyState === 'interactive' || doc.readyState === 'loading') show();
}

export function initAppShell(win = window, doc = document, options = {}) {
  const root = doc.documentElement;
  const screen = doc.body.classList.contains('offline-page') ? 'offline' : getAppScreen(win.location.pathname);
  const standalone = win.matchMedia('(display-mode: standalone)');
  const mobile = win.matchMedia('(max-width: 900px)');
  const updateDisplayMode = () => root.classList.toggle('is-standalone', standalone.matches || win.navigator.standalone === true);
  updateDisplayMode();
  standalone.addEventListener('change', updateDisplayMode);
  root.dataset.appScreen = screen || '';
  const ready = screen === 'offline' ? Promise.resolve(null) : Object.hasOwn(options, 'session') ? Promise.resolve(options.session) : sessionReady;
  const navigationReady = ready.then((session) => {
    doc.body.classList.toggle('is-admin', session?.user?.role === 'admin');
    initAppHeader(win, doc, screen, session);
    if (!session && screen !== 'offline') {
      const message = doc.createElement('section');
      message.className = 'app-session-error';
      message.setAttribute('role', 'alert');
      const text = doc.createElement('p');
      text.textContent = 'Não foi possível verificar seu acesso. Entre novamente ou recarregue a página.';
      const login = doc.createElement('a');
      login.href = '/login';
      login.textContent = 'Ir para o login';
      message.append(text, login);
      doc.body.append(message);
      return;
    }
    // Browsing screens share destinations. Editors keep their own step navigation.
    if (session && ['home', 'catalogue', 'campanha'].includes(screen)) {
      const nav = doc.createElement('nav');
      nav.className = 'app-tabbar';
      nav.setAttribute('aria-label', 'Formatos de criação');
      const tabs = getHeaderDestinations(session.user.role).filter(({ screen }) => creationScreens.includes(screen)
        && (screen !== 'indoor' || session.user.role === 'cliente'));
      nav.style.setProperty('--app-tab-count', tabs.length);
      for (const destination of tabs) {
        const link = doc.createElement('a');
        link.href = destination.href;
        link.innerHTML = `<span class="app-tab-icon"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${destination.icon}</svg></span><span>${destination.label}</span>`;
        if (screen === destination.screen) link.setAttribute('aria-current', 'page');
        nav.append(link);
      }
      doc.body.append(nav);
      doc.body.classList.add('has-app-tabbar');
    }
  });

  let baselineHeight = 0;
  let baselineWidth = 0;
  const updateViewport = () => {
    const viewport = win.visualViewport;
    const layoutHeight = Math.max(win.innerHeight || 0, root.clientHeight || 0);
    const layoutWidth = win.innerWidth || root.clientWidth || 0;
    const visibleHeight = viewport?.height || layoutHeight;
    const offsetTop = viewport?.offsetTop || 0;
    root.style.setProperty('--app-viewport-height', `${Math.round(visibleHeight)}px`);
    root.style.setProperty('--app-viewport-top', `${Math.round(offsetTop)}px`);
    const active = doc.activeElement;
    const editable = Boolean(active && !active.disabled && !active.readOnly && (
      active.isContentEditable || active.matches('textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([type="color"]):not([type="hidden"]):not([type="image"])')
    ));
    // Android may resize both layout and visual viewports. Keep the height from
    // before text entry, and discard it when rotation changes the layout width.
    if (Math.abs(layoutWidth - baselineWidth) > 80) baselineHeight = layoutHeight;
    baselineWidth = layoutWidth;
    if (!editable || !baselineHeight) baselineHeight = Math.max(layoutHeight, visibleHeight);
    root.classList.toggle('app-keyboard-open', mobile.matches && hasSoftwareKeyboard({
      editable, layoutHeight: baselineHeight, visibleHeight, scale: viewport?.scale || 1,
    }));
  };
  updateViewport();
  win.visualViewport?.addEventListener('resize', updateViewport);
  win.visualViewport?.addEventListener('scroll', updateViewport);
  win.addEventListener('resize', updateViewport);
  win.addEventListener('orientationchange', updateViewport);
  win.addEventListener('pageshow', updateViewport);
  doc.addEventListener('focusin', updateViewport);
  doc.addEventListener('focusout', () => win.requestAnimationFrame(updateViewport));
  mobile.addEventListener('change', updateViewport);
  initNavigationFeedback(win, doc);
  return navigationReady;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') initAppShell();
