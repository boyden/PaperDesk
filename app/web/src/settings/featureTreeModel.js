// PD-QLT-005: navigation is a view over the authoritative document, never a second status store.
export const FEATURE_TREE_PATH='/feature-tree';
export const featureTreePath=id=>FEATURE_TREE_PATH+'?node='+encodeURIComponent(id);
export const readFeatureNode=location=>new URLSearchParams(location.search).get('node')??'ROOT';

export function featureTreeIndex(data){
  if(!data||data.root_id!=='ROOT'||!Array.isArray(data.nodes))throw new Error('invalid feature tree');
  const index=new Map();
  for(const node of data.nodes){
    if(!node||typeof node.id!=='string'||typeof node.name!=='string'||!Array.isArray(node.children)||index.has(node.id))throw new Error('invalid feature tree');
    index.set(node.id,node);
  }
  if(!index.has(data.root_id))throw new Error('invalid feature tree');
  for(const node of index.values()){
    if(node.id===data.root_id?node.parent_id!==null:!index.has(node.parent_id))throw new Error('invalid feature tree');
    if(node.children.some(id=>!index.has(id)||index.get(id).parent_id!==node.id))throw new Error('invalid feature tree');
    const seen=new Set([node.id]);let current=node;
    while(current.parent_id!==null){
      if(seen.has(current.parent_id))throw new Error('invalid feature tree');
      seen.add(current.parent_id);current=index.get(current.parent_id);
    }
  }
  return index;
}

/** Exactly the current node, its children and grandchildren; no inferred status or deeper descendants. */
export function featureTreeView(index,id){
  const current=index.get(id);if(!current)return null;
  const ancestors=[];let parent=current.parent_id;
  while(parent!==null){const node=index.get(parent);ancestors.unshift(node);parent=node.parent_id;}
  return {current,ancestors,branches:current.children.map(child=>{
    const node=index.get(child);return {node,children:node.children.map(id=>index.get(id))};
  })};
}

/** Only this local, read-only resource is requested. No settings, library or test actions are needed. */
export async function readFeatureTree({signal,request=globalThis.fetch}={}){
  const response=await request('/api/feature-tree',{method:'GET',cache:'no-store',signal});
  if(!response.ok)throw new Error('feature tree read failed');
  const data=await response.json();featureTreeIndex(data);return data;
}
