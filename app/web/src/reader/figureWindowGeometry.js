const MARGIN=8,MIN_WIDTH=320,MIN_HEIGHT=240;
const edges=new Set(['n','ne','e','se','s','sw','w','nw']);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function bounds(viewport){
  const width=finite(viewport?.width)&&viewport.width>=0?viewport.width:1024;
  const height=finite(viewport?.height)&&viewport.height>=0?viewport.height:768;
  // A viewport smaller than both margins has no usable interior. Collapse that
  // axis at its center instead of creating negative dimensions or going outside.
  const left=Math.min(MARGIN,width/2),top=Math.min(MARGIN,height/2);
  const availableWidth=Math.max(0,width-2*left),availableHeight=Math.max(0,height-2*top);
  return {width,height,left,top,right:width-left,bottom:height-top,availableWidth,availableHeight,
    minWidth:Math.min(MIN_WIDTH,availableWidth),minHeight:Math.min(MIN_HEIGHT,availableHeight)};
}

function initialSize(b){
  return {width:clamp(Math.min(720,Math.max(0,b.width-32)),b.minWidth,b.availableWidth),
    height:clamp(Math.min(600,Math.max(0,b.height-32)),b.minHeight,b.availableHeight)};
}

export function initialFigureFrame(viewport){
  const b=bounds(viewport),size=initialSize(b);
  return {x:(b.width-size.width)/2,y:(b.height-size.height)/2,...size};
}

export function clampFigureFrame(frame,viewport){
  const b=bounds(viewport),fallback=initialSize(b);
  const width=clamp(finite(frame?.width)&&frame.width>0?frame.width:fallback.width,b.minWidth,b.availableWidth);
  const height=clamp(finite(frame?.height)&&frame.height>0?frame.height:fallback.height,b.minHeight,b.availableHeight);
  const x=finite(frame?.x)?frame.x:(b.width-width)/2;
  const y=finite(frame?.y)?frame.y:(b.height-height)/2;
  return {x:clamp(x,b.left,b.right-width),y:clamp(y,b.top,b.bottom-height),width,height};
}

export function moveFigureFrame(frame,dx,dy,viewport){
  const b=bounds(viewport),base=clampFigureFrame(frame,viewport);
  return {...base,x:clamp(base.x+(finite(dx)?dx:0),b.left,b.right-base.width),
    y:clamp(base.y+(finite(dy)?dy:0),b.top,b.bottom-base.height)};
}

export function resizeFigureFrame(frame,edge,dx,dy,viewport){
  const b=bounds(viewport),base=clampFigureFrame(frame,viewport);
  if(!edges.has(edge))return base;
  const deltaX=finite(dx)?dx:0,deltaY=finite(dy)?dy:0;
  let left=base.x,top=base.y,right=base.x+base.width,bottom=base.y+base.height;
  if(edge.includes('w'))left=clamp(left+deltaX,b.left,right-b.minWidth);
  if(edge.includes('e'))right=clamp(right+deltaX,left+b.minWidth,b.right);
  if(edge.includes('n'))top=clamp(top+deltaY,b.top,bottom-b.minHeight);
  if(edge.includes('s'))bottom=clamp(bottom+deltaY,top+b.minHeight,b.bottom);
  return {x:left,y:top,width:right-left,height:bottom-top};
}
