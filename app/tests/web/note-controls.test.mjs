import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NOTE_CATEGORIES,noteCategory,noteCategoryValue,filterReviewNotes} from '../../web/src/notes/noteReviewModel.js';
import {noteMenuIndex,notePopoverBounds,watchNotePopover,focusNotePopoverItem,watchNotePopoverViewport} from '../../web/src/notes/noteControlsModel.js';

const require=createRequire(new URL('../../package.json',import.meta.url));
const storageDescriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){}}});
test.after(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else delete globalThis.localStorage;});
// DOMPurify requires a browser. These controlled synthetic note strings need
// only the Markdown component boundary; sanitization is not under this test.
const output=await build({stdin:{contents:"export {NoteControls,NoteCategoryMenu} from './notes/NoteControls';export {NotesPanel} from './notes/NotesPanel';export {NoteQuotes,quoteNeedsToggle} from './notes/NoteQuotes';export {NoteColorPicker} from './notes/NoteColorPicker';export {setLanguage} from './shared/i18n';",resolveDir:fileURLToPath(new URL('../../web/src',import.meta.url)),loader:'jsx'},bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'},logLevel:'silent',plugins:[{name:'dompurify-browser-boundary',setup(builder){builder.onResolve({filter:/^dompurify$/},()=>({path:'dompurify',namespace:'test-boundary'}));builder.onLoad({filter:/.*/,namespace:'test-boundary'},()=>({contents:'export default {sanitize: value=>value};',loader:'js'}));}}]});
const module={exports:{}};Function('require','module','exports',output.outputFiles[0].text)(require,module,module.exports);
const {NoteControls,NoteCategoryMenu,NotesPanel,NoteQuotes,quoteNeedsToggle,NoteColorPicker,setLanguage}=module.exports;
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
const note=(id,kind,values={})=>({id,kind,paper_id:'paper',page:2,content:'Personal thought',quote:'Original',tags:[],rects:[],created:1,sort_order:0,...values});
const records=[note('summary','summary'),note('excerpt','excerpt'),note('screenshot','screenshot'),note('vocabulary','vocabulary'),note('highlight','highlight',{content:''}),note('thought','highlight'),note('drawing','drawing'),note('text','text')];

test('one flat grouped menu exposes all eight categories and each selection directly returns its native value',()=>{
  assert.deepEqual(NOTE_CATEGORIES.map(item=>item.value),['all','summary','excerpt','vocabulary','marks','highlight','drawing','text']);
  for(const category of NOTE_CATEGORIES){assert.equal(noteCategoryValue(category.section,category.kind),category.value);assert.equal(noteCategory(category.value),category);}
  const selected=[],tree=NoteCategoryMenu({category:'drawing',onSelect:value=>selected.push(value)});
  const visit=node=>{if(!node||typeof node!=='object')return;if(node.props?.role==='menuitemradio')node.props.onClick();for(const child of React.Children.toArray(node.props?.children))visit(child);};
  visit(tree);assert.deepEqual(selected,NOTE_CATEGORIES.map(item=>item.value));
  const html=render(NoteCategoryMenu,{category:'drawing',onSelect(){}});
  assert.equal((html.match(/role="group"/g)||[]).length,2);
  assert.equal((html.match(/role="menuitemradio"/g)||[]).length,8);
  assert.equal((html.match(/aria-checked="true"/g)||[]).length,1);
  assert.match(html,/aria-checked="true" data-category="drawing"/);
});

test('compact closed header has category count and two icon actions, no standing filters or duplicated headings in either language',()=>{
  for(const language of ['zh','en']){
    setLanguage(language);
    const html=render(NoteControls,{category:'all',count:1,onCategory(){},onCreate(){},conditions:[]});
    assert.equal((html.match(/<button /g)||[]).length,3);
    assert.match(html,/<small aria-live="polite">1<\/small>/);
    assert.doesNotMatch(html,/note-filter-badge|note-active-conditions|note-controls-popover|<h3|<summary|note-filters/);
    assert.equal((html.match(/width="16" height="16"/g)||[]).length,3);
  }
  setLanguage('zh');
});

test('only active conditions produce a badge and readable hover summary and accessible description; category is excluded',()=>{
  const html=render(NoteControls,{category:'excerpt',count:0,onCategory(){},conditions:[{key:'tag',label:'#method'},{key:'color',label:'蓝色'}]});
  assert.match(html,/note-filter-badge">2<\/small>/);
  assert.match(html,/aria-label="筛选 · #method · 蓝色"/);
  assert.match(html,/role="tooltip"[^>]*>#method · 蓝色<\/span>/);
  assert.doesNotMatch(html,/note-controls-popover|note-active-conditions/);
});

test('reader matches unique objects for every menu category and preserves original edit, source and reorder controls',()=>{
  const expected={all:['summary','excerpt','screenshot','vocabulary','thought'],summary:['summary'],excerpt:['excerpt','screenshot','thought'],vocabulary:['vocabulary'],marks:['highlight','thought','drawing','text'],highlight:['highlight','thought'],drawing:['drawing'],text:['text']};
  let actions=0;
  for(const category of NOTE_CATEGORIES){
    const html=render(NotesPanel,{pid:'paper',notes:[...records,records[0]],page:2,filter:category.value,setFilter(){actions++;},compose(){actions++;},onLocate(){actions++;},onFigure(){actions++;},notify(){},reload(){}});
    const ids=[...html.matchAll(/data-note-id="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(ids,expected[category.value]);
    assert.match(html,new RegExp(`<small aria-live="polite">${ids.length}</small>`));
    assert.doesNotMatch(html,/class="side-heading"|class="note-filters"|<details|side-description|显示 \d+ 条/);
    assert.equal((html.match(/class="note-drag-handle"/g)||[]).length,ids.length);
    // Every note keeps one labelled 14 px edit icon in its heading row, cards and vocabulary entries alike (PD-NTE-004/012).
    assert.equal((html.match(/class="(note-edit|vocab-icon)" aria-label="编辑笔记 /g)||[]).length,ids.length);
    assert.equal((html.match(/aria-label="笔记操作"/g)||[]).length,ids.length);
    const shared=filterReviewNotes(records,{section:category.section,kind:category.kind}).map(n=>n.id).sort();
    assert.deepEqual([...ids].sort(),shared);
  }
  assert.equal(actions,0);
});

test('Esc and outside click dismiss only presentation; inside controls and composition are untouched and cleanup removes listeners',()=>{
  const listeners=new Map(),closed=[];
  const document={addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name);}};
  const stop=watchNotePopover(document,target=>target==='inside',restore=>closed.push(restore));
  listeners.get('pointerdown')({target:'inside'});assert.deepEqual(closed,[]);
  listeners.get('pointerdown')({target:'outside'});assert.deepEqual(closed,[false]);
  let prevented=0,stopped=0;
  const key={key:'Escape',preventDefault(){prevented++;},stopPropagation(){stopped++;}};
  listeners.get('keydown')({...key,isComposing:true});assert.deepEqual(closed,[false]);
  listeners.get('keydown')(key);assert.deepEqual(closed,[false,true]);assert.equal(prevented,1);assert.equal(stopped,1);
  stop();assert.equal(listeners.size,0);
});

test('keyboard menu navigation and fixed overlay bounds remain reachable at narrow and zoomed viewport sizes',()=>{
  assert.equal(noteMenuIndex('ArrowDown',7,8),0);assert.equal(noteMenuIndex('ArrowUp',0,8),7);
  assert.equal(noteMenuIndex('ArrowDown',-1,8),0);assert.equal(noteMenuIndex('ArrowUp',-1,8),7);
  assert.equal(noteMenuIndex('Home',4,8),0);assert.equal(noteMenuIndex('End',4,8),7);assert.equal(noteMenuIndex('Escape',4,8),null);
  for(const viewport of [{width:280,height:420},{width:360,height:280},{width:180,height:220}]){
    const anchor={left:viewport.width-260,bottom:80,width:260},box=notePopoverBounds(anchor,viewport,{width:320});
    assert.ok(box.left>=8);assert.ok(box.left+box.width<=viewport.width-8);
    assert.ok(box.top>=8);assert.ok(box.top+box.maxHeight<=viewport.height-8);
  }
});

test('opening an offscreen current category and arrow navigation reveal items by scrolling only the popover',()=>{
  const focusCalls=[],outer={scrollTop:380},pdf={scrollTop:820};
  const popover={scrollTop:0,scrollHeight:356,clientHeight:100,clientTop:1,
    contains:node=>items.includes(node),getBoundingClientRect:()=>({top:120,bottom:222}),
    scrollIntoView(){assert.fail('outer scrolling must never be requested');}};
  const items=Array.from({length:8},(_,index)=>({
    focus(options){focusCalls.push({index,options});},
    getBoundingClientRect(){const top=121+20+index*40-popover.scrollTop;return {top,bottom:top+28,height:28};},
    scrollIntoView(){assert.fail('scrollIntoView may move PDF or outer containers');},
  }));
  const visible=index=>{const rect=items[index].getBoundingClientRect();assert.ok(rect.top>=121);assert.ok(rect.bottom<=221);};
  // Same helper is called after initial positioning, so a current last category
  // is revealed before its first key press even in a 100px-tall menu.
  focusNotePopoverItem(popover,items[7]);visible(7);
  assert.equal(popover.scrollTop,228);
  focusNotePopoverItem(popover,items[noteMenuIndex('ArrowDown',7,8)]);visible(0);
  for(let index=1;index<8;index++){focusNotePopoverItem(popover,items[index]);visible(index);}
  assert.deepEqual(focusCalls.map(call=>call.index),[7,0,1,2,3,4,5,6,7]);
  assert.ok(focusCalls.every(call=>call.options.preventScroll===true));
  assert.deepEqual([outer.scrollTop,pdf.scrollTop],[380,820]);
  const before=focusCalls.length;
  popover.clientHeight=60;focusNotePopoverItem(popover,items[7],{focus:false});visible(7);
  assert.equal(focusCalls.length,before);
  focusNotePopoverItem(popover,{focus(){assert.fail('outside item must not receive focus');}});
});

test('visual viewport offsets and a shorter keyboard viewport constrain the popup and prefer available space above',()=>{
  const viewport={offsetLeft:90,offsetTop:140,width:240,height:260};
  const nearBottom={left:280,top:338,bottom:374,width:220};
  const above=notePopoverBounds(nearBottom,viewport,{width:320,height:300});
  assert.deepEqual(above,{left:98,top:148,width:224,maxHeight:190});
  assert.ok(above.top+above.maxHeight<=nearBottom.top);
  const nearTop={left:92,top:150,bottom:186,width:160};
  const below=notePopoverBounds(nearTop,viewport,{width:160,height:120});
  assert.deepEqual(below,{left:98,top:186,width:160,maxHeight:120});
  const limited=notePopoverBounds(nearTop,viewport,{width:160,height:360,bottom:280});
  assert.deepEqual(limited,{left:98,top:186,width:160,maxHeight:86});
  // A shifted/zoomed viewport need not have its origin at layout (0,0).
  for(const anchor of [nearTop,nearBottom,{left:-50,top:50,bottom:86,width:260}]){
    const bounds=notePopoverBounds(anchor,viewport,{width:320,height:360});
    assert.ok(bounds.left>=98);assert.ok(bounds.left+bounds.width<=322);
    assert.ok(bounds.top>=148);assert.ok(bounds.top+bounds.maxHeight<=392);
  }
});

test('viewport watchers react to visual pan/resize and release every installed listener',()=>{
  const surface=()=>{const listeners=new Map();return {listeners,
    addEventListener(name,callback,capture){listeners.set(name,{callback,capture});},
    removeEventListener(name,callback,capture){const old=listeners.get(name);assert.equal(old.callback,callback);assert.equal(old.capture,capture);listeners.delete(name);}};};
  const view=surface(),document=surface();view.visualViewport=surface();let changes=0;
  const stop=watchNotePopoverViewport(view,document,()=>changes++);
  view.listeners.get('resize').callback();document.listeners.get('scroll').callback();
  view.visualViewport.listeners.get('resize').callback();view.visualViewport.listeners.get('scroll').callback();
  assert.equal(changes,4);assert.equal(document.listeners.get('scroll').capture,true);
  stop();assert.deepEqual([view.listeners.size,document.listeners.size,view.visualViewport.listeners.size],[0,0,0]);
  const withoutVisual=surface(),otherDocument=surface();
  watchNotePopoverViewport(withoutVisual,otherDocument,()=>{})();
  assert.equal(withoutVisual.listeners.size,0);assert.equal(otherDocument.listeners.size,0);
});

test('notes panel empty state: clear only for extra filters, switch category when others have notes, create when none (PD-NTE-004)',async()=>{
  const {notesPanelEmptyState}=await import('../../web/src/notes/savedNoteReveal.js');
  const summary={id:'s',kind:'summary',content:'idea',tags:'',color:'yellow',page:1,quote:'',rects:[]};
  const highlight={id:'h',kind:'highlight',content:'',tags:'',color:'blue',page:2,quote:'text',rects:[[0,0,1,1]]};
  assert.deepEqual(notesPanelEmptyState([],{category:'all'}),{kind:'none'});
  assert.deepEqual(notesPanelEmptyState([],{category:'all',tag:'x'}),{kind:'none'});
  assert.deepEqual(notesPanelEmptyState([summary],{category:'all',tag:'missing'}),{kind:'filtered'});
  assert.deepEqual(notesPanelEmptyState([summary],{category:'excerpt'}),{kind:'category',target:'all'});
  assert.deepEqual(notesPanelEmptyState([summary],{category:'excerpt',tag:'missing'}),{kind:'category',target:'all'});
  assert.deepEqual(notesPanelEmptyState([highlight],{category:'all'}),{kind:'category',target:'marks'});
  assert.deepEqual(notesPanelEmptyState([summary],{category:'drawing'}),{kind:'category',target:'all'});
  const empty=render(NotesPanel,{pid:'paper',notes:[],page:1,filter:'all',setFilter(){},compose(){},onLocate(){},onFigure(){},notify(){},reload(){}});
  assert.doesNotMatch(empty,/清除筛选/);assert.match(empty,/新建笔记/);assert.doesNotMatch(empty,/双击此处新建笔记<\/div>/);
  const createButtons=[...empty.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].filter(([,attrs,body])=>attrs.includes('aria-label="新建笔记"')||body.replace(/<[^>]+>/g,'').trim()==='新建笔记');
  assert.equal(createButtons.length,1,'a truly empty paper has only its existing header create action');
  const other=render(NotesPanel,{pid:'paper',notes:[highlight],page:1,filter:'all',setFilter(){},compose(){},onLocate(){},onFigure(){},notify(){},reload(){}});
  assert.doesNotMatch(other,/清除筛选/);assert.match(other,/查看全部标注/);
  const filtered=render(NotesPanel,{pid:'paper',notes:[summary],page:1,filter:'all',conditions:{tag:'missing',color:'any',source:'any'},setConditions(){},setFilter(){},compose(){},onLocate(){},onFigure(){},notify(){},reload(){}});
  assert.match(filtered,/没有符合筛选的笔记/);assert.match(filtered,/清除筛选/);
});

const panel=(notes,props={})=>render(NotesPanel,{pid:'paper',notes,page:2,filter:'all',setFilter(){},compose(){},onLocate(){},onFigure(){},notify(){},reload(){},...props});
const longQuote='Long original sentence that keeps going across the narrow reader panel. '.repeat(4);

test('compact cards: short notes render no empty quote, body or tag rows and actions share the heading row (PD-NTE-004)',()=>{
  const html=panel([note('short','summary',{quote:'',content:'Idea'})])+panel([note('mark','highlight',{content:'',quote:'word',color:'blue'})],{filter:'marks'});
  assert.doesNotMatch(html,/class="note-actions"|class="tag-list"><\/div>|class="markdown"><\/div>/);
  assert.equal((html.match(/<blockquote/g)||[]).length,1);
  assert.doesNotMatch(html,/note-quote-toggle/);
  for(const id of ['short','mark']){
    const card=html.slice(html.indexOf(`data-note-id="${id}"`)),heading=card.slice(card.indexOf('class="note-heading"'),card.indexOf('</article>'));
    assert.match(heading,/class="note-card-actions"/);
    for(const control of ['note-drag-handle','note-edit','aria-label="笔记操作"'])assert.ok(heading.includes(control),id+' keeps '+control);
  }
  // Tags, screenshot and personal body remain when present.
  const full=panel([note('shot','screenshot',{content:'**Body**',tags:['method'],rects:[[0,0,1,1]]})]);
  assert.match(full,/#method<\/button>/);assert.match(full,/class="figure-preview-button"/);assert.match(full,/<strong>Body<\/strong>/);
});

test('long quotes start collapsed behind an accessible expand button; short quotes have no toggle',()=>{
  assert.equal(quoteNeedsToggle([{quote:'word'}]),false);
  assert.equal(quoteNeedsToggle([{quote:longQuote}]),true);
  assert.equal(quoteNeedsToggle([{quote:'a\nb\nc\nd'}]),true);
  const html=panel([note('long','excerpt',{quote:longQuote}),note('short','excerpt',{quote:'brief'})]);
  assert.equal((html.match(/class="note-quote-toggle"/g)||[]).length,1);
  const toggle=html.match(/<button type="button" class="note-quote-toggle" aria-expanded="(\w+)" aria-controls="([^"]+)">/);
  assert.ok(toggle,'toggle is a real button');assert.equal(toggle[1],'false');
  assert.match(html,new RegExp(`id="${toggle[2]}" class="note-quotes"`));
  assert.match(html,/展开原文<\/button>/);
  // The full stored quote stays in the document (clamped visually), so nothing is lost or rewritten.
  assert.ok(html.includes(longQuote.trim()));
  // Expanding is local presentation state only: the quote component has no API path.
  assert.doesNotMatch(NoteQuotes.toString(),/api\(|fetch\(/);
  setLanguage('en');assert.match(panel([note('long','excerpt',{quote:longQuote})]),/class="note-quote-toggle" aria-expanded="false"/);setLanguage('zh');
});

test('annotation colour shows only the current colour until requested; other colours are not rendered on the card',()=>{
  const html=panel([note('mark','highlight',{content:'',quote:'word',color:'blue'})],{filter:'marks'});
  assert.match(html,/class="note-color-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="标注颜色：蓝色"/);
  assert.match(html,/<span>蓝色<\/span>/);
  assert.doesNotMatch(html,/role="listbox"|role="option"|class="mark-colors"/);
  for(const name of ['黄色','粉色','紫色','橙色'])assert.ok(!html.includes(name),name+' hidden until requested');
  // Notes view keeps colour out of the card entirely, as before.
  assert.doesNotMatch(panel([note('mark','highlight',{content:'',quote:'word',color:'blue'})]),/note-color-trigger/);
  const standalone=render(NoteColorPicker,{value:'yellow',onChange(){}});
  assert.equal((standalone.match(/<button /g)||[]).length,1);
  assert.match(standalone,/aria-label="标注颜色：黄色"/);
});


test('unknown note counts have no false zero, while a confirmed empty result shows zero',()=>{
  const pending=render(NoteControls,{count:null,onCategory(){}});
  assert.doesNotMatch(pending,/<small aria-live="polite">/);
  const empty=render(NoteControls,{count:0,onCategory(){}});
  assert.match(empty,/<small aria-live="polite">0<\/small>/);
});
