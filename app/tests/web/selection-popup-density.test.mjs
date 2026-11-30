import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeSelectionTranslation} from '../../web/src/translation/selectionTranslation.js';
import {MIN_CARD_HEIGHT,fitSelectionWindow,readSelectionWindowSize} from '../../web/src/translation/selectionWindow.js';

// HOF-20261122-022 (PD-STC-002/004/006): a smaller lookup/translation popup. Geometry is pure; the rest reads source.
const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const wide={left:0,top:0,right:1200,bottom:900},selection={left:220,top:500,right:320,bottom:530};

test('an unresized card is as tall as its content: no 180 px floor in measuring or styling',()=>{
  const source=read('translation/SelectionTranslation.jsx');
  assert.match(source,/const naturalHeight=Math\.min\(480,\(node\.current\.querySelector\('header'\)\?\.offsetHeight\|\|0\)\+\(node\.current\.querySelector\('\.selection-translation-content'\)\?\.scrollHeight\|\|0\)\+2\);/);
  assert.doesNotMatch(source,/Math\.max\(180|minHeight:Math\.min\(180/);
  // A user's size or position still wins over the content height; reset clears both.
  assert.match(source,/size=model\.size\|\|\{width:model\.manual\?\.width\|\|defaultSelectionWidth\(dictionary\),height:naturalHeight\}/,'only a resize fixes the height; a moved card keeps following its content');
  assert.match(source,/function selectDictionary\(value\)\{request\.current\?\.select\(value\);\}/,'switching source does not freeze an unresized card');
  assert.match(source,/function resetWindow\(\)\{gesture\.current=null;writeSelectionWindowSize\(null\);setWindowModel\(\{manual:null,size:null,maximized:false\}\);\}/);
  assert.doesNotMatch(read('translation/selection-translation.css'),/\.selection-translation-(?:card|content)\{[^}]*min-height:1\d\dpx/);
});

test('a short card sits just above the selection at its own height; a long one still shrinks to 180 before going below',()=>{
  const short=placeSelectionTranslation(selection,wide,{width:320,height:112});
  assert.deepEqual(short,{left:332,top:376,width:320,maxHeight:112});assert.equal(short.top+short.maxHeight,selection.top-12);
  const tight=placeSelectionTranslation({left:100,top:150,right:150,bottom:170},wide,{width:320,height:112});
  assert.equal(tight.top+tight.maxHeight,138,'a 112 px card fits a 126 px slot above instead of jumping below');
  const long=placeSelectionTranslation({left:100,top:150,right:150,bottom:170},wide,{width:320,height:480});
  assert.equal(long.top,182,'a long card does not squeeze under 180 above; it goes below');
});

test('manual sizes keep the header and a line reachable without a 180 px minimum',()=>{
  assert.equal(MIN_CARD_HEIGHT,96);
  assert.deepEqual(fitSelectionWindow({left:100,top:100,width:320,height:40},wide),{left:100,top:100,width:320,height:96});
  const storage={getItem:()=>JSON.stringify({width:320,height:120})};
  assert.deepEqual(readSelectionWindowSize(storage),{width:320,height:120},'a saved short manual size is kept');
});

test('the source menu is compact: names, tick and unavailable reasons, 28 px rows, no Remote/联网 per row',()=>{
  const menu=read('translation/DictionaryMenu.jsx'),css=read('translation/dictionary-menu.css');
  assert.doesNotMatch(menu,/remote|联网|本机|dictionary-menu-scope|compact/);
  assert.match(menu,/<span className="dictionary-menu-name">\{tr\(item\.name\)\}<\/span>\{!item\.available&&<small>\{tr\(item\.disabled_reason\)\}<\/small>\}/);
  assert.match(css,/\.dictionary-menu-popup \.dictionary-menu-option\{[^}]*min-height:28px;padding:6px 8px 6px 6px;/);
  assert.match(css,/\.dictionary-menu-popup\{[^}]*width:max-content;min-width:160px;max-width:min\(280px,calc\(100vw - 24px\)\)/);
  assert.doesNotMatch(css,/dictionary-menu-scope/);
  // The dictionary list itself is unchanged: Microsoft Translator stays a choice, defaults are not touched here.
  assert.match(read('../../backend/translation/transports.py'),/DICTIONARY_PROVIDERS = \('microsoft', 'youdao_dict', 'free_dictionary', 'merriam_webster', 'bing_dict'\)/);
});

test('translation prose follows the readable normal UI default while lookup keeps its explicit PD-STC-006 contract',()=>{
  const css=read('translation/selection-translation.css');
  assert.match(css,/\.selection-translation-card:not\(\.dictionary-card\) \.selection-translation-result \.markdown\{font-size:var\(--ui-font-size,14px\);line-height:1\.65\}/);
  assert.match(css,/\.selection-translation-card\{[^}]*font-size:var\(--ui-font-small,12px\)/);
  assert.match(css,/\.selection-translation-content\{padding:10px 12px;/);
  assert.match(css,/\.selection-translation-working\{[^}]*padding:6px 0;/);
});

// HOF-20261122-021: the card anchors to the selection as shown, mapping stored (unrotated) rects through the view turn.
test('the card anchor maps stored selection rects through the current view rotation',async()=>{
  const source=read('translation/SelectionTranslation.jsx');
  assert.match(source,/const rects=\(segment\.rects\|\|\[\]\)\.map\(rect=>storedRectToPageClient\(rect,element\)\)/);
  assert.doesNotMatch(source,/pageContentBounds|page\.left\+x\*page\.width/);
  const {storedRectToPageClient}=await import('../../web/src/viewer/CoordinateAdapter.js');
  const page=rotation=>({querySelector:()=>({getBoundingClientRect:()=>({left:100,top:50,width:400,height:600})}),closest:()=>({dataset:{viewRotation:String(rotation)}})});
  const stored=[0.1,0.2,0.3,0.05];
  assert.deepEqual(storedRectToPageClient(stored,page(0)),{left:140,top:170,right:260,bottom:200});
  const turned=storedRectToPageClient(stored,page(180));
  for(const [key,value] of Object.entries({left:340,top:500,right:460,bottom:530}))assert.ok(Math.abs(turned[key]-value)<1e-9,key);
  const anchored=placeSelectionTranslation(turned,{left:0,top:0,right:1200,bottom:900},{width:320,height:112});
  assert.equal(anchored.top+anchored.maxHeight,turned.top-12,'the card sits just above the rotated selection');
});
