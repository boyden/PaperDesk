// Intercepts PDF.js internal links whose destination is a bibliography entry,
// so an in-text citation opens the reference card instead of jumping pages.
import {referenceAtDestination} from '../shared/referenceLinks.js';

export function destinationFromHref(href){
  if(!href||!href.startsWith('#')||href.length<2)return null;
  let hash;
  try{hash=decodeURIComponent(href.slice(1));}catch{hash=unescape(href.slice(1));}
  try{const parsed=JSON.parse(hash);if(Array.isArray(parsed))return parsed;}catch{}
  return hash;
}

// Convert a PDF destination to {page, x, y} with x/y normalized from the top-left.
export async function resolveDestination(doc,dest){
  if(!doc||!dest)return null;
  const explicit=typeof dest==='string'?await doc.getDestination(dest):dest;
  if(!Array.isArray(explicit))return null;
  const [ref,mode,...args]=explicit;
  const index=ref&&typeof ref==='object'?await doc.getPageIndex(ref):Number.isInteger(ref)?ref:null;
  if(!Number.isInteger(index))return null;
  const view=(await doc.getPage(index+1)).view,[x0,y0,x1,y1]=view;
  let left=null,top=null;
  switch(mode?.name){
    case 'XYZ':[left,top]=args;break;
    case 'FitH':case 'FitBH':[top]=args;break;
    case 'FitV':case 'FitBV':[left]=args;break;
    case 'FitR':left=args[0];top=args[3];break;
  }
  const norm=(v,a,b)=>typeof v==='number'&&b!==a?(v-a)/(b-a):null;
  const y=norm(top,y0,y1);
  return {page:index+1,x:norm(left,x0,x1),y:y===null?null:1-y};
}

export function installReferenceLinks(controller,{getReferences,onReferences}){
  const root=controller.container;
  async function handle(link,dest){
    let items=[];
    try{
      const target=await resolveDestination(controller.pdfDocument,dest);
      const match=target&&referenceAtDestination(getReferences(),target.page,target.x,target.y);
      if(match)items=[match];
    }catch{}
    if(items.length)onReferences(items,link);
    else controller.linkService.goToDestination(dest);
  }
  const click=event=>{
    if(event.button!==0)return;
    const link=event.target.closest?.('.annotationLayer [data-internal-link] a');
    if(!link||!root.contains(link))return;
    const dest=destinationFromHref(link.getAttribute('href'));
    if(!dest||!getReferences().length)return;
    // Decide asynchronously; stop PDF.js's own jump until we know the target.
    event.preventDefault();event.stopPropagation();
    handle(link,dest);
  };
  root.addEventListener('click',click,true);
  return()=>root.removeEventListener('click',click,true);
}
