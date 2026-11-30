/** Zoom changes only the preview's CSS size; the artwork and print resolution stay intact. */
export function initPrintPreviewZoom(root = document) {
  const find = selector => root.querySelector(selector);
  const viewport = find('#a4-preview-viewport');
  const canvas = find('#a4-canvas');
  const slider = find('#a4-zoom');
  if (!viewport || !canvas || !slider) return { syncControls() {} };
  const view = (root.ownerDocument || root).defaultView;
  const workspace = find('#a4-preview-panel');
  const controls = find('.a4-zoom-controls');
  const output = find('#a4-zoom-value');
  const increase = find('#a4-zoom-in');
  const decrease = find('#a4-zoom-out');
  const fit = find('#a4-zoom-fit');
  const media = view.matchMedia('(min-width: 901px)');
  const minimum = Number(slider.min), maximum = Number(slider.max), step = Number(slider.step);
  let zoom = 100, baseWidth = 0, busy = false;

  function syncControls(disabled = busy) {
    busy = disabled;
    slider.disabled = fit.disabled = busy;
    increase.disabled = busy || zoom >= maximum;
    decrease.disabled = busy || zoom <= minimum;
  }

  function render() {
    // Keep the point at the center of the viewport visible while changing scale.
    const oldWidth = canvas.getBoundingClientRect().width;
    const oldHeight = canvas.getBoundingClientRect().height;
    const centerX = oldWidth ? (viewport.scrollLeft + viewport.clientWidth / 2 - canvas.offsetLeft) / oldWidth : .5;
    const centerY = oldHeight ? (viewport.scrollTop + viewport.clientHeight / 2 - canvas.offsetTop) / oldHeight : .5;
    viewport.style.setProperty('--a4-preview-width', `${baseWidth * zoom / 100}px`);
    slider.value = String(zoom);
    slider.setAttribute('aria-valuetext', `${zoom}%`);
    output.value = output.textContent = `${zoom}%`;
    syncControls();
    if (zoom <= 100) viewport.scrollTo(0, 0);
    else viewport.scrollTo({
      left: canvas.offsetLeft + centerX * canvas.getBoundingClientRect().width - viewport.clientWidth / 2,
      top: canvas.offsetTop + centerY * canvas.getBoundingClientRect().height - viewport.clientHeight / 2,
    });
  }

  function resize() {
    const availableWidth = viewport.clientWidth - 32;
    // Leave room for the horizontal scrollbar at larger scales without changing the fit size.
    const availableHeight = viewport.getBoundingClientRect().height - 48;
    const next = Math.max(1, Math.min(availableWidth, availableHeight * canvas.width / canvas.height));
    if (Math.abs(next - baseWidth) < .1) return;
    baseWidth = next;
    render();
  }

  function setZoom(value) {
    const number = Number(value);
    zoom = Math.max(minimum, Math.min(maximum, Math.round((Number.isFinite(number) ? number : 100) / step) * step));
    render();
  }
  function syncOrientation() {
    slider.setAttribute('aria-orientation', media.matches ? 'vertical' : 'horizontal');
    resize();
  }
  increase.addEventListener('click', () => setZoom(zoom + step));
  decrease.addEventListener('click', () => setZoom(zoom - step));
  slider.addEventListener('input', () => setZoom(slider.value));
  fit.addEventListener('click', () => setZoom(100));
  media.addEventListener('change', syncOrientation);
  workspace.classList.add('has-preview-zoom');
  controls.hidden = false;
  syncOrientation();
  const observer = new view.ResizeObserver(resize);
  observer.observe(viewport);
  return { syncControls, resize };
}
