export function placeSelectionToolbar(anchor,bounds,size,gap=8){
  if(!anchor||!bounds||!size)return null;
  const left=Math.max(anchor.left,bounds.left),right=Math.min(anchor.right,bounds.right);
  const top=Math.max(anchor.top,bounds.top),bottom=Math.min(anchor.bottom,bounds.bottom);
  if(right<=left||bottom<=top)return null;
  const minX=bounds.left+8,minY=bounds.top+8,maxX=bounds.right-8,maxY=bounds.bottom-8;
  const width=Math.min(size.width,Math.max(0,maxX-minX)),height=size.height;
  if(width<=0||height<=0||height>maxY-minY)return null;
  const x=Math.max(minX,Math.min(maxX-width,(left+right-width)/2));
  if(top-gap-height>=minY)return {x,y:top-gap-height,placement:'above',maxWidth:maxX-minX};
  if(bottom+gap+height<=maxY)return {x,y:bottom+gap,placement:'below',maxWidth:maxX-minX};
  return {x,y:Math.max(minY,Math.min(maxY-height,top-gap-height)),placement:'overlap',maxWidth:maxX-minX};
}
