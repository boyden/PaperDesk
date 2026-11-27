import test from 'node:test';
import assert from 'node:assert/strict';
import {figureViewerHarness} from '../helpers/figure-viewer-harness.mjs';
const frame=f=>f.byClass('figure-floating-window').props.style;
const zoom=f=>f.find(node=>node.type==='output').props.children[0];
const menu=f=>{f.find(n=>n.props?.['aria-label']==='图表窗口操作'&&n.type==='button').props.onClick();f.render();f.flushEffects();};
const ready=f=>{f.flushEffects();f.find(node=>node.type==='img').props.onLoad();f.render();f.flushEffects();};

test('actual title handler previews movement without persisting it, Esc reverts, and a second Esc closes',async()=>{
  const f=await figureViewerHarness();try{
    ready(f);const original={...frame(f)};f.writes.length=0;
    f.byClass('figure-viewer-header').props.onPointerDown(f.event());
    for(const clientX of [220,240,260]){f.byClass('figure-viewer-header').props.onPointerMove(f.event({clientX}));f.render();f.flushEffects();}
    assert.notDeepEqual(frame(f),original);assert.equal(f.writes.length,0);
    f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));f.render();f.flushEffects();
    assert.deepEqual(frame(f),original);assert.equal(f.closed,0);assert.equal(f.writes.length,0);
    f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));assert.equal(f.closed,1);
  }finally{f.cleanup();}
});
test('all eight resize handles survive; cancel and blur roll back while pointerup commits one final frame',async()=>{
  const f=await figureViewerHarness();try{
    ready(f);const original={...frame(f)};
    for(const edge of ['n','ne','e','se','s','sw','w','nw']){
      assert.ok(f.byClass('resize-'+edge));
      f.byClass('resize-'+edge).props.onPointerDown(f.event());
      f.byClass('resize-'+edge).props.onPointerMove(f.event({clientX:230,clientY:220}));f.render();
      f.byClass('resize-'+edge).props.onPointerCancel(f.event());f.render();assert.deepEqual(frame(f),original);
    }
    f.byClass('resize-se').props.onPointerDown(f.event());f.byClass('resize-se').props.onPointerMove(f.event({clientX:260,clientY:240}));f.render();
    f.listeners.get('blur')();f.render();assert.deepEqual(frame(f),original);assert.equal(f.closed,0);
    f.byClass('resize-se').props.onPointerDown(f.event());f.byClass('resize-se').props.onPointerMove(f.event({clientX:230,clientY:220}));f.render();f.byClass('resize-se').props.onLostPointerCapture(f.event());f.render();assert.deepEqual(frame(f),original);
    f.writes.length=0;
    f.byClass('resize-se').props.onPointerDown(f.event());f.byClass('resize-se').props.onPointerMove(f.event({clientX:230,clientY:220}));f.render();f.flushEffects();assert.equal(f.writes.length,0);
    f.byClass('resize-se').props.onPointerUp(f.event());f.render();f.flushEffects();
    assert.deepEqual(frame(f),{...original,width:original.width+30,height:original.height+20});assert.equal(f.writes.length,1);
  }finally{f.cleanup();}
});
test('actual buttons, keyboard and wheel share zoom limits; inputs, IME and another focused surface do not trigger shortcuts',async()=>{
  const f=await figureViewerHarness();try{
    ready(f);f.find(n=>n.props?.['aria-label']==='放大图表').props.onClick();f.render();assert.equal(zoom(f),125);
    f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'-'}));f.render();assert.equal(zoom(f),100);
    for(const values of [{key:'+',isComposing:true},{key:'-',keyCode:229},{key:'Escape',target:{closest:()=>({})}}])f.byClass('figure-floating-window').props.onKeyDown(f.event(values));f.render();assert.equal(zoom(f),100);assert.equal(f.closed,0);
    document.activeElement={inside:false};f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));assert.equal(f.closed,0);
    document.activeElement={inside:true};
    for(let i=0;i<40;i++){f.find(n=>n.props?.['aria-label']==='放大图表').props.onClick();f.render();}assert.equal(zoom(f),800);
    for(let i=0;i<40;i++){f.find(n=>n.props?.['aria-label']==='缩小图表').props.onClick();f.render();}assert.equal(zoom(f),25);
    let prevented=0;f.stageListeners.get('wheel')(f.event({deltaY:-10000,preventDefault(){prevented++;}}));f.render();assert.equal(zoom(f),800);assert.equal(prevented,1);
  }finally{f.cleanup();}
});
test('actual image drag remains bounded and cancels to its start; stage resizing does not change zoom',async()=>{
  const f=await figureViewerHarness();try{
    ready(f);f.byClass('figure-stage').props.onDoubleClick();f.render();assert.equal(zoom(f),200);
    const original=f.find(n=>n.type==='img').props.style.transform;
    f.byClass('figure-stage').props.onPointerDown(f.event());f.byClass('figure-stage').props.onPointerMove(f.event({clientX:100200,clientY:-100200}));f.render();
    const moved=f.find(n=>n.type==='img').props.style.transform;assert.notEqual(moved,original);assert.doesNotMatch(moved,/100000/);
    f.byClass('figure-stage').props.onPointerCancel(f.event());f.render();assert.equal(f.find(n=>n.type==='img').props.style.transform,original);
    f.stage.clientWidth=220;f.stage.clientHeight=180;f.stage.resize();f.render();assert.equal(zoom(f),200);
    f.byClass('figure-stage').props.onDoubleClick();f.render();assert.equal(zoom(f),100);
    assert.match(f.find(n=>n.type==='img').props.style.transform,/\+ 0px.*\+ 0px/);
  }finally{f.cleanup();}
});

