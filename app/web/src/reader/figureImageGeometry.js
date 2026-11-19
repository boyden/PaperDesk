export const MIN_FIGURE_SCALE=.25,MAX_FIGURE_SCALE=8;
const finite=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const clampFigureScale=value=>clamp(typeof value==='number'&&!Number.isNaN(value)?value:1,MIN_FIGURE_SCALE,MAX_FIGURE_SCALE);
export const stepFigureScale=(value,direction)=>clampFigureScale(Math.round((clampFigureScale(value)+direction*.25)*1000000)/1000000);

export function clampFigureImage(view,stage,image){
  const scale=clampFigureScale(view.scale),maxX=Math.max(0,(finite(image?.width)*scale-finite(stage?.width))/2),maxY=Math.max(0,(finite(image?.height)*scale-finite(stage?.height))/2);
  return {scale,x:clamp(finite(view.x),-maxX,maxX)||0,y:clamp(finite(view.y),-maxY,maxY)||0};
}
export function zoomFigureImage(view,value,anchor,stage,image){
  const scale=clampFigureScale(value),ratio=scale/clampFigureScale(view.scale),x=finite(anchor?.x),y=finite(anchor?.y);
  return clampFigureImage({scale,x:x-(x-view.x)*ratio,y:y-(y-view.y)*ratio},stage,image);
}
export function resizeFigureImage(view,previous,next,image){
  return clampFigureImage({...view,x:previous?.width?view.x*next.width/previous.width:view.x,y:previous?.height?view.y*next.height/previous.height:view.y},next,image);
}
export function figureViewerKeyAction(event,{focused,gestureActive=false}={}){
  if(!focused||event.defaultPrevented||event.isComposing||event.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||event.target?.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="textbox"]'))return null;
  if(event.key==='Escape')return gestureActive?'cancel':'close';
  if(event.key==='+'||event.key==='=')return 'in';
  if(event.key==='-')return 'out';
  return event.key==='0'?'fit':null;
}
