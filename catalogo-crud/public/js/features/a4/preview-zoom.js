import { createArtworkZoom } from '../artwork-zoom.js';

/** Zoom changes only the preview's CSS size; the artwork and print resolution stay intact. */
export function initPrintPreviewZoom(root = document) {
  const find = selector => root.querySelector(selector);
  const viewport = find('#a4-preview-viewport');
  const canvas = find('#a4-canvas');
  const slider = find('#a4-zoom');
  if (!viewport || !canvas || !slider) return { syncControls() {}, resize() {} };
  const view = (root.ownerDocument || root).defaultView;
  const workspace = find('#a4-preview-panel');
  const controls = find('.a4-zoom-controls');
  const media = view.matchMedia('(min-width: 901px)');

  workspace?.classList.add('has-preview-zoom');
  if (controls) controls.hidden = false;
  const zoom = createArtworkZoom({
    viewport,
    target: canvas,
    aspectRatio: () => canvas.width / canvas.height,
    contentPadding: 16,
    controls: {
      slider,
      output: find('#a4-zoom-value'),
      zoomIn: find('#a4-zoom-in'),
      zoomOut: find('#a4-zoom-out'),
      fit: find('#a4-zoom-fit'),
    },
  });

  function syncOrientation() {
    slider.setAttribute('aria-orientation', media.matches ? 'vertical' : 'horizontal');
    zoom.refresh();
  }
  media.addEventListener('change', syncOrientation);
  syncOrientation();
  return {
    syncControls: busy => zoom.setBusy(busy),
    resize: () => zoom.refresh(),
  };
}