test('compact and maximized windows retain their original restore frame and shrink inside a smaller viewport',async()=>{
  const f=await figureViewerHarness();try{
    ready(f);const original={...frame(f)};
    menu(f);f.find(n=>n.props?.role==='menuitem'&&n.props.children.flat?.().includes('最大化图表窗口')).props.onClick();f.render();
    assert.deepEqual(frame(f),{left:8,top:8,width:1184,height:884});
    menu(f);f.find(n=>n.props?.role==='menuitem'&&n.props.children.flat?.().includes('还原图表窗口')).props.onClick();f.render();assert.deepEqual(frame(f),original);
    menu(f);f.find(n=>n.props?.role==='menuitem'&&n.props.children.flat?.().includes('紧凑图表窗口')).props.onClick();f.render();assert.equal(frame(f).width,360);assert.equal(frame(f).height,320);
    window.innerWidth=280;window.innerHeight=220;f.listeners.get('resize')();f.render();
    assert.ok(frame(f).left>=0&&frame(f).top>=0);assert.ok(frame(f).left+frame(f).width<=280);assert.ok(frame(f).top+frame(f).height<=220);
  }finally{f.cleanup();}
});


test('figure window prepares an image question directly and keeps pinning independent',async()=>{
  const asked=[],pins=[];const figure={id:'figure-original',page:4,rect:[.1,.2,.5,.3],caption:'Figure 2. Synthetic'};
  const f=await figureViewerHarness({figure,onAsk:value=>asked.push(value),onPin:value=>pins.push(value)});
  try{
    ready(f);assert.equal(asked.length,0);assert.equal(pins.length,0);
    f.find(node=>node.props?.['aria-label']==='就此图提问').props.onClick();
    assert.deepEqual(asked,[figure]);assert.equal(pins.length,0);assert.equal(f.closed,1);
  }finally{f.cleanup();}
});


test('normal figure prioritizes image/caption; window actions and focused help are on request and Escape consumes one layer',async()=>{
 const f=await figureViewerHarness({figure:{id:'f',page:2,caption:'Full readable caption'}});try{
  ready(f);assert.equal(f.find(n=>n.props?.role==='menu'),null);assert.equal(f.byClass('figure-window-help'),null);
  assert.equal(f.find(n=>n.type==='footer').props.children.props.children,'Full readable caption');
  assert.equal(f.byClass('figure-window-title').props.children.length,2);
  menu(f);assert.ok(f.find(n=>n.props?.role==='menu'));f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'+'}));f.render();assert.equal(zoom(f),100,'menu keystrokes do not zoom the image behind it');
  f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));f.render();assert.equal(f.closed,0);assert.equal(f.find(n=>n.props?.role==='menu'),null);
  menu(f);f.find(n=>n.props?.role==='menuitem'&&n.props.children==='图表操作帮助').props.onClick();f.render();assert.ok(f.byClass('figure-window-help'));assert.equal(f.find(n=>n.props?.role==='menu'),null);
  f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));f.render();assert.equal(f.byClass('figure-window-help'),null);assert.equal(f.closed,0);
  f.byClass('figure-floating-window').props.onKeyDown(f.event({key:'Escape'}));assert.equal(f.closed,1);
 }finally{f.cleanup();}
});

