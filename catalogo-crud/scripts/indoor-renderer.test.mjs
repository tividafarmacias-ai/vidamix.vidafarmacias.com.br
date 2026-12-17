import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INDOOR_WIDTH, INDOOR_HEIGHT, INDOOR_PRODUCT_COUNT, INDOOR_INTRO_DURATION,
  getIndoorDuration, getIndoorMotionRanges, getCarouselState, drawIndoorFrame,
} from '../public/js/features/indoor/renderer.js';
import { INDOOR_DURATION_TIERS } from '../public/js/features/indoor/model.js';
import { getStoryVideoFramePlan } from '../public/js/features/stories/video-export.js';

function mockContext() {
  const stack = [];
  const calls = [];
  const context = {
    calls,
    font: '10px Arial',
    globalAlpha: 0.4,
    shadowBlur: 8,
    offsetX: 0,
    save() {
      stack.push(Object.fromEntries(Object.entries(this).filter(([, value]) => typeof value !== 'function' && value !== calls)));
    },
    restore() {
      const state = stack.pop();
      assert.ok(state, 'every restore must have a matching save');
      for (const key of Object.keys(this)) {
        if (typeof this[key] !== 'function' && this[key] !== calls) delete this[key];
      }
      Object.assign(this, state);
    },
    setTransform() { this.offsetX = 0; },
    translate(x) { this.offsetX += x; },
    measureText(value) { return { width: Array.from(value).length * Number(this.font.match(/([\d.]+)px/)[1]) * 0.6 }; },
    fillText(text, x, y) {
      calls.push({ type: 'text', text, x, y, width: this.measureText(text).width, font: this.font, color: this.fillStyle, offsetX: this.offsetX });
    },
    drawImage(...args) { calls.push({ type: 'image', args, offsetX: this.offsetX, alpha: this.globalAlpha }); },
    fillRect(...args) { calls.push({ type: 'fillRect', args }); },
    rect(...args) { calls.push({ type: 'clipRect', args }); },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    fill() { calls.push({ type: 'fill', color: this.fillStyle }); },
    clip() {},
    assertBalanced() { assert.equal(stack.length, 0); },
  };
  return context;
}

function snapshot(overrides = {}) {
  return {
    background: { width: 1920, height: 1080, id: 'background' },
    products: Array.from({ length: 5 }, (_, index) => ({
      product: { nome: `Produto ${index + 1}`, subtitulo: 'Conteúdo da embalagem', fabricante: 'StudioVida' },
      image: { width: 600, height: 1000, id: index },
      price: 'R$ 19,90',
    })),
    ...overrides,
  };
}

test('Indoor motion maps preserve zoom, reveal, mixed product transitions and both loop endings', () => {
  for (const hasWallpaper of [false, true]) {
    for (const tiers of [[10, 10, 10, 10, 10], [20, 10, 15, 10, 20]]) {
      const input = snapshot({ wallpaper: hasWallpaper ? { width: 1920, height: 1080, id: 'wallpaper' } : null });
      input.products.forEach((entry, index) => { entry.duration = tiers[index]; });
      const duration = getIndoorDuration(hasWallpaper, input.products);
      const plan = getStoryVideoFramePlan({ duration, motionRanges: getIndoorMotionRanges({ hasWallpaper, products: input.products }) });
      assert.ok(plan.length < duration * 30 / 8, 'At least 87.5% fewer frames for these carousels');
      if (hasWallpaper) {
        assert.ok(plan.filter(sample => sample.startFrame < 90).every(sample => sample.endFrame - sample.startFrame === 1),
          'The entire opening moves, including the zoom before the reveal');
      }
      for (const sample of plan) {
        const first = mockContext();
        drawIndoorFrame(first, input, sample.startFrame / 30);
        for (let frame = sample.startFrame + 1; frame < sample.endFrame; frame += 1) {
          const skipped = mockContext();
          drawIndoorFrame(skipped, input, frame / 30);
          assert.deepEqual(skipped.calls, first.calls, `Cannot skip motion at ${frame / 30}s`);
        }
      }
    }
  }
});

