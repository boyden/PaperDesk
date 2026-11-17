export function pdfWordStyle(word,pageWidth,pageHeight,rotation=0){
  const angle=((rotation%360)+360)%360,odd=angle===90||angle===270;
  const displayWidth=word.w*pageWidth,displayHeight=word.h*pageHeight;
  return {
    left:`${(word.x+((angle===90||angle===180)?word.w:0))*100}%`,
    top:`${(word.y+((angle===180||angle===270)?word.h:0))*100}%`,
    width:odd?displayHeight:displayWidth,
    height:odd?displayWidth:displayHeight,
    fontSize:(odd?displayWidth:displayHeight)*.76,
    transform:angle?`rotate(${angle}deg)`:undefined,
    transformOrigin:'0 0',
  };
}

// Range rectangles reflect the browser's selection font, whose metrics can
// differ slightly from an embedded PDF font. Keep saved geometry in the real
// source word's displayed bounding box, including on rotated pages.
export function clippedWordRect(rect,wordBounds,pageBounds){
  const left=Math.max(rect.left,wordBounds.left,pageBounds.left);
  const top=Math.max(rect.top,wordBounds.top,pageBounds.top);
  const right=Math.min(rect.right,wordBounds.right,pageBounds.right);
  const bottom=Math.min(rect.bottom,wordBounds.bottom,pageBounds.bottom);
  return right>left&&bottom>top?[Math.max(0,(left-pageBounds.left)/pageBounds.width),Math.max(0,(top-pageBounds.top)/pageBounds.height),(right-left)/pageBounds.width,(bottom-top)/pageBounds.height]:null;
}
