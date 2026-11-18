// Every open fetches one paper so the server owns the clock and opening policy.
// A warm library cache is never authoritative for a 30-day boundary.
export function routeMetadata(route,request){
  if(route.kind!=='paper')return null;
  const suffix=Number.isSafeInteger(route.page)&&route.page>0?'?page='+route.page:'';
  return request('/papers/'+encodeURIComponent(route.id)+suffix);
}
