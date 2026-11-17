import {useEffect,useState} from 'react';

const positive=value=>Number.isFinite(value)&&value>0?value:1;

// Browser page zoom is reflected by DPR; trackpad/mobile pinch zoom is reflected
// independently by the visual viewport. Multiplying them covers both paths.
export function readRenderDensity(surface=window){
  return positive(surface.devicePixelRatio)*positive(surface.visualViewport?.scale);
}

export function subscribeRenderDensity(onChange,surface=window){
  let active=true,last,watchedDpr,removeMedia=()=>{};
  const viewport=surface.visualViewport;
  function armMedia(){
    removeMedia();removeMedia=()=>{};watchedDpr=positive(surface.devicePixelRatio);
    if(!surface.matchMedia)return;
    const media=surface.matchMedia(`(resolution: ${watchedDpr}dppx)`);
    // A resolution query matches only its original DPR. Replace it whenever it
    // changes, so moving back to the old screen or zoom level is also observed.
    const change=()=>{if(!active)return;armMedia();refresh();};
    if(media.addEventListener){media.addEventListener('change',change);removeMedia=()=>media.removeEventListener('change',change);}
    else if(media.addListener){media.addListener(change);removeMedia=()=>media.removeListener(change);}
  }
  function refresh(){
    if(!active)return;
    if(positive(surface.devicePixelRatio)!==watchedDpr)armMedia();
    const density=readRenderDensity(surface);
    if(density!==last){last=density;onChange(density);}
  }
  surface.addEventListener('resize',refresh);
  viewport?.addEventListener('resize',refresh);
  armMedia();refresh();
  return()=>{active=false;surface.removeEventListener('resize',refresh);viewport?.removeEventListener('resize',refresh);removeMedia();};
}

export function useRenderDensity(){
  const [density,setDensity]=useState(()=>readRenderDensity());
  useEffect(()=>subscribeRenderDensity(setDensity),[]);
  return density;
}

export function getPdfRenderPlan({cssWidth,pageWidth,pageHeight,density}){
  const width=positive(pageWidth),height=positive(pageHeight);
  const requestedScale=positive(cssWidth)*positive(density)/width;
  const maximum=Math.min(8,6000/Math.max(width,height),Math.sqrt(24000000/(width*height)));
  // Quarter steps make browser caching useful while never undersampling an
  // uncapped page. Never allow the minimum to override a safety limit.
  const scale=Math.min(maximum,Math.max(.2,Math.ceil(requestedScale*4)/4));
  return {scale,requestedScale,limited:requestedScale>maximum};
}
