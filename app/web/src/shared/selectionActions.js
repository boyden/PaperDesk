import {sameSelectionSegment,selectionRangeKey,uncoveredSelectionParts} from './selectionRanges.js';

export function isLongSelection(text=''){
  const value=String(text).trim();
  if(!value)return false;
  return value.split(/\s+/u).length>8||Array.from(value).length>200||(value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length>=24;
}

export function mergeSelection(previous,segments,append=false){
  const unique=append&&previous?[...previous.segments]:[];
  for(const segment of segments){
    for(const part of uncoveredSelectionParts(segment,unique)){
      if(!unique.some(item=>sameSelectionSegment(item,part)))unique.push(part);
    }
  }
  if(!unique.length)return null;
  const key=JSON.stringify(unique.map(segment=>[segment,selectionRangeKey(segment)]));
  if(previous?.key===key&&previous.segments.length===unique.length&&unique.every((segment,index)=>sameSelectionSegment(segment,previous.segments[index])))return previous;
  return {...unique[0],segments:unique,quote:unique.map(value=>value.quote).join('\n\n'),key};
}

// PD-SEL-006 / PD-STC-002: the toolbar's one "look up or translate" entry
// classifies locally, with no network or AI. Returns 'dictionary', 'translate'
// or null for an empty selection. Cross-page and appended segments are judged
// as one text (line breaks are only layout). Order:
// 1. PD-STC-001 long selection (>8 words, >200 code points, >=24 CJK) -> translate.
// 2. CJK sentence punctuation (。！？) with at least 4 CJK characters -> translate.
// 3. A sentence boundary inside the text (". Next" after a non-abbreviation) -> translate.
// 4. Ends with . ! ? (closing quotes/brackets allowed) and has 2+ words, the last
//    not an abbreviation such as "et al." or "e.g." -> translate.
// 5. Anything else non-empty (single word, phrase, unpunctuated or ambiguous
//    text) -> dictionary. The result card lets the user switch modes.
const CLOSERS=/["'”’»)\]）】」』]+$/u;
const ABBREVIATIONS=new Set(['al','e.g','i.e','etc','vs','cf','fig','figs','eq','eqs','ref','refs','sec','no','nos','approx','dr','mr','mrs','ms','prof','st','vol','pp','ch','resp','viz','ca','ed','eds','jr','sr','inc','ltd','co']);
function abbreviation(word){
  const value=word.replace(CLOSERS,'').replace(/\.$/u,'').toLowerCase();
  return ABBREVIATIONS.has(value)||/^(?:\p{L}\.)+\p{L}$/u.test(value)||/^\p{L}$/u.test(value);
}
const endsSentence=word=>/[.!?…]$/u.test(word.replace(CLOSERS,''))&&!abbreviation(word);
export function selectionIntent(text=''){
  const value=String(text).replace(/\s+/gu,' ').trim();
  if(!/[\p{L}\p{N}]/u.test(value))return null;
  if(isLongSelection(value))return 'translate';
  if(/[。！？]/u.test(value)&&(value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)||[]).length>=4)return 'translate';
  const words=value.split(' ');
  for(let i=0;i<words.length-1;i++)if(endsSentence(words[i])&&/^["'“‘(\[]?[\p{Lu}\p{N}]/u.test(words[i+1]))return 'translate';
  if(words.length>1&&endsSentence(words[words.length-1]))return 'translate';
  return 'dictionary';
}
