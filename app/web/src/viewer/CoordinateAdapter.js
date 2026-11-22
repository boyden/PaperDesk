/**
 * PaperDesk persists normalized coordinates in the PDF's native, rotated visible
 * page (CropBox). They are not raw PDF points. PageViewport owns CropBox,
 * UserUnit and bottom-left/top-left conversion; never apply those twice.
 */
const clamp01 = value => Math.max(0, Math.min(1, value));
export function pageNumberToIndex(page) {
  if (!Number.isInteger(page) || page < 1) throw new RangeError('Expected a 1-based page number');
  return page - 1;
}
export function pageIndexToNumber(index) {
  if (!Number.isInteger(index) || index < 0) throw new RangeError('Expected a 0-based page index');
  return index + 1;
}
export const indexToPageNumber = pageIndexToNumber;
export function pageContentBounds(pageElement) {
  const canvas = pageElement.querySelector(':scope > .canvasWrapper');
  if (canvas) return canvas.getBoundingClientRect();
  const bounds = pageElement.getBoundingClientRect();
  const left = bounds.left + pageElement.clientLeft, top = bounds.top + pageElement.clientTop;
  return {left, top, width:pageElement.clientWidth, height:pageElement.clientHeight,
    right:left + pageElement.clientWidth, bottom:top + pageElement.clientHeight};
}
export function clientPointToNormalized(point, bounds, clamp = true) {
  const [x,y] = [(point[0]-bounds.left)/bounds.width, (point[1]-bounds.top)/bounds.height];
  return clamp ? [clamp01(x),clamp01(y)] : [x,y];
}
export function clientRectToNormalized(rect, bounds) {
  if (!(bounds.width > 0 && bounds.height > 0)) return null;
  const x = Math.max(rect.left,bounds.left), y = Math.max(rect.top,bounds.top);
  const right = Math.min(rect.right ?? rect.left+rect.width,bounds.left+bounds.width);
  const bottom = Math.min(rect.bottom ?? rect.top+rect.height,bounds.top+bounds.height);
  if (!(right > x && bottom > y)) return null;
  return [(x-bounds.left)/bounds.width,(y-bounds.top)/bounds.height,
    (right-x)/bounds.width,(bottom-y)/bounds.height];
}
export function normalizedRectStyle(rect) {
  return {left:`${rect[0]*100}%`,top:`${rect[1]*100}%`,width:`${rect[2]*100}%`,height:`${rect[3]*100}%`};
}
/* Reader view rotation (PD-RDR-004) is a temporary whole-view turn added on top
 * of each page's own /Rotate. Stored coordinates never include it: within a
 * page's unit square the view turn is a pure clockwise rotation, so these
 * helpers convert between stored and on-screen normalized points without the
 * PDF.js page object. The controller marks its scroll container with
 * data-view-rotation; DOM-only consumers read it from there. */
export function normalizeViewRotation(value) {
  const turns = Math.round(Number(value) / 90);
  return Number.isFinite(turns) ? ((turns % 4) + 4) % 4 * 90 : 0;
}
export function viewRotationOf(element) {
  return normalizeViewRotation(element?.closest?.('[data-view-rotation]')?.dataset?.viewRotation || 0);
}
export function rotateNormalizedPoint([x,y], rotation) {
  switch (normalizeViewRotation(rotation)) {
    case 90: return [1-y,x];
    case 180: return [1-x,1-y];
    case 270: return [y,1-x];
    default: return [x,y];
  }
}
export const storedPointToView = (point, rotation) => rotateNormalizedPoint(point, rotation);
export const viewPointToStored = (point, rotation) => rotateNormalizedPoint(point, 360 - normalizeViewRotation(rotation));
export const storedRectToView = (rect, rotation) => transformRect(rect, p => storedPointToView(p, rotation));
export const viewRectToStored = (rect, rotation) => transformRect(rect, p => viewPointToStored(p, rotation));
/** Screen rectangle of a stored rect on a rendered page element (selection card/toolbar anchors). */
export function storedRectToPageClient(rect, pageElement) {
  const bounds = pageContentBounds(pageElement), [x,y,w,h] = storedRectToView(rect, viewRotationOf(pageElement));
  return {left:bounds.left+x*bounds.width, top:bounds.top+y*bounds.height, right:bounds.left+(x+w)*bounds.width, bottom:bounds.top+(y+h)*bounds.height};
}
/** Vertical on-screen page fraction for a jump. `x` absent means a page-level jump: page top, except that a 180° view
 * still mirrors a known stored offset. */
export function viewFractionForJump({fraction = 0, x}, rotation) {
  const turn = normalizeViewRotation(rotation);
  if (!turn) return fraction;
  if (Number.isFinite(x)) return storedPointToView([x, fraction], turn)[1];
  return turn === 180 && fraction > 0 ? 1 - fraction : 0;
}
function transformRect(rect, transform) {
  const [x,y,w,h] = rect;
  const points = [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(transform);
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),top=Math.min(...ys);
  return [left,top,Math.max(...xs)-left,Math.max(...ys)-top];
}
export class CoordinateAdapter {
  constructor({nativeViewport,viewport}) {
    this.nativeViewport=nativeViewport; this.viewport=viewport;
  }
  static forPageView(pageView) {
    if (!pageView?.pdfPage || !pageView.viewport) return null;
    return new CoordinateAdapter({nativeViewport:pageView.pdfPage.getViewport({scale:1,rotation:pageView.pdfPage.rotate}),viewport:pageView.viewport});
  }
  storedPointToPdf([x,y]) {
    const v=this.nativeViewport; return v.convertToPdfPoint(x*v.width,y*v.height);
  }
  pdfPointToStored([x,y]) {
    const v=this.nativeViewport,p=v.convertToViewportPoint(x,y); return [p[0]/v.width,p[1]/v.height];
  }
  storedPointToViewport(point) { return this.viewport.convertToViewportPoint(...this.storedPointToPdf(point)); }
  viewportPointToStored(point) { return this.pdfPointToStored(this.viewport.convertToPdfPoint(...point)); }
  storedPointToDisplay(point) {
    const p=this.storedPointToViewport(point);return [p[0]/this.viewport.width,p[1]/this.viewport.height];
  }
  displayPointToStored(point) { return this.viewportPointToStored([point[0]*this.viewport.width,point[1]*this.viewport.height]); }
  storedRectToDisplay(rect) { return transformRect(rect,p=>this.storedPointToDisplay(p)); }
  displayRectToStored(rect) { return transformRect(rect,p=>this.displayPointToStored(p)); }
  clientPointToStored(point,bounds) { return this.displayPointToStored(clientPointToNormalized(point,bounds)); }
  clientRectToStored(rect,bounds) {
    const normalized=clientRectToNormalized(rect,bounds);return normalized?this.displayRectToStored(normalized):null;
  }
  storedRectToClient(rect,bounds) {
    const [x,y,w,h]=this.storedRectToDisplay(rect);
    return {left:bounds.left+x*bounds.width,top:bounds.top+y*bounds.height,width:w*bounds.width,height:h*bounds.height};
  }
}
/** Return page-local views; do not rewrite legacy notes or their segment data. */
export function notesForPage(notes,page) {
  return notes.flatMap(note => {
    const parts=note.segments?.length?note.segments:[{page:note.page,rects:note.rects}];
    const matches=parts.filter(part=>Number(part.page)===page);
    return matches.length?[{...note,rects:matches.flatMap(part=>part.rects||[]),geometry:Number(note.page)===page?note.geometry:undefined}]:[];
  });
}
