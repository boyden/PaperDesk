// Insertion-position math for papers dragged inside the sidebar lists (PD-FLD-007). Pure: no I/O.
// `order` is the target list as shown (ids); `moved` the frozen dragged ids.

// Pointer in the upper half of a row means before it, lower half after it.
export function dropHalf(rect,clientY){return clientY<rect.top+rect.height/2?'before':'after';}

// The frozen selection keeps the source list's relative order; ids the source does not show
// (other pages) follow in stable id order.
export function orderedMovedIds(ids,sourceOrder=[]){
  const rank=new Map(sourceOrder.map((id,index)=>[id,index])),unique=[...new Set(ids)];
  return [...unique.filter(id=>rank.has(id)).sort((a,b)=>rank.get(a)-rank.get(b)),...unique.filter(id=>!rank.has(id)).sort()];
}

// True when every dragged paper is already in the target list: only the order changes, memberships do not.
export const isReorder=(moved,order)=>moved.length>0&&moved.every(id=>order.includes(id));

// where: {rowId,half} over a paper row; {edge:'start'|'end'} for the explicit first/last zones; {edge:'empty'} for an empty list.
export function insertionPlan({order,moved,where}){
  if(!moved.length)return {valid:false,reason:'nothing'};
  const set=new Set(moved),rest=order.filter(id=>!set.has(id));
  let index;
  if(where.edge==='start'||where.edge==='empty')index=0;
  else if(where.edge==='end')index=rest.length;
  else{
    const position=order.indexOf(where.rowId);
    if(position<0)return {valid:false,reason:'missing'};
    index=order.slice(0,position).filter(id=>!set.has(id)).length+(where.half==='after'&&!set.has(where.rowId)?1:0);
  }
  const reorder=isReorder(moved,order),placed=reorder?order.filter(id=>set.has(id)):[...moved];
  const result=[...rest.slice(0,index),...placed,...rest.slice(index)];
  return {valid:true,reorder,beforeId:rest[index]??null,index,result,noop:reorder&&result.every((id,i)=>id===order[i])};
}

// The single green line: before the row that will follow the dropped papers, else after the last row.
export function insertionLine(order,plan){
  if(!plan.valid||plan.noop)return null;
  if(plan.beforeId!==null)return {rowId:plan.beforeId,side:'before'};
  return order.length?{rowId:order[order.length-1],side:'after'}:{rowId:null,side:'empty'};
}
