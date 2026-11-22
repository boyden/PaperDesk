import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {READER_TAB_IDS,READER_TAB_ORDER_KEY,normalizeReaderTabOrder,readReaderTabOrder,saveReaderTabOrder,moveReaderTab,stepReaderTab,readerTabDropGap,readerTabGapIsNoop,readerTabRevealScroll} from '../../web/src/reader/readerTabOrder.js';

const read=path=>readFileSync(new URL('../../web/src/'+path,import.meta.url),'utf8');
const memory=(initial={})=>{const values=new Map(Object.entries(initial));return {values,getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};};
const D=[...READER_TAB_IDS];

test('normalize keeps known ids once in stored order and appends missing (new) tabs in default order',()=>{
  assert.deepEqual(D,['notes','figures','references','ai','translation','info']);
  assert.deepEqual(normalizeReaderTabOrder(['info','ai']),['info','ai','notes','figures','references','translation']);
  assert.deepEqual(normalizeReaderTabOrder(['ai','old-tab',7,null,'ai','notes']),['ai','notes','figures','references','translation','info'],'unknown, non-string and duplicate ids dropped');
  for(const broken of [null,undefined,'notes',{0:'ai'},42,[]])assert.deepEqual(normalizeReaderTabOrder(broken),D);
});
test('read/save use one browser-wide JSON array and survive broken or refusing storage',()=>{
  const storage=memory();assert.deepEqual(readReaderTabOrder(storage),D,'first use is the default order');
  assert.equal(saveReaderTabOrder(storage,['translation','notes']),true);
  assert.equal(storage.values.get(READER_TAB_ORDER_KEY),JSON.stringify(['translation','notes','figures','references','ai','info']));
  assert.equal(READER_TAB_ORDER_KEY,'paperdesk.reader.tabOrder');assert.deepEqual(readReaderTabOrder(storage),['translation','notes','figures','references','ai','info']);
  assert.deepEqual(readReaderTabOrder(memory({[READER_TAB_ORDER_KEY]:'{not json'})),D);
  assert.deepEqual(readReaderTabOrder(memory({[READER_TAB_ORDER_KEY]:'["figures","gone"]'})),['figures','notes','references','ai','translation','info']);
  const refusing={getItem(){throw new Error('denied');},setItem(){throw new Error('quota');}};
  assert.deepEqual(readReaderTabOrder(refusing),D);assert.equal(saveReaderTabOrder(refusing,D),false,'failure is reported so the page keeps the session order and says so');
});
test('moving to a gap covers first, last, middle and no-op drops',()=>{
  assert.deepEqual(moveReaderTab(D,'info',0),['info','notes','figures','references','ai','translation']);
  assert.deepEqual(moveReaderTab(D,'notes',6),['figures','references','ai','translation','info','notes']);
  assert.deepEqual(moveReaderTab(D,'notes',3),['figures','references','notes','ai','translation','info']);
  assert.deepEqual(moveReaderTab(D,'translation',1),['notes','translation','figures','references','ai','info']);
  for(const gap of [2,3])assert.equal(moveReaderTab(D,'references',gap),D,'its own two edges keep the same array');
  assert.equal(moveReaderTab(D,'missing',0),D);assert.deepEqual(moveReaderTab(D,'ai',99),['notes','figures','references','translation','info','ai'],'clamped');
  assert.equal(readerTabGapIsNoop(D,'references',2),true);assert.equal(readerTabGapIsNoop(D,'references',3),true);assert.equal(readerTabGapIsNoop(D,'references',4),false);
});
test('keyboard steps move one place or to an end and stop at the edges',()=>{
  assert.deepEqual(stepReaderTab(D,'figures',-1),['figures','notes','references','ai','translation','info']);
  assert.deepEqual(stepReaderTab(D,'figures',1),['notes','references','figures','ai','translation','info']);
  assert.equal(stepReaderTab(D,'notes',-1),D);assert.equal(stepReaderTab(D,'info',1),D);
  assert.deepEqual(stepReaderTab(D,'ai','first'),['ai','notes','figures','references','translation','info']);
  assert.deepEqual(stepReaderTab(D,'notes','last'),['figures','references','ai','translation','info','notes']);
  assert.equal(stepReaderTab(D,'notes','first'),D);
});
test('drop gap follows tab midpoints and the reveal scroll keeps the selected tab in view',()=>{
  const rects=[0,50,100].map(left=>({left,width:40}));
  assert.equal(readerTabDropGap(rects,-5),0);assert.equal(readerTabDropGap(rects,19),0);assert.equal(readerTabDropGap(rects,21),1);
  assert.equal(readerTabDropGap(rects,125),3);assert.equal(readerTabDropGap([],10),0);
  assert.equal(readerTabRevealScroll(0,200,250,300),100);assert.equal(readerTabRevealScroll(150,200,40,90),40);assert.equal(readerTabRevealScroll(50,200,60,240),50);
});
test('the strip is wired: drag never selects, Alt+Shift moves, order saved per browser, selected tab still per paper',()=>{
  const strip=read('reader/ReaderTabStrip.jsx'),page=read('reader/ReaderPage.jsx'),css=read('reader/reader-ux.css');
  assert.match(strip,/onClickCapture=\{event=>\{if\(suppressClick\.current\)/,'the click after a drag is swallowed');
  assert.match(strip,/if\(event\.altKey&&event\.shiftKey\)/);assert.match(strip,/aria-keyshortcuts="Alt\+Shift\+ArrowLeft Alt\+Shift\+ArrowRight"/);
  assert.match(strip,/READER_TAB_LONG_PRESS_MS/);assert.match(strip,/addEventListener\('touchmove',hold,\{passive:false\}\)/);
  assert.match(strip,/className="reader-tab-drop" aria-hidden="true"/);
  assert.match(page,/<ReaderTabStrip tabs=\{readerTabs\} order=\{tabOrder\} active=\{tab\}/);
  assert.match(page,/if\(!saveReaderTabOrder\(localStorage,next\)\)notify\(/);
  assert.match(page,/event\.key===READER_TAB_ORDER_KEY\)setTabOrder\(readReaderTabOrder\(localStorage\)\)/,'other windows follow');
  assert.doesNotMatch(read('reader/readerPanelLayout.js'),/tabOrder/,'the per-paper layout keeps only the selected tab');
  assert.match(css,/\.reader-side>\.reader-tabs\{position:relative;gap:1px;padding:0 2px;overflow-x:auto/);assert.match(css,/\.reader-side>\.reader-tabs \.reader-tab-text\{white-space:nowrap\}/);
  assert.doesNotMatch(css,/reader-tab-text\{[^}]*ellipsis/,'names are never cut');
});
test('English tab names are the short PD-RDR-002 set; 图表 alone stays the singular Figure elsewhere',()=>{
  const en=JSON.parse(read('shared/locales/en.json')),page=read('reader/ReaderPage.jsx');
  assert.deepEqual(['笔记','图表{0}','引文','翻译','资料'].map(key=>en[key]),['Notes','Figures{0}','Cites','Translate','Details']);
  assert.equal(en['图表'],'Figure');assert.match(page,/label:tr`图表\$\{''\}`/);
});
