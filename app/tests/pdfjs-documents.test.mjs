import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {createCanvas} from '@napi-rs/canvas';
import {createCanvasRenderSession,releaseCanvas} from '../web/src/pdfCanvasEngine.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const assets=resolve(root,'node_modules/pdfjs-dist')+'/';
const inputs=[resolve(root,'tests/fixtures/pdfjs-reader.pdf'),...JSON.parse(process.env.PAPERDESK_PDFJS_DOCUMENTS||'[]')];
const digest=data=>createHash('sha256').update(data).digest('hex');

for(const [index,file] of inputs.entries()){
  test(index===0?'PDF.js parses every page of the self-authored text and figure fixture':`PDF.js read-only parsing of additional local document ${index}`,async t=>{
    const original=await readFile(file),before=digest(original),warnings=[];
    const warn=console.warn;
    console.warn=(...args)=>{warnings.push(args.join(' '));};
    const loading=pdfjs.getDocument({
      data:new Uint8Array(original),cMapUrl:assets+'cmaps/',cMapPacked:true,
      standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/',
      useSystemFonts:false,isEvalSupported:false,useWasm:false,disableWorkerRendering:true,
    });
    let textItems=0,operators=0,pages=0,rasterizedPages=0,inkPixels=0;
    try{
      const document=await loading.promise;
      pages=document.numPages;assert.ok(pages>0);
      for(let number=1;number<=pages;number++){
        const page=await document.getPage(number),normal=page.getViewport({scale:1}),zoomed=page.getViewport({scale:2.25});
        assert.ok(normal.width>0&&normal.height>0);
        assert.ok(Math.abs(zoomed.width-normal.width*2.25)<1e-7);
        assert.ok(Math.abs(zoomed.height-normal.height*2.25)<1e-7);
        const text=await page.getTextContent(),ops=await page.getOperatorList();
        textItems+=text.items.length;operators+=ops.fnArray.length;
        let canvas,renderError;
        const render=createCanvasRenderSession({pdfDocument:document,pageNumber:number,cssWidth:900,density:1,
          createCanvas:()=>createCanvas(1,1),onCommit:value=>{canvas=value;},onError:error=>{renderError=error;}});
        assert.equal((await render.promise).status,'committed',renderError?.message);
        const context=canvas.getContext('2d');
        const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
        let ink=0,white=0;
        for(let i=0;i<pixels.length;i+=4){if(pixels[i]<235||pixels[i+1]<235||pixels[i+2]<235)ink++;else white++;}
        assert.ok(ink>100,'the real Node canvas must contain drawn text/figures');
        assert.ok(white>100,'the document must not become a solid failed-render bitmap');
        inkPixels+=ink;rasterizedPages++;releaseCanvas(canvas);
        page.cleanup();
      }
      assert.ok(textItems>0,'the document text must be decoded, not merely its page count');
      assert.ok(operators>0,'font, image and vector instructions must be decoded');
      assert.equal(warnings.filter(w=>/Unable to load (font|CMap|cMap)|standardFontDataUrl|cMapUrl|wasmUrl/.test(w)).length,0,warnings.join('\n'));
    }finally{
      await loading.destroy();console.warn=warn;
    }
    assert.equal(digest(await readFile(file)),before,'parsing must not alter the local PDF');
    // This exercises the real PDF.js renderer on the Node native canvas. Browser
    // worker delivery and interactive visual QA remain separate checks.
    t.diagnostic(JSON.stringify({pages,textItems,operators,rasterizedPages,inkPixels,warnings:warnings.length,sourceUnchanged:true}));
  });
}
