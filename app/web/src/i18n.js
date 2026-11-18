import {useSyncExternalStore} from 'react';
import english from './locales/en.json';

const storageKey='paperdesk.ui.language';
let language='zh';
try { const saved=globalThis.localStorage?.getItem(storageKey);if(['en','zh'].includes(saved))language=saved; } catch {}
const listeners=new Set();
const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
export const getLanguage=()=>language;
export const useLanguage=()=>useSyncExternalStore(subscribe,getLanguage,()=> 'zh');
export function setLanguage(value){
  if(!['en','zh'].includes(value)||language===value)return;
  language=value;
  try{globalThis.localStorage?.setItem(storageKey,value);}catch{}
  if(globalThis.document)document.documentElement.lang=value==='zh'?'zh-CN':'en';
  for(const fn of listeners)fn();
}
if(globalThis.document)document.documentElement.lang=language==='zh'?'zh-CN':'en';

// Translate source UI copy only. Paper titles, folder names, notes, PDF text,
// translation results and other user content never pass through this function.
export function tr(message,...parameters){
  if(Array.isArray(message)&&message.raw){
    const key=message.map((part,index)=>part+(index<parameters.length?`{${index}}`:'')).join('');
    const text=language==='en'?(english[key]??key):key;
    return text.replace(/\{(\d+)\}/g,(_,i)=>String(parameters[Number(i)]??''));
  }
  const value=String(message??'');
  if(language!=='en')return value;
  const key=value.trim(),translated=english[key];
  return translated===undefined?value:value.slice(0,value.length-value.trimStart().length)+translated+value.slice(value.trimEnd().length);
}
export function localizeLabels(labels){
  return Object.defineProperties({},Object.fromEntries(Object.entries(labels).map(([key,value])=>[key,{enumerable:true,get:()=>tr(value)}])));
}
