import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptDocumentTextLayers, textLayerFontFamily} from '../../web/src/viewer/TextLayerAdapter.js';

test('mislabelled embedded Roman fonts select metric-compatible faces; unknown/CJK fonts retain PDF.js fallback', () => {
  assert.match(textLayerFontFamily({name:'RKQKNE+NimbusRomNo9L-Regu'}, 'sans-serif'), /RomanRegular/);
  assert.match(textLayerFontFamily({name:'NimbusRoman-BoldItalic'}, 'sans-serif'), /RomanBoldItalic/);
  assert.match(textLayerFontFamily({name:'TimesNewRomanPS-ItalicMT'}, 'sans-serif'), /RomanItalic/);
  assert.match(textLayerFontFamily({name:'Times-Bold'}, 'sans-serif'), /RomanBold/);
  for (const name of ['ArialMT', 'NotoSansCJK', 'UnknownFont', 'TimesSomethingUnrelated']) {
    assert.equal(textLayerFontFamily({name}, 'original'), 'original');
  }
  assert.equal(textLayerFontFamily(null, 'serif'), 'serif');
});

test('stream adapter preserves text, transforms, flags and shared styles through repeated page retrieval', async () => {
  const chunk = {items:[{str:'classification', transform:[1,0,0,1,10,20]}], styles:{f:{fontFamily:'sans-serif', ascent:.678, descent:-.216}}, lang:'en'};
  const page = {commonObjs:{has:id=>id==='f',get:()=>({name:'NimbusRomNo9L-Regu'})}, streamTextContent:()=>new ReadableStream({start(c){c.enqueue(chunk);c.close();}})};
  const doc=adaptDocumentTextLayers({getPage:async()=>page});
  await doc.getPage(1); const stream=page.streamTextContent;
  await doc.getPage(1); assert.equal(page.streamTextContent,stream);
  const reader=page.streamTextContent().getReader(), {value}=await reader.read();
  assert.strictEqual(value.items,chunk.items);assert.equal(value.lang,'en');
  assert.match(value.styles.f.fontFamily,/RomanRegular/);
  assert.equal(value.styles.f.ascent,.678);assert.equal(chunk.styles.f.fontFamily,'sans-serif');
  assert.equal((await reader.read()).done,true);
});

test('text stream cancellation reaches the source, missing font metadata remains usable', {timeout:1000}, async () => {
  let cancelled=false;
  let resolveCancel;
  const sourceCancelled=new Promise(resolve=>{resolveCancel=resolve;});
  const page={streamTextContent:()=>new ReadableStream({cancel(){cancelled=true;resolveCancel();}})};
  await adaptDocumentTextLayers({getPage:async()=>page}).getPage(1);
  await page.streamTextContent().cancel();
  await sourceCancelled;
  assert.equal(cancelled,true);
  page.commonObjs={has:()=>false};
  assert.equal(textLayerFontFamily(undefined,'sans-serif'),'sans-serif');
});
