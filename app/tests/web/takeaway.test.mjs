import test from 'node:test';
import assert from 'node:assert/strict';
import {TAKEAWAY_LIMIT,takeawayLength,takeawayValid,takeawayFirstLine} from '../../web/src/shared/takeaway.js';

test('reading takeaway counts Unicode code points without cutting pasted content', () => {
  const limit='🧬'.repeat(TAKEAWAY_LIMIT),over=limit+'多';
  assert.equal(takeawayLength(limit),1000);
  assert.equal(limit.length,2000,'astral characters use two UTF-16 units');
  assert.equal(takeawayValid(limit),true);
  assert.equal(takeawayValid(over),false);
  assert.equal(takeawayLength(over),1001,'validation preserves the entire over-limit draft');
});

test('compact takeaway uses only the first line while the original remains complete', () => {
  const value='为什么读它\n结论与限制\n下一步';
  assert.equal(takeawayFirstLine(value),'为什么读它');
  assert.equal(takeawayFirstLine('one\r\ntwo'),'one');
  assert.equal(value,'为什么读它\n结论与限制\n下一步');
  assert.equal(takeawayValid(''),true);
});
