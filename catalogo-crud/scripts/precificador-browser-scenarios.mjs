import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export async function checkPriceTags({ viewport, navigate, waitFor, evaluate, click, fill, screenshot, noOverflow,
  cdp, ready, database, output, faults }) {
  async function savePage(name) {
    const data = await evaluate("document.getElementById('a4-canvas').toDataURL('image/png').split(',')[1]");
    await writeFile(path.join(output, `${name}.png`), Buffer.from(data, 'base64'));
    return data;
  }
  await viewport(1440); await navigate('/artes/precificador');
  await waitFor("document.querySelectorAll('.a4-product').length === 24");
  assert.equal(await evaluate("document.getElementById('a4-orientation').value"), 'landscape');
  assert.equal(await evaluate("document.getElementById('a4-include-images').checked"), false);
  assert.equal(await evaluate("document.getElementById('a4-pdf').disabled"), true);
  await evaluate(`window.productDraws=[];window.priceTagTexts=[];const originalFillText=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.id==='a4-canvas')window.priceTagTexts.push(text);
      return originalFillText.call(this,text,...args);
    };const originalDrawImage=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(this.canvas.id==='a4-canvas'&&image.src?.includes('/assets/imagens/'))window.productDraws.push(image.src);
      return originalDrawImage.call(this,image,...args);
    };`);
  for (let index = 0; index < 6; index++) await click('.a4-product[aria-pressed="false"]:not(:disabled)');
  await waitFor(ready);
  assert.equal(await evaluate("document.getElementById('a4-selection-count').textContent"), '6 / 6');
  assert.equal(await evaluate("document.querySelectorAll('.a4-product:disabled').length"), 18);
  await evaluate("document.querySelectorAll('#a4-selected [data-price-field]').forEach((input,index)=>{input.value=index%2?'1290':'1790';input.dispatchEvent(new Event('input',{bubbles:true}));})");
  const row = index => `#a4-selected > li:nth-child(${index})`;
  async function offerType(index, type) {
    await evaluate(`(()=>{const select=document.querySelector('${row(index)} [data-offer-type]');select.value='${type}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor(ready);
  }
  await fill(`${row(1)} [data-price-field="originalPrice"]`, '4000');
  await fill(`${row(1)} [data-price-field="price"]`, '1000'); await waitFor(ready);
  assert.ok(await evaluate("window.priceTagTexts.includes('75% OFF')"));
  await evaluate('window.priceTagTexts=[]');
  await fill(`${row(1)} [data-price-field="price"]`, '8000'); await waitFor(ready);
  assert.equal(await evaluate("window.priceTagTexts.includes('75% OFF')"), false);
  await fill(`${row(1)} [data-price-field="price"]`, '1000'); await waitFor(ready);
  await offerType(2, 'units');
  await fill(`${row(2)} [data-bundle-price]`, '2990'); await waitFor(ready);
  await fill(`${row(2)} [data-quantity-field="payQuantity"]`, '0');
  await waitFor("document.getElementById('a4-status').textContent.includes('quantidades inteiras')");
  assert.equal(await evaluate("document.getElementById('a4-pdf').disabled"), true);
  assert.equal(await evaluate("document.getElementById('a4-retry-preview').hidden"), true);
  await fill(`${row(2)} [data-quantity-field="payQuantity"]`, '1'); await waitFor(ready);
  await offerType(2, 'price');
  assert.equal(await evaluate(`document.querySelector('${row(2)} [data-price-field="price"]').value`), '12,90');
  await offerType(2, 'units');
  assert.equal(await evaluate(`document.querySelector('${row(2)} [data-bundle-price]').value`), '29,90');
  await offerType(3, 'units');
  await fill(`${row(3)} [data-quantity-field="payQuantity"]`, '2');
  await fill(`${row(3)} [data-quantity-field="takeQuantity"]`, '5'); await waitFor(ready);
  await evaluate('window.priceTagTexts=[]');
  await fill('#a4-footer', 'Ofertas válidas até 30/11. Consulte condições na loja.');
  await waitFor(ready);
  assert.ok(await evaluate("window.priceTagTexts.includes('PAGUE 1 • LEVE 3') && window.priceTagTexts.includes('TOTAL PELAS 3 UNIDADES') && window.priceTagTexts.includes('LEVE 5')"));
  assert.equal(await evaluate("window.priceTagTexts.filter(text=>text.endsWith('% OFF')).length"), 4);
  await savePage('page-economic');
  assert.equal(await evaluate('window.productDraws.length'), 0);
  await waitFor("document.querySelectorAll('.a4-background').length > 0");
  await click('.a4-background'); await waitFor(ready);
  const textPage = await savePage('page-text-feed');
  assert.equal(await evaluate('window.productDraws.length'), 0);
  await noOverflow('desktop'); await screenshot('desktop');
  await click('#a4-include-images'); await waitFor(ready);
  assert.ok(await evaluate('window.productDraws.length > 0'));
  const photoPage = await savePage('page-photos-feed');
  assert.notEqual(photoPage, textPage);
  await navigate('/artes/precificador'); await waitFor(ready);
  assert.equal(await evaluate(`document.querySelector('${row(2)} [data-offer-type]').value`), 'units');
  assert.equal(await evaluate(`document.querySelector('${row(2)} [data-bundle-price]').value`), '29,90');
  assert.equal(await evaluate(`document.querySelector('${row(3)} [data-quantity-field="takeQuantity"]').value`), '5');
  assert.equal(await evaluate("document.getElementById('a4-include-images').checked"), true);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]').length"), 6);
  const firstId = await evaluate("document.querySelector('#a4-selected > [data-product-id]').dataset.productId");
  await click('#a4-selected [data-move="1"]'); await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]')[1].dataset.productId"), firstId);
  await click('#a4-source-stories'); await waitFor("document.querySelectorAll('.a4-background').length > 0");
  await click('.a4-background'); await waitFor(ready);
  await fill('#a4-background-mode', 'soft'); await waitFor(ready);
  await savePage('page-photos-stories');
  await click('#a4-include-images'); await waitFor(ready);
  await savePage('page-text-stories');

  for (const orientation of ['landscape', 'portrait']) {
  await evaluate(`(()=>{const select=document.getElementById('a4-orientation');select.value='${orientation}';select.dispatchEvent(new Event('change',{bubbles:true}));window.printCalled=false;})()`);
  await waitFor(ready);
  await savePage(`page-${orientation}`);
  await click('#a4-pdf'); await waitFor("document.getElementById('a4-status').textContent.includes('Salva em Artes criadas')");
  const pdf = database.prepare("SELECT content,format FROM created_artworks WHERE content_type='application/pdf' ORDER BY id DESC LIMIT 1").get();
  assert.equal(pdf.format, 'precificador');
  assert.ok(Buffer.from(pdf.content).toString('latin1').includes(orientation === 'landscape'
    ? '/MediaBox [0 0 841.88976 595.27559]' : '/MediaBox [0 0 595.27559 841.88976]'));
  await writeFile(path.join(output, `export-${orientation}.pdf`), pdf.content);
  await click('#a4-png'); await waitFor("document.getElementById('a4-status').textContent.includes('Arquivo PNG pronto. Salva')");
  const png = database.prepare("SELECT content,format FROM created_artworks WHERE content_type='image/png' ORDER BY id DESC LIMIT 1").get();
  assert.equal(png.format, 'precificador');
  const meta = await sharp(png.content).metadata();
  assert.equal(meta.width, orientation === 'landscape' ? 3508 : 2480);
  assert.equal(meta.height, orientation === 'landscape' ? 2480 : 3508); assert.equal(meta.density, 300);
  await click('#a4-print'); await waitFor('window.printCalled === true'); await waitFor(ready);
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  const printPdf = await cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  const printBytes = Buffer.from(printPdf.data, 'base64');
  assert.equal((printBytes.toString('latin1').match(/\/Type \/Page\b/g) || []).length, 1);
  const box = printBytes.toString('latin1').match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(box); assert.equal(Number(box[1]) > Number(box[2]), orientation === 'landscape');
  await writeFile(path.join(output, `browser-print-${orientation}.pdf`), printBytes);
  await cdp('Emulation.setEmulatedMedia', { media: '' });
  }
  await navigate('/artes/precificador'); await waitFor(ready);
  assert.equal(await evaluate("document.getElementById('a4-orientation').value"), 'portrait');
  await evaluate("(()=>{const select=document.getElementById('a4-orientation');select.value='landscape';select.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor(ready);
  for (const width of [1024, 768, 390, 320]) { await viewport(width); await noOverflow(`${width}px`); }
  await viewport(390, 844); await screenshot('mobile');
  await evaluate("document.documentElement.dataset.theme='dark'"); await screenshot('mobile-dark');

  await click('#a4-selected .a4-item-actions button:last-child'); await waitFor(ready);
  assert.equal(await evaluate("document.getElementById('a4-selection-count').textContent"), '5 / 6');
  await savePage('page-five-labels');
  await navigate('/artes/precificador?productId=25'); await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]').length"), 1);
  assert.equal(await evaluate("document.getElementById('a4-include-images').checked"), false);
  await click('#a4-include-images'); await waitFor(ready);
  assert.equal(await evaluate("document.getElementById('a4-image-warning').hidden"), false);
  await savePage('page-product-without-image');
  await fill('#a4-search', 'Produto sem foto');
  await waitFor("document.querySelectorAll('.a4-product').length === 1");
  assert.equal(await evaluate("document.querySelector('.a4-product').disabled"), false);

  faults.images = true;
  await navigate('/artes/precificador?productId=1'); await waitFor(ready);
  await click('#a4-include-images'); await waitFor("!document.getElementById('a4-retry-preview').hidden");
  assert.equal(await evaluate("document.getElementById('a4-pdf').disabled"), true);
  await click('#a4-include-images'); await waitFor(ready);
  faults.images = false;
  await fill('#a4-selected [data-price-field="price"]', '9999999999'); await waitFor(ready);
  await fill('#a4-selected .a4-field input', 'Nome de produto muito longo para verificar o ajuste da descrição e evitar sobreposição com o preço e rodapé da etiqueta');
  await waitFor(ready); await savePage('page-long-text-price');
  await navigate('/artes-criadas'); await waitFor("document.querySelectorAll('.artwork-card').length === 4");
  assert.equal(await evaluate("document.querySelectorAll('.artwork-preview-pdf').length"), 2);
  assert.ok(await evaluate("document.body.innerText.includes('Precificador')"));
  await navigate('/');
  assert.ok(await evaluate("document.querySelector('.format-card-precificador a').getAttribute('href') === '/artes/precificador'"));
  await noOverflow('home mobile');
  await navigate('/catalogo'); await waitFor("document.querySelectorAll('.product-card').length > 0");
  await noOverflow('catalogue mobile');
  assert.ok(await evaluate("Boolean(document.querySelector('.product-card a[href^=\"/artes/precificador?\"]'))"));
  assert.ok(await evaluate("(()=>{const link=document.querySelector('.product-price-tag-action');return link.scrollWidth<=link.clientWidth+1;})()"));
  await screenshot('catalogue-mobile');
}