test('Indoor defaults to ten-second offers and sums the 10, 15 and 20-second tiers', () => {
  assert.deepEqual([INDOOR_WIDTH, INDOOR_HEIGHT, INDOOR_PRODUCT_COUNT, INDOOR_INTRO_DURATION], [1920, 1080, 5, 3]);
  assert.deepEqual(INDOOR_DURATION_TIERS, [10, 15, 20]);
  const defaults = Array.from({ length: 5 }, () => ({}));
  assert.equal(getIndoorDuration(false, defaults), 50);
  assert.equal(getIndoorDuration(true, defaults), 53);
  const tiers = [10, 15, 20, 10, 15].map((duration) => ({ duration }));
  assert.equal(getIndoorDuration(false, tiers), 70);
  assert.equal(getIndoorDuration(true, tiers), 73);
  const starts = [0, 10, 25, 45, 55];
  for (let index = 0; index < 5; index += 1) {
    for (const phase of [0, 4, tiers[index].duration / 2]) {
      const state = getCarouselState(starts[index] + phase, { products: tiers });
      assert.equal(state.index, index);
      assert.equal(state.transition, false);
      assert.deepEqual(state.slides, [{ index, offsetX: 0, opacity: 1 }]);
      assert.deepEqual(getCarouselState(starts[index] + phase, { products: tiers }), state);
    }
  }
  assert.deepEqual(getCarouselState(70, { products: tiers }), getCarouselState(0, { products: tiers }));
  assert.deepEqual(getCarouselState(140, { products: tiers }), getCarouselState(0, { products: tiers }));
  for (const invalid of [-10, NaN, Infinity, undefined]) {
    assert.deepEqual(getCarouselState(invalid, { products: tiers }), getCarouselState(0, { products: tiers }));
  }
});

test('each transition slides to the next product and the last slides back to the first', () => {
  const tiers = [10, 15, 20, 10, 15].map((duration) => ({ duration }));
  const starts = [0, 10, 25, 45, 55];
  for (let index = 0; index < 5; index += 1) {
    const middle = getCarouselState(starts[index] + tiers[index].duration - 0.175, { products: tiers });
    assert.equal(middle.transition, true);
    assert.equal(middle.nextIndex, (index + 1) % 5);
    assert.ok(Math.abs(middle.progress - 0.5) < 1e-12);
    assert.equal(middle.slides.length, 2);
    assert.ok(Math.abs(middle.slides[0].offsetX + 640) < 1e-8);
    assert.ok(Math.abs(middle.slides[1].offsetX - 640) < 1e-8);
    assert.ok(Math.abs(middle.slides[1].offsetX - middle.slides[0].offsetX - 1280) < 1e-8);
    const before = getCarouselState(starts[index] + tiers[index].duration - 0.000001, { products: tiers });
    const after = getCarouselState(starts[index] + tiers[index].duration, { products: tiers });
    assert.ok(Math.abs(before.slides[1].offsetX - after.slides[0].offsetX) < 0.001);
    assert.equal(before.slides[1].index, after.slides[0].index);
  }
});

test('renderer paints only the visible product, or two products during a transition', () => {
  const input = snapshot();
  for (const [seconds, expectedProducts] of [[1, [0]], [16, [1]], [39.9, [3, 4]]]) {
    const context = mockContext();
    const state = drawIndoorFrame(context, input, seconds);
    assert.deepEqual(state, getCarouselState(seconds, { products: input.products }));
    assert.deepEqual(context.calls.filter((call) => call.type === 'image').map((call) => call.args[0].id), ['background', ...expectedProducts]);
    assert.equal(context.globalAlpha, 0.4);
    assert.equal(context.shadowBlur, 8);
    context.assertBalanced();
  }
});

test('background cover crops without distortion and product contain fits the safe area', () => {
  const input = snapshot({ background: { width: 1000, height: 1000 } });
  input.products[0].image = { width: 4000, height: 100 };
  const context = mockContext();
  drawIndoorFrame(context, input, 0);
  const images = context.calls.filter((call) => call.type === 'image');
  const [, sx, sy, sw, sh, dx, dy, dw, dh] = images[0].args;
  assert.deepEqual([sx, sy, sw, sh, dx, dy, dw, dh], [0, 218.75, 1000, 562.5, 0, 0, 1920, 1080]);
  assert.ok(Math.abs(sw / sh - dw / dh) < 1e-10);
  const [, x, y, width, height] = images[1].args;
  assert.equal(width / height, 40);
  assert.ok(x >= 340 && y >= 274 && x + width <= 880 && y + height <= 1024);
  assert.deepEqual(context.calls.find((call) => call.type === 'clipRect').args, [324, 270, 1280, 762]);
  context.assertBalanced();
});

test('long names, descriptions, manufacturer and prices remain inside the details card', () => {
  const input = snapshot();
  Object.assign(input.products[0], {
    product: { nome: 'Nome muito longo de produto '.repeat(1000), subtitulo: 'Descrição e quantidade '.repeat(1000), fabricante: 'Fabricante'.repeat(1000) },
    price: `R$ ${'999'.repeat(1000)},99`,
  });
  const context = mockContext();
  drawIndoorFrame(context, input, 0);
  const textCalls = context.calls.filter((call) => call.type === 'text');
  assert.equal(textCalls.length, 8, 'one manufacturer, three title lines, two description lines, price label and value');
  assert.ok(textCalls.some((call) => call.text.endsWith('…')));
  for (const call of textCalls) {
    assert.ok(call.text.length < 100);
    assert.ok(call.width <= 574);
    assert.ok(call.x >= 968 && call.x + call.width <= 1542);
    assert.ok(call.y >= 380 && call.y + Number(call.font.match(/([\d.]+)px/)[1]) <= 1020);
  }
  context.assertBalanced();
});

