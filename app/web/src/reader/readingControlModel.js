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
