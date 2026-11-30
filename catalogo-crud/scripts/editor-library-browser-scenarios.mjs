import assert from 'node:assert/strict';
import { TOUR_VERSION } from '../public/js/features/tour/steps.js';

// Exercise real pointer and keyboard events, including layout and focus after reflow.
export async function checkEditorLibraries({ viewport, navigate, waitFor, evaluate, fill, screenshot, noOverflow, cdp }) {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('vidamix:tour', ${JSON.stringify(JSON.stringify({ version: TOUR_VERSION, dismissed: true, pages: {} }))});` });
  const node = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const visible = selector => `${node(selector)}?.checkVisibility()`;
  async function click(selector) {
    await waitFor(`${visible(selector)} && !${node(selector)}.disabled`);
    await evaluate(`${node(selector)}.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})`);
    const point = await evaluate(`(()=>{const el=${node(selector)},r=el.getBoundingClientRect();
      const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,reachable:el.contains(document.elementFromPoint(x,y))};})()`);
    assert.equal(point.reachable, true, `${selector} must be reachable by pointer`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  }
  async function key(key, code, windowsVirtualKeyCode) {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode,
      ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}) });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
  }
  const formats = [
    ...['stories', 'feed'].map(route => ({ route, prefix: 'story', workspace: '.story-workspace',
      background: '#story-background-section', products: '#story-product-section', search: '#story-product-search',
      card: '.story-product-option', price: '#story-price', backgroundCard: '.story-background-option', mobileDialog: true })),
    ...['a4', 'precificador'].map(route => ({ route, prefix: 'a4', workspace: '#a4-preview-panel',
      background: '#a4-background-settings', products: '#a4-catalog-settings', search: '#a4-search',
      card: '.a4-product', price: '#a4-selected [data-price-field="price"]', backgroundCard: '.a4-background', page: '#a4-page-settings' })),
    { route: 'indoor-h', prefix: 'indoor', workspace: '#indoor-preview-panel', background: '#indoor-background-panel',
      products: '#indoor-products-panel', search: '#indoor-search', card: '.indoor-product',
      price: '#indoor-selected .indoor-price:last-child input', backgroundCard: '.indoor-background-option' },
  ];
  for (const format of formats) {
    const { route, prefix, workspace, background, products, search, card, price, backgroundCard, page, mobileDialog } = format;
    const library = `#${prefix}-library-sidebar`, opener = id => `#${prefix}-${id}-menu-button`;
    const close = `#${prefix}-library-close`, done = `#${prefix}-library-done`;
    const expanded = id => `${node(opener(id))}.getAttribute('aria-expanded') === 'true'`;
    const closed = `!${visible(library)}`;
    const assertPanel = async (id, section, other) => {
      await waitFor(`${visible(library)} && ${visible(section)} && !${visible(other)}`);
      assert.equal(await evaluate(expanded(id)), true, `${route}: expanded ${id}`);
      assert.equal(await evaluate(`document.querySelectorAll('[data-${prefix}-library-panel][aria-expanded="true"]').length`), 1);
    };
    await viewport(1440, 1000); await navigate(`/artes/${route}`);
    await waitFor(`${node(card)} && ${node(backgroundCard)} && !document.querySelector('.pwa-launch')`);
    await waitFor(closed);
    const wide = await evaluate(`${node(workspace)}.getBoundingClientRect().width`);
    await click(opener('background')); await assertPanel('background', background, products);
    assert.ok(await evaluate(`${node(workspace)}.getBoundingClientRect().width`) < wide - 150, `${route}: closing must reclaim canvas space`);
    await click(backgroundCard);
    if (await evaluate(visible(library))) await key('Escape', 'Escape', 27);
    await waitFor(closed);
    await click(opener('products')); await assertPanel('products', products, background);
    assert.equal(await evaluate('document.activeElement.id'), search.slice(1), `${route}: focus search on open`);
    await click(card);
    await waitFor(`${node(`${card}[aria-pressed="true"]`)} && !${node(price)}.disabled`);
    await fill(price, '2999');
    const savedPrice = await evaluate(`${node(price)}.value`);
    assert.ok(savedPrice.includes('29'), `${route}: price entry`);
    // Retraction must not discard selection, query, prices, or page configuration.
    if (!await evaluate(visible(library))) await click(opener('products'));
    const query = await evaluate(`${node(`${card} strong`)}.textContent`);
    await fill(search, query);
    await waitFor(node(`${card}[aria-pressed="true"]`));
    await click(opener('background')); await assertPanel('background', background, products);
    await click(opener('products')); await assertPanel('products', products, background);
    assert.equal(await evaluate(`${node(search)}.value`), query);
    assert.equal(await evaluate(`${node(price)}.value`), savedPrice);
    // Stories reserves Escape in a populated search for clearing the query.
    await key('Tab', 'Tab', 9);
    await key('Escape', 'Escape', 27); await waitFor(closed);
    assert.equal(await evaluate('document.activeElement.id'), opener('products').slice(1));
    // Keyboard activation of the opener, then close with the header button.
    await key('Enter', 'Enter', 13); await assertPanel('products', products, background);
    await click(close); await waitFor(closed);
    assert.equal(await evaluate('document.activeElement.id'), opener('products').slice(1));
    await click(opener('products')); await click(opener('products')); await waitFor(closed);
    if (page) {
      await click(opener('page')); await assertPanel('page', page, products);
      if (route === 'precificador') {
        assert.equal(await evaluate("document.getElementById('a4-orientation').value"), 'landscape');
        await click('#a4-include-images');
      }
      await click(close);
    }
    await screenshot(`${route}-closed`);
    await click(opener('products')); await screenshot(`${route}-products`);
    if (!mobileDialog) { await click(done); await waitFor(closed); await click(opener('products')); }
    for (const width of [1024, 901]) {
      await viewport(width, 1000); await noOverflow(`${route} open ${width}px`);
      await click(close); await noOverflow(`${route} closed ${width}px`);
      await click(opener('products'));
    }
    if (!mobileDialog) {
      // Crossing the breakpoint keeps the focused editor and its content usable.
      await viewport(390, 844);
      await waitFor(`${visible(library)} && ${visible(background)} && ${visible(products)} && !${visible(opener('products'))}`);
      assert.equal(await evaluate('document.activeElement.id'), search.slice(1));
      await noOverflow(`${route} mobile`);
      await click(done);
      assert.equal(await evaluate('document.activeElement.id'), workspace.slice(1));
      if (prefix === 'indoor') {
        await click('#indoor-products-toggle');
        assert.equal(await evaluate("document.getElementById('indoor-products-content').hidden"), true);
      }
      await viewport(1440, 1000);
      if (prefix !== 'indoor') { await waitFor(closed); await click(opener('products')); }
      await assertPanel('products', products, background);
      assert.equal(await evaluate('document.activeElement.id'), search.slice(1));
      await viewport(390, 844); await waitFor(`${visible(background)} && ${visible(search)}`);
      assert.equal(await evaluate('document.activeElement.id'), search.slice(1));
      await viewport(1440, 1000); await assertPanel('products', products, background);
      if (route === 'precificador') {
        assert.equal(await evaluate("document.getElementById('a4-include-images').checked"), true);
        assert.equal(await evaluate("document.getElementById('a4-orientation').value"), 'landscape');
      }
    } else {
      await viewport(390, 844); await noOverflow(`${route} mobile`);
      if (!await evaluate(visible(search))) await click('#story-mobile-products-button');
      await waitFor(visible(search));
      assert.equal(await evaluate(`${node(search)}.value`), query);
      await click(search);
      await viewport(1440, 1000); await assertPanel('products', products, background);
    }
    assert.equal(await evaluate(`${node(price)}.value`), savedPrice);
    await evaluate("document.documentElement.dataset.theme='dark'");
    await screenshot(`${route}-dark`);
    await evaluate("document.documentElement.dataset.theme='light'");
    await viewport(390, 844); await noOverflow(`${route} mobile final`);
    await screenshot(`${route}-mobile`);
    console.log(`PASS: ${route} retractable library`);
  }
}
