// Bottom-bar pan buttons (PD-RDR-009): both are disabled while the page is not wider than the view; at an edge only the
// button that would move past it is. A 1 px tolerance absorbs sub-pixel layout.
export function panAvailability({scrollLeft=0,scrollWidth=0,clientWidth=0}={}){
  const room=scrollWidth-clientWidth;
  if(!(room>1))return {left:false,right:false};
  return {left:scrollLeft>1,right:scrollLeft<room-1};
}

export function validatePageInput(value,pages){
  const text=String(value).trim(),page=Number(text);
  return !!text&&Number.isSafeInteger(page)&&page>=1&&page<=pages?{page,error:''}:{page:null,error:'请输入文档范围内的整数页码'};
}

export function validateZoomInput(value,min=25,max=400){
  const text=String(value).trim().replace(/%$/u,'').trim(),zoom=Number(text);
  return text&&Number.isSafeInteger(zoom)&&zoom>=min&&zoom<=max?{zoom,error:''}:{zoom:null,error:'请输入 25–400 的整数缩放百分比'};
}

// PD-RDR-009: one pan-button click moves a quarter of the visible document width (at least 1 px), left or right.
export function panStep(direction,clientWidth){
  const width=Number(clientWidth)>0?Number(clientWidth):0,sign=Math.sign(Number(direction)||0);
  return sign?sign*Math.max(1,Math.round(width*.25)):0;
}

// PD-RDR-004: the rotate button turns this reader's view a quarter clockwise; the fourth turn is the PDF's own
// orientation again. Kept in reader memory only: never saved with the paper, progress or browser storage.
export function nextViewRotation(rotation){
  const turns=Math.round(Number(rotation)/90);
  return Number.isFinite(turns)?(((turns+1)%4)+4)%4*90:90;
}
