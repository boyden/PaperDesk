// Per-paper preferences follow the current library, never a permanent deleted-ID list.
let current = null;
const prefix = /^(?:paperdesk\.reader\.(?:zoom|layout)\.)([a-f0-9]{32})$/;
export function syncPaperPreferences(storage, paperIds) {
  current = new Set(paperIds);
  const remove = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index), match = key?.match(prefix);
    if (match && !current.has(match[1])) remove.push(key);
  }
  for (const key of remove) storage.removeItem(key);
  return remove.length;
}
export function canPersistPaper(id) { return current === null || current.has(id); }

const versionKey='paperdesk.reader.preferences.version';
const checkpointKey='paperdesk.reader.preferences.checkpoint';
let queue=Promise.resolve(),epoch=0;
export const beginPaperPreferencesSync=()=>++epoch;
export function migratePaperPreferences(storage,paperIds,checkpoint,token=beginPaperPreferencesSync()){
  const run=async()=>{
    if(token!==epoch)return false;
    if(storage.getItem(versionKey)!=='3'){
      const preferences={};
      for(let i=0;i<storage.length;i++){const key=storage.key(i);if(prefix.test(key))preferences[key]=storage.getItem(key);}
      let identity=storage.getItem(checkpointKey);
      if(!identity){identity=crypto.randomUUID().replaceAll('-','');storage.setItem(checkpointKey,identity);}
      const canonical=JSON.stringify(Object.fromEntries(Object.entries(preferences).sort(([a],[b])=>a<b?-1:a>b?1:0)));
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));
      const digest=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
      const saved=await checkpoint(identity,{preferences});
      if(saved.id!==identity||saved.sha256!==digest)throw new Error('Preference recovery point verification failed');
      if(token!==epoch)return false;
      await checkpoint(identity,{verified:true});
      if(token!==epoch)return false;
      syncPaperPreferences(storage,paperIds);
      storage.setItem(versionKey,'3');storage.removeItem(checkpointKey);
    }else syncPaperPreferences(storage,paperIds);
    return true;
  };
  const result=queue.then(run,run);queue=result.catch(()=>{});return result;
}
