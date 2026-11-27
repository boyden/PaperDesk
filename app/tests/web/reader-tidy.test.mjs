// HOF-20261121-001 batch 3 (reader tidy): QA A12, A13, A15, A18, A19, A30 and PD-RDR-009 pan step.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {panStep,validateZoomInput} from '../../web/src/reader/readingControlModel.js';
import {readReaderAppearance,saveReaderAppearance,readerAppearanceClasses,READER_APPEARANCE_KEY} from '../../web/src/reader/readerAppearance.js';
import {readerOpeningCollapse,readerPanelLayout} from '../../web/src/reader/readerPanelLayout.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const src=new URL('../../web/src/',import.meta.url);
const read=path=>readFileSync(new URL(path,src),'utf8');
async function component(path){
  const output=await build({entryPoints:[fileURLToPath(new URL(path,src))],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent'});
  const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);return module.exports;
}
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props));
function memoryStorage(initial={}){const data={...initial};return {data,getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v);},removeItem:k=>{delete data[k];}};}

test('PD-RDR-005/008: the default zoom toolbar reaches 25%, disables only the lower edge and retains the 400% upper edge',async()=>{
  const {ReadingControls}=await component('reader/ReadingControls.jsx');
  const props={page:45,pages:45,onPage(){},onZoom(){},onPan(){},onFit(){},onPanMode(){}};
  const button=(html,label)=>html.match(new RegExp('<button[^>]*aria-label="'+label+'"[^>]*>'))?.[0];
  const atMin=render(ReadingControls,{...props,zoom:25}),aboveMin=render(ReadingControls,{...props,zoom:35}),atMax=render(ReadingControls,{...props,zoom:400});
  assert.match(button(atMin,'缩小 PDF 页面'),/disabled=""/);
  assert.doesNotMatch(button(aboveMin,'缩小 PDF 页面'),/disabled=/);
  assert.doesNotMatch(button(atMin,'放大 PDF 页面'),/disabled=/);
  assert.match(button(atMax,'放大 PDF 页面'),/disabled=""/);
  assert.match(button(atMin,'下一页'),/disabled=""/,'the largest-visible final page disables Next independently of zoom');
});

test('PD-RDR-009: a pan click moves a quarter of the visible width, in the asked direction',async()=>{
  assert.equal(panStep(1,800),200);assert.equal(panStep(-1,800),-200);assert.equal(panStep(1,1001),250);
  assert.equal(panStep(1,2),1,'at least one pixel');assert.equal(panStep(0,800),0);assert.equal(panStep(1,0),1);assert.equal(panStep(1,NaN),1);
  const {ReadingControls}=await component('reader/ReadingControls.jsx');
  const calls=[],html=render(ReadingControls,{page:1,pages:2,zoom:100,onPage(){},onZoom(){},onPan:d=>calls.push(d),onFit(){},onPanMode(){},panRange:{left:true,right:true}});
  assert.match(html,/向左平移/);assert.deepEqual(calls,[]);
  const controls=read('reader/ReadingControls.jsx');
  assert.match(controls,/onClick=\{\(\)=>onPan\(-1\)\}/);assert.match(controls,/onClick=\{\(\)=>onPan\(1\)\}/);assert.doesNotMatch(controls,/onPan\(-?240\)/);
  assert.match(read('reader/PdfDocument.jsx'),/panStep:direction=>controller\?\.panBy\(panStep\(direction,controller\.container\.clientWidth\)\)/);
  assert.match(read('reader/ReaderPage.jsx'),/onPan=\{direction=>\{markReading\('scroll'\);documentRef\.current\?\.panStep\(direction\);\}\}/);
});

test('A13/A19: one appearance choice; old dark/tone keys convert once and are removed',()=>{
  for(const [old,expected] of [[{'paperdesk-dark':'true','paperdesk-tone':'sepia'},'dark'],[{'paperdesk-dark':'false','paperdesk-tone':'sepia'},'sepia'],[{'paperdesk-dark':'false'},'gray']]){
    const storage=memoryStorage(old);
    assert.equal(readReaderAppearance(storage),expected);
    assert.deepEqual(storage.data,{[READER_APPEARANCE_KEY]:expected},'converted once, old keys gone');
  }
  const empty=memoryStorage();assert.equal(readReaderAppearance(empty),'gray');assert.deepEqual(empty.data,{},'nothing written without old data');
  const stored=memoryStorage({[READER_APPEARANCE_KEY]:'sepia','paperdesk-dark':'true'});assert.equal(readReaderAppearance(stored),'sepia','the current key wins');
  saveReaderAppearance(stored,'dark');assert.equal(stored.data[READER_APPEARANCE_KEY],'dark');saveReaderAppearance(stored,'neon');assert.equal(stored.data[READER_APPEARANCE_KEY],'dark');
  assert.equal(readReaderAppearance({getItem(){throw new Error('blocked');}}),'gray');
  assert.equal(readerAppearanceClasses('dark'),'reader-tone-gray reader-dark');assert.equal(readerAppearanceClasses('sepia'),'reader-tone-sepia');assert.equal(readerAppearanceClasses('x'),'reader-tone-gray');
});

