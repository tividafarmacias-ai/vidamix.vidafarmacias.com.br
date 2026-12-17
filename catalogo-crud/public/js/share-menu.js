/** Bind a button to a small menu of related output actions. */
export function bindOptionMenu(toggle, menu) {
  const root = toggle?.parentElement;
  if (!toggle || !menu || !root) return { close() {} };

  function close({ restoreFocus = false } = {}) {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus && !toggle.disabled) toggle.focus({ preventScroll: true });
  }

  toggle.addEventListener('click', () => {
    if (toggle.disabled) return;
    const opening = menu.hidden;
    menu.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
    if (opening) menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  });
  menu.addEventListener('click', (event) => {
    if (event.target.closest?.('button:not(:disabled)')) close({ restoreFocus: true });
  });
  document.addEventListener('pointerdown', (event) => {
    if (!root.contains(event.target)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.hidden) return;
    event.preventDefault();
    close({ restoreFocus: true });
  });

  return { close };
}
