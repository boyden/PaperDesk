import {getPdfRenderPlan} from './pdfResolution.js';

export function buildCanvasPlan(page,cssWidth,density){
  // PDF.js includes CropBox, /Rotate and /UserUnit in this viewport. Apply the
  // raster density to that already-normalized display space exactly once.
  const base=page.getViewport({scale:1});
  const plan=getPdfRenderPlan({cssWidth,pageWidth:base.width,pageHeight:base.height,density});
  const viewport=page.getViewport({scale:plan.scale});
  const width=Math.max(1,Math.floor(viewport.width)),height=Math.max(1,Math.floor(viewport.height));
  return {...plan,viewport,width,height,baseWidth:base.width,baseHeight:base.height,
    rotation:base.rotation??page.rotate??0,userUnit:page.userUnit??1,
    transform:[width/viewport.width,0,0,height/viewport.height,0,0]};
}

export function releaseCanvas(canvas){
  if(canvas){canvas.width=0;canvas.height=0;}
}

// Each render owns a fresh off-DOM canvas, so cancel/restart cannot put two
// PDF.js render tasks on the same canvas. A committed canvas belongs to the UI.
export function createCanvasRenderSession({pdfDocument,pageNumber,cssWidth,density,createCanvas,onCommit,onError}){
  let cancelled=false,task=null,canvas=null,page=null,committed=false,settled=false;
  const promise=(async()=>{
    try{
      page=await pdfDocument.getPage(pageNumber);
      if(cancelled)return {status:'cancelled'};
      const plan=buildCanvasPlan(page,cssWidth,density);
      canvas=createCanvas();canvas.width=plan.width;canvas.height=plan.height;
      const context=canvas.getContext('2d',{alpha:false});
      if(!context)throw new Error('当前浏览器无法创建 PDF 绘图画布');
      task=page.render({canvas,canvasContext:context,viewport:plan.viewport,transform:plan.transform,background:'#ffffff'});
      await task.promise;
      if(cancelled)return {status:'cancelled'};
      onCommit(canvas,plan);committed=true;
      return {status:'committed',plan};
    }catch(error){
      if(cancelled||error?.name==='RenderingCancelledException')return {status:'cancelled'};
      onError?.(error);return {status:'error',error};
    }finally{
      settled=true;
      if(!committed)releaseCanvas(canvas);
      // cleanup() refuses to free a page while a newer render is active.
      try{page?.cleanup();}catch{/* Document teardown may already have freed it. */}
    }
  })();
  return {promise,cancel(){if(cancelled)return;cancelled=true;if(!settled){try{task?.cancel();}catch{/* Already settled. */}}}};
}

export function createPdfDocumentSession({getDocument,options,onLoad,onError}){
  let cancelled=false,task=null,destroyPromise=null;
  function destroy(){
    if(task&&!destroyPromise){destroyPromise=Promise.resolve().then(()=>task.destroy()).catch(()=>{});}
    return destroyPromise||Promise.resolve();
  }
  const promise=(async()=>{
    try{
      task=getDocument(options);
      const document=await task.promise;
      if(cancelled){await destroy();return {status:'cancelled'};}
      onLoad(document);return {status:'loaded',document};
    }catch(error){
      if(cancelled)return {status:'cancelled'};
      await destroy();
      if(cancelled)return {status:'cancelled'};
      onError?.(error);return {status:'error',error};
    }
  })();
  return {promise,cancel(){cancelled=true;return destroy();}};
}