test('A13: the annotation strip holds only tool icons, colours and undo/redo',async()=>{
  const {AnnotationToolbar,ANNOTATION_TOOLS}=await component('reader/AnnotationToolbar.jsx');
  const picked=[],html=render(AnnotationToolbar,{tool:'rect',onTool:v=>picked.push(v),color:'yellow',onColor(){},history:{undo:1,redo:0},onReplay(){}});
  assert.doesNotMatch(html,/<select|全屏|快捷键|背景|>\?</);
  const group=html.match(/<div class="annotation-tool-group" role="group" aria-label="PDF 标注工具">([\s\S]*?)<\/div>/)?.[1];
  assert.deepEqual([...group.matchAll(/aria-label="([^"]+)"/g)].map(m=>m[1]),['选择文字','文字标注','矩形','椭圆','直线','箭头','自由笔迹']);
  assert.equal((group.match(/<svg /g)||[]).length,7,'icons, no text labels');
  assert.equal((group.match(/aria-pressed="true"/g)||[]).length,1);assert.match(group,/class="tool-btn pressed" aria-label="矩形" aria-pressed="true"/);
  assert.deepEqual(ANNOTATION_TOOLS.map(t=>t[0]),['','text','rect','ellipse','line','arrow','pen']);
  assert.match(html,/class="mark-colors" role="group"/);
  assert.match(html,/aria-label="撤销"><svg/);assert.match(html,/aria-label="重做" disabled=""><svg/);
  assert.deepEqual(picked,[]);
});

test('A13/A19: the top bar has one View menu with appearance, full screen and shortcut help; the strip and moon are gone',async()=>{
  const {ReaderViewMenu,APPEARANCE_LABELS}=await component('reader/ReaderViewMenu.jsx');
  const closed=render(ReaderViewMenu,{appearance:'gray',onAppearance(){},onFullscreen(){},onShortcuts(){}});
  assert.equal((closed.match(/<button /g)||[]).length,1);assert.match(closed,/aria-label="视图" aria-haspopup="menu" aria-expanded="false"/);assert.doesNotMatch(closed,/role="menu"/);
  assert.deepEqual(APPEARANCE_LABELS.map(a=>a[0]),['gray','sepia','dark']);
  const menu=read('reader/ReaderViewMenu.jsx');
  assert.match(menu,/role="menuitemradio" tabIndex=\{-1\} aria-checked=\{appearance===key\}/);
  assert.match(menu,/onClick=\{\(\)=>run\(onFullscreen\)\}>[^\n]*\{fullscreen\?tr\('退出全屏'\):tr\('全屏'\)\}/);assert.match(menu,/run\(onShortcuts\)[^\n]*tr\('快捷键帮助'\)/);
  assert.match(menu,/event\.key==='Escape'\|\|event\.key==='Tab'/);
  const page=read('reader/ReaderPage.jsx'),header=page.slice(page.indexOf('<header className="reader-header">'),page.indexOf('</header>'));
  assert.match(header,/<ReaderViewMenu appearance=\{appearance\} onAppearance=\{setAppearance\} fullscreen=\{fullscreen\} onFullscreen=\{toggleFullscreen\} onShortcuts=\{\(\)=>setHelp\(true\)\}\/>/);
  assert.doesNotMatch(page,/切换背景|阅读背景|setDark|setTone|<Moon|<Sun|paperdesk-dark|paperdesk-tone/);
  assert.match(page,/\{!folded&&<AnnotationToolbar tool=\{drawTool\} onTool=\{chooseTool\}/);
  assert.doesNotMatch(page,/reader-detail-tools/,'the strip markup lives only in AnnotationToolbar');
  assert.match(page,/\[data-reader-view-menu-open="true"\]/,'reader shortcuts pause while the menu is open');
  assert.match(page,/\{help&&<Modal title=\{tr\("阅读快捷键"\)\}/);
  const en=JSON.parse(read('shared/locales/en.json'));
  for(const key of ['视图','外观','深色','退出全屏','撤销','重做','标注工具','建议问题','展开图注','就全文提问；Enter 发送，Shift+Enter 换行','就所选内容提问；Enter 发送，Shift+Enter 换行'])assert.ok(en[key],key);
  for(const gone of ['切换背景','阅读背景','↶ 撤销','↷ 重做','一起读懂这篇论文','模型服务可在设置中更换。','识别详情','展开图注与详情'])assert.equal(en[gone],undefined,gone);
});

test('A19: the left panel has no duplicate page footer; the bottom page input stays',()=>{
  assert.doesNotMatch(read('reader/ReaderNavigation.jsx'),/<footer>/);
  assert.doesNotMatch(read('reader/reader.css'),/\.reader-navigation>footer/);
  assert.match(read('reader/ReadingControls.jsx'),/aria-label=\{tr\("跳转 PDF 页码"\)\}/);
});

test('A12: the AI tab has no intro block; the hint is the placeholder and suggestions hide while chatting',()=>{
  const page=read('reader/ReaderPage.jsx'),ai=page.slice(page.indexOf("<div hidden={tab!=='ai'}"),page.indexOf('</aside>'));
  assert.doesNotMatch(page+read('app/style.css')+read('reader/reader.css'),/ai-intro|ai-orb|prompt-grid/);
  assert.match(ai,/^<div hidden=\{tab!=='ai'\} inert=\{tab!=='ai'\}><AiSuggestions chatting=\{messages\.length>0\}/);
  // HOF-20261121-013: the placeholder names the scope and the shortcut (Enter sends, Shift+Enter breaks the line).
  assert.match(ai,/placeholder=\{aiSelection\?tr\("就所选内容提问；Enter 发送，Shift\+Enter 换行"\):tr\("就全文提问；Enter 发送，Shift\+Enter 换行"\)\}/);
});

test('A15: the selection toolbar keeps the seven PD-SEL-006 icons in order, gear included',()=>{
  const page=read('reader/ReaderPage.jsx'),bar=page.slice(page.indexOf('<SelectionToolbar '),page.indexOf('</SelectionToolbar>'));
  const labels=[...bar.matchAll(/aria-label=\{tr\('([^']+)'\)\}/g)].map(m=>m[1]);
  assert.deepEqual(labels,['复制','高亮','摘录','提问','翻译设置','取消文字选区']);
  assert.ok(bar.indexOf("'摘录'")<bar.indexOf('<SelectionLookupButton ')&&bar.indexOf('<SelectionLookupButton ')<bar.indexOf("'提问'"),'查词与翻译 sits between 摘录 and 提问');
});

test('A30: a narrow window opens with drawer panels collapsed, session-only, ended per side by a toggle',()=>{
  const preference={leftOpen:true,rightOpen:true,leftWidth:null,rightWidth:360,lastOpened:'right'};
  assert.deepEqual(readerOpeningCollapse(preference,375),{left:true,right:true});
  assert.deepEqual(readerOpeningCollapse(preference,1440),{left:false,right:false});
  assert.equal(readerPanelLayout({...preference,width:1100}).right,'docked');
  assert.deepEqual(readerOpeningCollapse(preference,1100),{left:false,right:false},'no fixed PDF reserve forces an otherwise fitting side into a drawer');
  assert.deepEqual(readerOpeningCollapse(preference,1023),{left:true,right:true},'the existing narrow-window drawer rule remains');
  assert.deepEqual(readerOpeningCollapse({...preference,leftOpen:false,rightOpen:false},375),{left:false,right:false});
  const page=read('reader/ReaderPage.jsx');
  assert.match(page,/useState\(\(\)=>readerOpeningCollapse\(layoutPreference,window\.innerWidth\)\)/);
  assert.match(page,/const navigationOpen=layoutPreference\.leftOpen&&!openingCollapse\.left,side=layoutPreference\.rightOpen&&!openingCollapse\.right/);
  assert.match(page,/const setNavigationOpen=value=>\{endOpeningCollapse\('left'\);/);assert.match(page,/const setSide=value=>\{endOpeningCollapse\('right'\);/);
  assert.match(page,/useEffect\(\(\)=>saveReaderLayout\(localStorage,initial\.id,layoutPreference\),\[layoutPreference\]\)/,'the saved preference never contains the collapse');
});

test('A18: figure cards use a 140 px thumbnail and an 8 px gap',()=>{
  const css=read('reader/figure-catalog.css');
  assert.match(css,/\.figure-catalog \.catalog-card\{margin-bottom:8px;/);assert.match(css,/\.catalog-card \.figure-preview-button img\{max-height:140px\}/);
});


test('zoom input rejects invalid and out-of-range values instead of silently clamping or rounding them',()=>{
  for(const value of ['', ' ', 'abc', 'NaN', '24', '401', '144.5', '25%junk']){
    const result=validateZoomInput(value);assert.equal(result.zoom,null);assert.ok(result.error);
  }
  for(const [value,zoom] of [['25',25],['144',144],['400%',400],[' 100% ',100]])assert.deepEqual(validateZoomInput(value),{zoom,error:''});
});
