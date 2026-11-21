import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceAtDestination} from '../../web/src/shared/referenceLinks.js';
import {destinationFromHref,resolveDestination,installReferenceLinks} from '../../web/src/viewer/InternalLinks.js';

// Two-column bibliography on page 17 (rects are [x, y, w, h] from the top-left).
const refs=[
  {id:'ref-9',label:'9',positions:[{page:17,rect:[0.106,0.688,0.39,0.009]},{page:17,rect:[0.12,0.700,0.375,0.009]}]},
  {id:'ref-10',label:'10',positions:[{page:17,rect:[0.099,0.751,0.397,0.009]},{page:17,rect:[0.12,0.763,0.375,0.009]}]},
  {id:'ref-30',label:'30',positions:[{page:17,rect:[0.52,0.751,0.39,0.009]}]},
  {id:'ref-1',label:'1',page:16,rect:[0.1,0.2,0.4,0.009]},
];

test('a link target at an entry first line picks that entry, column-aware', () => {
  assert.equal(referenceAtDestination(refs,17,0.099,0.745)?.id,'ref-10');
  assert.equal(referenceAtDestination(refs,17,0.52,0.745)?.id,'ref-30');
  assert.equal(referenceAtDestination(refs,17,null,0.690)?.id,'ref-9');
  assert.equal(referenceAtDestination(refs,16,0.1,0.198)?.id,'ref-1','falls back to item.rect');
});

test('targets far from any entry, on other pages or without y stay unmatched', () => {
  assert.equal(referenceAtDestination(refs,17,0.1,0.30),null);
  assert.equal(referenceAtDestination(refs,3,0.1,0.75),null);
  assert.equal(referenceAtDestination(refs,17,0.1,null),null);
  assert.equal(referenceAtDestination([],17,0.1,0.75),null);
});

test('SegPath: link targets sit inside the previous entry yet resolve to the cited one', () => {
  // Real bibliography rects and named-destination targets from page 17 of the SegPath PDF.
  const real=[
    {id:'10',positions:[{page:17,rect:[0.0991,0.7513,0.3966,0.0089]},{page:17,rect:[0.1202,0.7997,0.1031,0.0089]}]},
    {id:'11',positions:[{page:17,rect:[0.0991,0.8151,0.3965,0.0089]},{page:17,rect:[0.1202,0.8634,0.1293,0.0089]}]},
    {id:'12',positions:[{page:17,rect:[0.0991,0.8788,0.3966,0.0089]},{page:17,rect:[0.1202,0.9030,0.2187,0.0089]}]},
    {id:'13',positions:[{page:17,rect:[0.0991,0.9184,0.3965,0.0089]},{page:17,rect:[0.5365,0.1293,0.3755,0.0089]},{page:17,rect:[0.5365,0.1414,0.3404,0.0089]}]},
    {id:'14',positions:[{page:17,rect:[0.5155,0.1575,0.3965,0.0089]},{page:17,rect:[0.5365,0.1696,0.3755,0.0089]}]},
    {id:'1',positions:[{page:17,rect:[0.1057,0.2623,0.3898,0.0089]},{page:17,rect:[0.1203,0.2744,0.2001,0.0089]}]},
  ];
  assert.equal(referenceAtDestination(real,17,0.0995,0.8008)?.id,'11');
  assert.equal(referenceAtDestination(real,17,0.0995,0.8633)?.id,'12');
  assert.equal(referenceAtDestination(real,17,0.0995,0.9017)?.id,'13');
  assert.equal(referenceAtDestination(real,17,0.5158,0.1532)?.id,'14','second column, after a wrapped entry');
  assert.equal(referenceAtDestination(real,17,0.0995,0.2554)?.id,'1');
});

test('PDF.js hrefs decode to named or explicit destinations', () => {
  assert.equal(destinationFromHref('#bib10'),'bib10');
  assert.equal(destinationFromHref('#cite.Smith%3A2019'),'cite.Smith:2019');
  assert.deepEqual(destinationFromHref('#'+escape(JSON.stringify([{num:12,gen:0},{name:'XYZ'},50,700,null]))),[{num:12,gen:0},{name:'XYZ'},50,700,null]);
  assert.equal(destinationFromHref('#'),null);
  assert.equal(destinationFromHref('https://example.org'),null);
});

test('destinations resolve to normalized page positions', async () => {
  const page={view:[0,0,600,800]};
  const doc={getDestination:async name=>name==='bib10'?[{num:5,gen:0},{name:'XYZ'},60,200,0]:null,getPageIndex:async()=>16,getPage:async()=>page};
  assert.deepEqual(await resolveDestination(doc,'bib10'),{page:17,x:0.1,y:0.75});
  assert.deepEqual(await resolveDestination(doc,[3,{name:'FitH'},400]),{page:4,x:null,y:0.5});
  assert.deepEqual(await resolveDestination(doc,[3,{name:'Fit'}]),{page:4,x:null,y:null});
  assert.equal(await resolveDestination(doc,'missing'),null);
});

// D1 / PD-REF-001: only a PDF link whose target is a recognized bibliography entry opens a card;
// any other link, and every link before references are known, keeps the PDF.js jump.
function linkHarness(references){
  const page={view:[0,0,600,800]},jumps=[],cards=[];
  const doc={getDestination:async name=>({bib10:[{num:5},{name:'XYZ'},60,200,0],sec2:[{num:2},{name:'XYZ'},60,700,0]})[name]||null,getPageIndex:async ref=>ref.num===5?16:1,getPage:async()=>page};
  let listener;
  const container={addEventListener:(type,fn)=>{listener=fn;},removeEventListener:()=>{listener=null;},contains:()=>true};
  const controller={container,pdfDocument:doc,linkService:{goToDestination:dest=>jumps.push(dest)}};
  const remove=installReferenceLinks(controller,{getReferences:()=>references,onReferences:(items,link)=>cards.push({items,link})});
  const click=href=>{
    const link={getAttribute:()=>href},event={button:0,prevented:false,target:{closest:()=>link},preventDefault(){this.prevented=true;},stopPropagation(){}};
    listener(event);return event;
  };
  return {click,jumps,cards,remove};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));

test('trusted citation link opens the card without jumping', async () => {
  const h=linkHarness([{id:'ref-10',label:'10',page:17,rect:[0.09,0.752,0.4,0.009]}]);
  assert.equal(h.click('#bib10').prevented,true);
  await settle();
  assert.deepEqual(h.cards.map(card=>card.items[0].id),['ref-10']);
  assert.deepEqual(h.jumps,[]);
  h.remove();
});

test('a non-citation link keeps its PDF jump', async () => {
  const h=linkHarness([{id:'ref-10',label:'10',page:17,rect:[0.09,0.752,0.4,0.009]}]);
  h.click('#sec2');
  await settle();
  assert.deepEqual(h.cards,[]);
  assert.deepEqual(h.jumps,['sec2']);
});

test('before references are recognized a PDF link is not intercepted', () => {
  const h=linkHarness([]);
  assert.equal(h.click('#bib10').prevented,false,'PDF.js handles the click natively');
  assert.deepEqual(h.cards,[]);
  assert.deepEqual(h.jumps,[]);
});
