import test from 'node:test';
import assert from 'node:assert/strict';
import {figureViewerHarness} from '../helpers/figure-viewer-harness.mjs';
const frame=f=>f.byClass('figure-floating-window').props.style;
const zoom=f=>f.find(node=>node.type==='output').props.children[0];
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
    f.find(n=>n.props?.['aria-label']==='最大化图表窗口').props.onClick();f.render();
    assert.deepEqual(frame(f),{left:8,top:8,width:1184,height:884});
    f.find(n=>n.props?.['aria-label']==='还原图表窗口').props.onClick();f.render();assert.deepEqual(frame(f),original);
    f.find(n=>n.props?.['aria-label']==='紧凑图表窗口').props.onClick();f.render();assert.equal(frame(f).width,360);assert.equal(frame(f).height,320);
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