test('in-window retry remounts the same source and old failed/load events cannot replace the active attempt',async()=>{
 const source='/crop/paper/2?rect=0.1,0.2,0.5,0.3',f=await figureViewerHarness({src:source});try{
  f.flushEffects();const old=f.find(n=>n.type==='img');old.props.onError();f.render();assert.ok(f.find(n=>n.props?.role==='alert'));
  const original={...frame(f)};f.find(n=>n.type==='button'&&n.props.children==='重试').props.onClick();f.render();
  const retried=f.find(n=>n.type==='img');assert.notEqual(old.key,retried.key);assert.equal(retried.props.src,source);assert.equal(f.find(n=>n.props?.role==='alert'),null);assert.deepEqual(frame(f),original);
  old.props.onError();old.props.onLoad();f.render();assert.equal(f.find(n=>n.type==='img').props.style.visibility,'hidden');
  retried.props.onLoad();f.render();assert.equal(f.find(n=>n.type==='img').props.style.visibility,'visible');assert.equal(f.closed,0);
  f.render({figure:{id:'next',page:3,caption:'Next'},src:'/crop/paper/3'});f.flushEffects();retried.props.onLoad();retried.props.onError();f.render();
  assert.equal(f.find(n=>n.type==='img').props.src,'/crop/paper/3');assert.equal(f.find(n=>n.type==='img').props.style.visibility,'hidden');assert.equal(f.find(n=>n.props?.role==='alert'),null);
 }finally{f.cleanup();}
});

test('window menu keeps keyboard ordering, outside dismissal and collapsed restore without changing pin/locate/source',async()=>{
 const figure={id:'keep',page:4,rect:[.1,.2,.3,.4]},pins=[],located=[],f=await figureViewerHarness({figure,onPin:x=>pins.push(x),onLocate:x=>located.push(x)});try{
  ready(f);menu(f);const items=[{focus(){document.activeElement=this;}},{focus(){document.activeElement=this;}},{focus(){document.activeElement=this;}},{focus(){document.activeElement=this;}}];document.activeElement=items[0];
  f.find(n=>n.props?.role==='menu').props.onKeyDown(f.event({key:'ArrowDown',currentTarget:{querySelectorAll:()=>items}}));assert.equal(document.activeElement,items[1]);
  f.find(n=>n.props?.role==='menu').props.onKeyDown(f.event({key:'End',currentTarget:{querySelectorAll:()=>items}}));assert.equal(document.activeElement,items[3]);
  f.documentListeners.get('pointerdown')({target:{}});f.render();assert.equal(f.find(n=>n.props?.role==='menu'),null);
  menu(f);f.find(n=>n.props?.role==='menuitem'&&n.props.children.flat?.().includes('收起图表窗口')).props.onClick();f.render();assert.ok(f.byClass('is-collapsed'));assert.ok(f.find(n=>n.props?.['aria-label']==='展开图表窗口'));
  f.find(n=>n.props?.['aria-label']==='展开图表窗口').props.onClick();f.render();assert.equal(f.byClass('is-collapsed'),null);
  f.find(n=>n.props?.['aria-label']==='固定到侧栏').props.onClick();assert.deepEqual(pins,[figure]);assert.equal(located.length,0);
  assert.equal(figure.page,4);assert.deepEqual(figure.rect,[.1,.2,.3,.4]);
 }finally{f.cleanup();}
});


test('opening window actions with ArrowUp focuses its last item and the menu flips above a bottom title bar',async()=>{
 const f=await figureViewerHarness();try{
  ready(f);const trigger=f.find(n=>n.type==='button'&&n.props?.['aria-label']==='图表窗口操作');trigger.props.onKeyDown(f.event({key:'ArrowUp'}));f.render();
  assert.equal(f.find(n=>n.props?.role==='menuitem'&&n.props.children==='图表操作帮助').props.autoFocus,true);
  f.find(n=>n.props?.role==='menuitem'&&n.props.children.flat?.().includes('收起图表窗口')).props.onClick();f.render();
  f.byClass('figure-viewer-header').props.onPointerDown(f.event());f.byClass('figure-viewer-header').props.onPointerMove(f.event({clientY:2000}));f.render();f.byClass('figure-viewer-header').props.onPointerUp(f.event());f.render();
  menu(f);assert.equal(f.find(n=>n.props?.role==='menu').props.style.top,'auto');assert.equal(f.find(n=>n.props?.role==='menu').props.style.bottom,32);assert.ok(f.find(n=>n.props?.role==='menu').props.style.maxHeight>0);
 }finally{f.cleanup();}
});
