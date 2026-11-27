// Native fullscreen only paints descendants of its active root. All reader floating
// controls use this one destination rather than trying to out-stack that top layer.
export function readerPortalHost(doc=typeof document==='undefined'?null:document){
  return doc?.fullscreenElement||doc?.body||null;
}