test('price is optional and no preview controls or timing labels are painted', () => {
  const input = snapshot();
  input.products[0].price = '';
  const context = mockContext();
  drawIndoorFrame(context, input, 0);
  const texts = context.calls.filter((call) => call.type === 'text').map((call) => call.text);
  assert.deepEqual(texts, ['StudioVida', 'Produto 1', 'Conteúdo da embalagem']);
});

test('stationary and sliding offers are clipped clear of the actual templates campaign marks', () => {
  for (const seconds of [0, 7.825, 15.825, 31.9, 39.9999]) {
    const context = mockContext();
    drawIndoorFrame(context, snapshot(), seconds);
    const clipIndex = context.calls.findIndex((call) => call.type === 'clipRect');
    const clip = context.calls[clipIndex].args;
    assert.deepEqual(clip, [324, 270, 1280, 762]);
    assert.ok(clip[0] >= 324 && clip[1] >= 270, 'reserve the title at the top and balloons at either side');
    assert.ok(clipIndex > 0, 'paint the fixed background before restricting moving content');
    for (const [index, call] of context.calls.entries()) {
      if (call.type === 'text' || (call.type === 'image' && call.args[0].id !== 'background')) {
        assert.ok(index > clipIndex, 'all product images and offer text must be drawn within the clip');
      }
    }
    context.assertBalanced();
  }
});

test('renderer rejects empty or invalid selections and does not mutate the snapshot', () => {
  for (const products of [[], [null, {}, {}, {}, {}]]) {
    const context = mockContext();
    assert.throws(() => drawIndoorFrame(context, snapshot({ products }), 0), /ao menos um produto válido/);
    assert.equal(context.calls.length, 0);
    context.assertBalanced();
  }
  const input = snapshot();
  const original = structuredClone(input);
  drawIndoorFrame(mockContext(), input, 2.9);
  assert.deepEqual(input, original);
});

test('renderer restores all canvas state when drawing fails', () => {
  const context = mockContext();
  context.fillText = () => { throw new Error('draw failure'); };
  assert.throws(() => drawIndoorFrame(context, snapshot(), 2.9), /draw failure/);
  assert.equal(context.globalAlpha, 0.4);
  assert.equal(context.shadowBlur, 8);
  context.assertBalanced();
});

test('normal and promotional prices have separate space below long descriptions', () => {
  const input = snapshot();
  input.products[0].originalPrice = 'R$ 29,90';
  input.products[0].product.nome = 'Produto com nome extenso '.repeat(20);
  input.products[0].product.subtitulo = 'Descri??o da embalagem '.repeat(20);
  const context = mockContext();
  drawIndoorFrame(context, input, 0);
  const texts = context.calls.filter(call => call.type === 'text');
  const normal = texts.find(call => call.text === 'De R$ 29,90');
  const promo = texts.find(call => call.text === 'R$ 19,90');
  assert.ok(normal && promo);
  assert.ok(texts.some(call => call.text === 'por'));
  const fontSize = call => Number(call.font.match(/([\d.]+)px/)[1]);
  for (const description of texts.slice(0, 6)) {
    assert.ok(description.y + fontSize(description) < normal.y - 18);
  }
  assert.ok(normal.y + fontSize(normal) < promo.y);
  assert.ok(fontSize(promo) > fontSize(normal));
  assert.ok(context.calls.some(call => call.type === 'fillRect' && call.args[1] === normal.y + 28 && call.args[3] === 3));
});

test('short descriptions keep the offer close and the promotional price dominates', () => {
  const input = snapshot();
  input.products[0].originalPrice = 'R$ 10,45';
  input.products[0].price = 'R$ 10,00';
  const context = mockContext();
  drawIndoorFrame(context, input, 0);
  const texts = context.calls.filter(call => call.type === 'text');
  const subtitle = texts[2];
  const normal = texts.find(call => call.text === 'De R$ 10,45');
  const price = texts.find(call => call.text === 'R$ 10,00');
  assert.ok(texts.some(call => call.text === '4,31% OFF'));
  assert.ok(normal.y - subtitle.y < 180, 'the price sits directly below the description card');
  assert.ok(!texts.some(call => call.text === 'OFERTA'), 'reference has no colored offer badge');
  assert.ok(Number(price.font.match(/([\d.]+)px/)[1]) >= 112);
  assert.ok(price.y + Number(price.font.match(/([\d.]+)px/)[1]) <= 1020);
});

