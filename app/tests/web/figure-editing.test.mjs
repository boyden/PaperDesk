import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFigures,isCatalogFigure,createFigureDraft,splitFigureCaption,figureLabel,figureDraftDirty,figureDraftError,figureSavePayload,rectFromPoints,figureCloseAction,createFigureSaveSession} from '../../web/src/reader/figureEditing.js';
import {figureContext,resolveFigureContext} from '../../web/src/reader/figureContext.js';
const original=Object.freeze({id:'figure-fixed',page:2,rect:Object.freeze([.1,.2,.5,.3]),kind:'image',caption:'Fig. 3: Source caption with punctuation.'});

test('figure labels come only from a source caption, including supplementary numbers',()=>{
  assert.deepEqual(splitFigureCaption(original.caption),{label:'Fig. 3',caption:'Source caption with punctuation.'});
  assert.equal(figureLabel({caption:'Table S2. Results'}),'Table S2');
  assert.equal(figureLabel({caption:'A generic region on page 2'}),'');
  assert.equal(figureLabel({caption:'Figure 12a. Tests'}),'Figure 12a');
});
test('an unchanged form is clean and preserves the exact caption; new unsaved regions need protection',()=>{
  const draft=createFigureDraft(original);assert.equal(figureDraftDirty(original,draft),false);
  assert.equal(figureSavePayload(original,draft).caption,original.caption);
  assert.notEqual(draft.rect,original.rect);
  assert.equal(figureDraftDirty({...original,id:undefined},draft),true);
});
test('all corrections save the stable id once, without touching source or prior screenshot objects',()=>{
  const screenshot={page:2,rect:[...original.rect]},draft=createFigureDraft(original);
  draft.label='Table 4';draft.caption='My corrected caption';draft.kind='table';draft.rect=rectFromPoints([.8,.9],[.2,.4]);
  assert.equal(figureDraftDirty(original,draft),true);
  const payload=figureSavePayload(original,draft);
  assert.deepEqual({...payload,rect:payload.rect.map(v=>Number(v.toFixed(6)))},{id:'figure-fixed',page:2,rect:[.2,.4,.6,.5],kind:'table',caption:'Table 4. My corrected caption'});
  assert.deepEqual(original.rect,[.1,.2,.5,.3]);assert.deepEqual(screenshot,{page:2,rect:[.1,.2,.5,.3]});
  payload.rect[0]=0;assert.equal(draft.rect[0],.2);
});
test('removing a label is an explicit caption edit, while type-only correction retains source text',()=>{
  assert.equal(figureSavePayload(original,{...createFigureDraft(original),label:''}).caption,'Source caption with punctuation.');
  assert.equal(figureSavePayload(original,{...createFigureDraft(original),kind:'table'}).caption,original.caption);
});
test('invalid ranges and unsupported numbers reject without truncating or mutating the draft',()=>{
  for(const rect of [[0,0,0,1],[-.1,0,.5,.5],[.5,0,.6,1],[0,0,NaN,1]]){
    const draft={...createFigureDraft(original),rect};assert.ok(figureDraftError(original,draft));assert.throws(()=>figureSavePayload(original,draft));assert.deepEqual(draft.rect,rect);
  }
  assert.ok(figureDraftError(original,{...createFigureDraft(original),label:'Figure invented'}));
  const draft={...createFigureDraft(original),label:'',caption:'😀'.repeat(1800)};
  assert.equal(figureDraftError(original,draft),'');draft.caption+='a';assert.ok(figureDraftError(original,draft));assert.equal([...draft.caption].length,1801);
});
test('redraw clamps both directions to the same page and keeps zero-area invalid',()=>{
  assert.deepEqual(rectFromPoints([1.2,-.2],[.1,.4]),[.1,0,.9,.4]);
  assert.ok(figureDraftError(original,{...createFigureDraft(original),rect:rectFromPoints([.2,.2],[.2,.4])}));
});
test('close decisions distinguish unchanged, draft confirmation, continue and an in-flight save',()=>{
  assert.equal(figureCloseAction({dirty:false,busy:false,confirming:false}),'close');
  assert.equal(figureCloseAction({dirty:true,busy:false,confirming:false}),'confirm');
  assert.equal(figureCloseAction({dirty:true,busy:false,confirming:true}),'continue');
  assert.equal(figureCloseAction({dirty:true,busy:true,confirming:true}),'wait');
});
test('a failed save leaves the original and complete draft intact; retry writes the same id',async()=>{
  let attempts=0;const draft={...createFigureDraft(original),caption:'Personal correction',kind:'table',rect:[.2,.3,.4,.5]},before=structuredClone(draft);
  const session=createFigureSaveSession(async payload=>{attempts++;if(attempts===1)throw Error('disk full');return payload;},async()=>{});
  await assert.rejects(session.save(figureSavePayload(original,draft)),/disk full/);
  assert.equal(session.saved,null);assert.deepEqual(draft,before);assert.equal(original.caption,'Fig. 3: Source caption with punctuation.');
  const saved=await session.save(figureSavePayload(original,draft));assert.equal(saved.id,original.id);assert.equal(attempts,2);
});
test('double activation shares one write and refresh failure retries refresh without another POST',async()=>{
  let writes=0,refreshes=0;const payload=figureSavePayload(original,createFigureDraft(original));
  const session=createFigureSaveSession(async p=>{writes++;return p;},async()=>{refreshes++;if(refreshes===1)throw Error('refresh failed');});
  const first=session.save(payload);assert.equal(session.save(payload),first);
  await assert.rejects(first,/refresh failed/);assert.equal(writes,1);assert.equal(session.saved.id,original.id);
  await session.save(null);assert.equal(writes,1);assert.equal(refreshes,2);
});
test('unmatched automatic candidates leave the catalog, counts and window navigation; manual and corrected items stay',()=>{
  const figures=[
    {id:'f1',kind:'image',caption:'Figure 1. Overview',manual:false,corrected:false},
    {id:'hdr',kind:'image',caption:'Journal of Things 12 (2026) 1-20',manual:false,corrected:false},
    {id:'t1',kind:'table',caption:'Table 1. Results',manual:false,corrected:false},
    {id:'blank',kind:'table',caption:'',manual:false,corrected:false},
    {id:'man',kind:'image',caption:'',manual:true,corrected:false},
    {id:'fix',kind:'table',caption:'checked by hand',manual:false,corrected:true},
  ];
  assert.equal(isCatalogFigure(figures[1]),false);assert.equal(isCatalogFigure(figures[4]),true);
  const catalog=catalogFigures(figures);
  assert.deepEqual(catalog.map(f=>f.id),['f1','t1','man','fix']);
  assert.equal(catalog.filter(f=>f.kind==='table').length,2);assert.equal(catalog.filter(f=>f.kind!=='table').length,2);
  assert.equal(figures.length,6,'display filtering never removes the underlying items');
  const view=resolveFigureContext(figureContext(figures[0],figures,catalog),figures);
  assert.deepEqual(view.items.map(f=>f.id),['f1','t1','man','fix']);assert.equal(view.items[view.index+1].id,'t1');
  assert.deepEqual(catalogFigures([figures[1],figures[3]]),[]);assert.deepEqual(catalogFigures([]),[]);
});
