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
    const viewportRect = viewport.getBoundingClientRect();
    const oldRect = canvas.getBoundingClientRect();
    const centerX = oldRect.width
      ? Math.max(0, Math.min(1, (viewport.clientWidth / 2 - (oldRect.left - viewportRect.left)) / oldRect.width))
      : .5;
    const centerY = oldRect.height
      ? Math.max(0, Math.min(1, (viewport.clientHeight / 2 - (oldRect.top - viewportRect.top)) / oldRect.height))
      : .5;
    viewport.style.setProperty('--a4-preview-width', `${baseWidth * zoom / 100}px`);
    slider.value = String(zoom);
    slider.setAttribute('aria-valuetext', `${zoom}%`);
    output.value = output.textContent = `${zoom}%`;
    syncControls();
    const nextViewportRect = viewport.getBoundingClientRect();
    const nextRect = canvas.getBoundingClientRect();
    viewport.scrollTo({
      left: nextRect.left - nextViewportRect.left + viewport.scrollLeft + centerX * nextRect.width - viewport.clientWidth / 2,
      top: nextRect.top - nextViewportRect.top + viewport.scrollTop + centerY * nextRect.height - viewport.clientHeight / 2,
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
  viewport.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;
    const deltaScale = event.deltaMode === 1
      ? 16
      : event.deltaMode === 2 ? viewport.clientHeight : 1;
    let deltaX = event.deltaX * deltaScale;
    let deltaY = event.deltaY * deltaScale;
    if (event.shiftKey && deltaX === 0) {
      deltaX = deltaY;
      deltaY = 0;
    }
    const maxLeft = viewport.scrollWidth - viewport.clientWidth;
    const maxTop = viewport.scrollHeight - viewport.clientHeight;
    if (maxLeft <= 0 && maxTop <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    viewport.scrollLeft = Math.max(0, Math.min(maxLeft, viewport.scrollLeft + deltaX));
    viewport.scrollTop = Math.max(0, Math.min(maxTop, viewport.scrollTop + deltaY));
  }, { capture: true, passive: false });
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