test('promotional price uses the campaign color with a dark fallback for bright backgrounds', () => {
  for (const badgeTheme of [{ fill: 'rgb(0, 104, 168)', text: '#ffffff' }, { fill: 'rgb(250, 220, 30)', text: '#0b2b33' }]) {
    const input = snapshot({ badgeTheme });
    input.products[0].originalPrice = 'R$ 29,90';
    const context = mockContext();
    drawIndoorFrame(context, input, 0);
    assert.equal(context.calls.find(call => call.text === 'De R$ 29,90').color, '#080808');
    assert.equal(context.calls.find(call => call.text === 'por').color, '#080808');
    assert.equal(context.calls.find(call => call.text === 'R$ 19,90').color,
      badgeTheme.text === '#ffffff' ? badgeTheme.fill : '#142c54');
  }
});

test('wallpaper opens alone, reveals the first offer, then returns seamlessly at the loop boundary', () => {
  const input = snapshot({ wallpaper: { width: 1920, height: 1080, id: 'wallpaper' } });
  for (const time of [0, 1, 2]) {
    const context = mockContext();
    const state = drawIndoorFrame(context, input, time);
    assert.equal(state.phase, 'intro');
    assert.equal(state.index, -1);
    assert.deepEqual(context.calls.filter(call => call.type === 'image').map(call => call.args[0].id), ['wallpaper']);
    assert.ok(!context.calls.some(call => call.type === 'text'), 'intro must not include a product or price');
    context.assertBalanced();
  }
  const reveal = mockContext();
  const state = drawIndoorFrame(reveal, input, 2.55);
  assert.equal(state.phase, 'reveal');
  const curtains = reveal.calls.filter(call => call.type === 'image' && call.args[0].id === 'wallpaper');
  assert.equal(curtains.length, 2);
  assert.ok(curtains[0].offsetX < 0 && curtains[1].offsetX > 0, 'wallpaper halves move apart');
  assert.deepEqual(reveal.calls.filter(call => call.type === 'image').slice(0, 2).map(call => call.args[0].id), ['background', 0]);
  reveal.assertBalanced();

  for (let product = 0; product < 5; product++) {
    assert.equal(getCarouselState(3 + product * 10, { hasWallpaper: true, products: input.products }).index, product);
    assert.equal(getCarouselState(3 + product * 10 + 4, { hasWallpaper: true, products: input.products }).index, product);
  }
  const last = mockContext();
  assert.equal(drawIndoorFrame(last, input, 53 - 1 / 30).phase, 'return');
  const closing = last.calls.filter(call => call.type === 'image').at(-1);
  assert.equal(closing.args[0].id, 'wallpaper');
  assert.ok(closing.alpha > 0.99);
  last.assertBalanced();
  const first = mockContext();
  const loop = mockContext();
  drawIndoorFrame(first, input, 0);
  drawIndoorFrame(loop, input, 53);
  assert.deepEqual(loop.calls, first.calls, 'end boundary and opening render exactly the same frame');
});

test('mixed tiers keep scene boundaries and the wallpaper return aligned to the summed duration', () => {
  const input = snapshot({ wallpaper: { width: 1920, height: 1080, id: 'wallpaper' } });
  input.products.forEach((entry, index) => { entry.duration = [20, 10, 15, 10, 20][index]; });
  const starts = [3, 23, 33, 48, 58];
  for (let index = 0; index < 5; index++) {
    const state = getCarouselState(starts[index], { hasWallpaper: true, products: input.products });
    assert.equal(state.index, index);
    assert.equal(state.phase, 'products');
  }
  assert.equal(getIndoorDuration(true, input.products), 78);
  assert.equal(getIndoorDuration(false, input.products), 75);
  assert.equal(drawIndoorFrame(mockContext(), input, 78 - 1 / 30).phase, 'return');
  const first = mockContext();
  const loop = mockContext();
  drawIndoorFrame(first, input, 0);
  drawIndoorFrame(loop, input, 78);
  assert.deepEqual(loop.calls, first.calls, 'the summed boundary loops back to the exact opening frame');
  for (const invalid of [{ duration: 8 }, { duration: 25 }, { duration: null }, { duration: 'dez' }, {}]) {
    assert.equal(getIndoorDuration(false, [invalid]), 10, 'non-tier durations fall back to ten seconds');
  }
});

test('renderer paints every offer in campaign sequences of one and seven products', () => {
  for (const count of [1, 7]) {
    const original = snapshot();
    const products = Array.from({ length: count }, (_, index) => ({ ...original.products[index % 5], product: { nome: 'Oferta ' + (index + 1) } }));
    for (let index = 0; index < count; index += 1) {
      const context = mockContext();
      const frame = drawIndoorFrame(context, snapshot({ products }), index * 10 + 2);
      assert.equal(frame.index, index);
      context.assertBalanced();
    }
  }
});
