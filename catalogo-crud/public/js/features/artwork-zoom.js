/**
 * Shared preview zoom for every artwork editor (Stories, Feed, A4, Precificador).
 *
 * Only the preview's CSS width changes; the canvas keeps its export resolution.
 * 100% fits the whole artwork inside the viewport. Above that the viewport is an
 * ordinary scroll container, so the mouse wheel, trackpad and scrollbars pan the
 * artwork natively (Shift + wheel pans sideways). Ctrl/⌘ + wheel and trackpad
 * pinch zoom around the pointer; the side bar and buttons zoom around the centre.
 */
const BUTTON_STEP = 25;
const WHEEL_SENSITIVITY = 0.0018;

export function createArtworkZoom({
  viewport,
  target,
  aspectRatio,
  controls = {},
  contentPadding = 0,
  maxBaseWidth = () => Infinity,
  isEnabled = () => true,
  onChange = () => {},
}) {
  const { slider, output, zoomIn, zoomOut, fit } = controls;
  const noop = { get zoom() { return 100; }, setZoom() {}, fit() {}, refresh() {}, setBusy() {} };
  if (!viewport || !target) return noop;
  const view = viewport.ownerDocument.defaultView;
  const minimum = Number(slider?.min) || 25;
  const maximum = Number(slider?.max) || 300;
  let zoom = clamp(Number(slider?.value) || 100, minimum, maximum);
  let baseWidth = 0;
  let busy = false;

  function clamp(value, low, high) { return Math.min(high, Math.max(low, value)); }

  function ratio() {
    const value = Number(aspectRatio());
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  /** Width at 100%: measured from the border box so scrollbars appearing at higher zoom never shift the fit. */
  function measureBaseWidth() {
    const style = view.getComputedStyle(viewport);
    const borderX = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const borderY = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    // `scrollbar-gutter: stable` always reserves the vertical bar; reserve the same for the horizontal one.
    const scrollbar = Math.max(0, viewport.offsetWidth - borderX - viewport.clientWidth);
    const width = viewport.offsetWidth - borderX - scrollbar
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - contentPadding * 2;
    const height = viewport.offsetHeight - borderY - scrollbar
      - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - contentPadding * 2;
    return Math.max(1, Math.min(width, height * ratio(), maxBaseWidth()));
  }

  function syncControls() {
    const percent = Math.round(zoom);
    if (slider) {
      slider.value = String(percent);
      slider.setAttribute('aria-valuetext', `${percent}%`);
      slider.disabled = busy;
    }
    if (output) output.value = output.textContent = `${percent}%`;
    if (fit) fit.disabled = busy;
    if (zoomIn) zoomIn.disabled = busy || zoom >= maximum - 0.5;
    if (zoomOut) zoomOut.disabled = busy || zoom <= minimum + 0.5;
  }

  /**
   * Resizes the artwork so the point under `anchor` (client coordinates, the
   * viewport centre by default) stays under it, like design and map tools do.
   */
  function render(anchor) {
    if (!isEnabled()) {
      target.style.removeProperty('width');
      syncControls();
      return;
    }
    const box = viewport.getBoundingClientRect();
    const before = target.getBoundingClientRect();
    const originX = box.left + viewport.clientLeft;
    const originY = box.top + viewport.clientTop;
    const pointX = anchor ? anchor.x - originX : viewport.clientWidth / 2;
    const pointY = anchor ? anchor.y - originY : viewport.clientHeight / 2;
    const fractionX = before.width ? (originX + pointX - before.left) / before.width : 0.5;
    const fractionY = before.height ? (originY + pointY - before.top) / before.height : 0.5;

    target.style.width = `${(baseWidth * zoom / 100).toFixed(2)}px`;

    const after = target.getBoundingClientRect();
    viewport.scrollLeft += after.left + fractionX * after.width - (originX + pointX);
    viewport.scrollTop += after.top + fractionY * after.height - (originY + pointY);
    syncControls();
    onChange(Math.round(zoom));
  }

  function setZoom(value, anchor) {
    const number = Number(value);
    zoom = clamp(Number.isFinite(number) ? number : 100, minimum, maximum);
    if (!baseWidth) baseWidth = measureBaseWidth();
    render(anchor);
  }

  function step(direction) {
    // Snap to the next round value (25, 50, 75, 100, 125…) so the buttons feel predictable.
    const next = direction > 0
      ? Math.floor(zoom / BUTTON_STEP + 1e-6) * BUTTON_STEP + BUTTON_STEP
      : Math.ceil(zoom / BUTTON_STEP - 1e-6) * BUTTON_STEP - BUTTON_STEP;
    setZoom(next);
  }

  /** Recompute the 100% size after the viewport, sidebar or artwork format changes. */
  function refresh() {
    const next = measureBaseWidth();
    if (Math.abs(next - baseWidth) < 0.5 && isEnabled() === Boolean(target.style.width)) return;
    baseWidth = next;
    render();
  }

  slider?.addEventListener('input', () => setZoom(slider.value));
  zoomIn?.addEventListener('click', () => step(1));
  zoomOut?.addEventListener('click', () => step(-1));
  fit?.addEventListener('click', () => {
    setZoom(100);
    viewport.scrollTo({ left: 0, top: 0 });
  });

  // Plain wheel scrolls natively. Ctrl/⌘ + wheel (and trackpad pinch, which the
  // browser reports as Ctrl + wheel) zooms the artwork instead of the page.
  viewport.addEventListener('wheel', (event) => {
    if (!(event.ctrlKey || event.metaKey) || busy || !isEnabled()) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    const delta = clamp(event.deltaY * unit, -240, 240);
    setZoom(zoom * Math.exp(-delta * WHEEL_SENSITIVITY), { x: event.clientX, y: event.clientY });
  }, { passive: false });

  viewport.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || busy || !isEnabled()) return;
    if (event.key === '+' || event.key === '=') step(1);
    else if (event.key === '-' || event.key === '_') step(-1);
    else if (event.key === '0') setZoom(100);
    else return;
    event.preventDefault();
  });

  if (view.ResizeObserver) new view.ResizeObserver(() => refresh()).observe(viewport);
  baseWidth = measureBaseWidth();
  render();

  return {
    get zoom() { return Math.round(zoom); },
    setZoom,
    fit: () => setZoom(100),
    refresh,
    setBusy(value) {
      busy = Boolean(value);
      syncControls();
    },
  };
}
