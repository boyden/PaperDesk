// Catalog navigation and pinning reference current catalog identities, never indices.
export function figureContext(figure,figures,collection=figures){
  if(!figure?.id)return {snapshot:figure,ids:[]};
  return {id:figure.id,ids:collection.map(item=>item.id).filter(Boolean)};
}
export function resolveFigureContext(context,figures){
  if(!context)return {figure:null,items:[],index:-1};
  if(context.snapshot)return {figure:context.snapshot,items:[],index:-1};
  const byId=new Map(figures.map(item=>[item.id,item]));
  const items=context.ids.map(id=>byId.get(id)).filter(Boolean);
  return {figure:byId.get(context.id)||null,items,index:items.findIndex(item=>item.id===context.id)};
}
