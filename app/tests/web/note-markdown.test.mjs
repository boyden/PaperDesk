import test from 'node:test';
import assert from 'node:assert/strict';
import {formatNoteMarkdown,markdownShortcut} from '../../web/src/notes/noteMarkdown.js';

test('inline formats preserve the selected Unicode text and surrounding Markdown',()=>{
  const text='Before 研究🧠 after',start=7,end=text.indexOf(' after');
  for(const [action,mark] of [['bold','**'],['italic','*'],['inline-code','`'],['formula','$']]){
    const value=formatNoteMarkdown(text,start,end,action);
    assert.equal(value.text,`Before ${mark}研究🧠${mark} after`);
    assert.equal(value.text.slice(value.start,value.end),'研究🧠');
  }
});
test('empty selections insert structures and leave the caret at their editable location',()=>{
  const expected={bold:['****',2],italic:['**',1],list:['- ',2],heading:['## ',3],quote:['> ',2],code:['```\n\n```',4],table:['|  |  |\n| --- | --- |\n|  |  |',2],formula:['$$',1]};
  for(const [action,[text,start]] of Object.entries(expected))assert.deepEqual(formatNoteMarkdown('',0,0,action),{text,start,end:start});
});
test('line formatting applies to complete selected lines, toggles off, and does not consume the next line',()=>{
  const source='one\ntwo\nthree';
  const list=formatNoteMarkdown(source,1,8,'list');assert.equal(list.text,'- one\n- two\nthree');
  assert.equal(list.text.slice(list.start,list.end),'- one\n- two');
  assert.equal(formatNoteMarkdown(list.text,list.start,list.end,'list').text,source);
  assert.deepEqual(formatNoteMarkdown('one',1,1,'heading'),{text:'## one',start:4,end:4});
  assert.deepEqual(formatNoteMarkdown('## one',0,0,'heading'),{text:'one',start:0,end:0});
  assert.equal(formatNoteMarkdown('\nend',0,0,'quote').text,'> \nend');
});
test('block insertion separates surrounding paragraphs and selects original code, including fence characters',()=>{
  const value=formatNoteMarkdown('before x```y after',7,12,'code');
  assert.equal(value.text,'before \n````\nx```y\n````\n after');
  assert.equal(value.text.slice(value.start,value.end),'x```y');
  const table=formatNoteMarkdown('before cell after',7,11,'table');
  assert.equal(table.text.slice(table.start,table.end),'cell');
  assert.match(table.text,/\n\| cell \|  \|\n/);
});
test('link cancellation is a zero-change result and only confirmation inserts escaped safe Markdown',()=>{
  const source='A term B';assert.deepEqual(formatNoteMarkdown(source,2,6,'link'),{text:source,start:2,end:6});
  const value=formatNoteMarkdown(source,2,6,'link',{label:'word [x]',url:'https://example.test/a (b)'});
  assert.equal(value.text,'A [word \\[x\\]](https://example.test/a%20%28b%29) B');
  assert.throws(()=>formatNoteMarkdown(source,2,6,'link',{label:'word',url:'javascript:alert(1)'}),/链接/);
  assert.throws(()=>formatNoteMarkdown(source,2,6,'link',{label:'word',url:''}),/链接/);
});
test('format shortcuts accept only one intentional editor key, leaving save, undo, typing and IME alone',()=>{
  assert.equal(markdownShortcut({key:'B',ctrlKey:true}),'bold');assert.equal(markdownShortcut({key:'i',metaKey:true}),'italic');assert.equal(markdownShortcut({key:'k',ctrlKey:true}),'link');
  for(const event of [{key:'b'},{key:'s',metaKey:true},{key:'z',ctrlKey:true},{key:'b',ctrlKey:true,shiftKey:true},{key:'b',metaKey:true,isComposing:true},{key:'b',ctrlKey:true,repeat:true},{key:'i',ctrlKey:true,defaultPrevented:true}])assert.equal(markdownShortcut(event),null);
});
