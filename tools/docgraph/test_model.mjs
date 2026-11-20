import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveDocuments, filterDocuments, sortDocuments, paginate, filterBroken, statusCount, toCsv} from './model.js';

const data = {
  roles: {product: {label: '产品经理'}, engineering: {label: '开发工程师'}},
  nodes: [
    {id: 'docs/README.md', title: '索引', label: '索引', code: '', role: 'engineering', kind: 'index', bytes: 10, modified: 3, gitStatus: '', isUntracked: false, sessionNew: false},
    {id: 'docs/product/a.md', title: '需求 A', label: 'A', code: 'PM-001', role: 'product', kind: 'record', bytes: 10, modified: 1, gitStatus: ' M', isUntracked: false, sessionNew: true},
    {id: 'docs/engineering/b.md', title: '记录 B', label: 'B', code: 'ENG-002', role: 'engineering', kind: 'record', bytes: 10, modified: 2, gitStatus: '??', isUntracked: true, sessionNew: false},
  ],
  edges: [
    {source: 'docs/README.md', target: 'docs/product/a.md', types: ['link']},
    {source: 'docs/engineering/b.md', target: 'docs/product/a.md', types: ['mention']},
  ],
  brokenLinks: [{source: 'docs/product/a.md', target: 'missing.md', reason: '目标不存在'}],
};

test('derived facts: links only by default, mentions on request, broken and git status', () => {
  const {nodes} = deriveDocuments(data);
  const a = nodes.get('docs/product/a.md'), b = nodes.get('docs/engineering/b.md');
  assert.equal(a.incoming, 1); assert.equal(a.indexOnly, true); assert.equal(a.brokenCount, 1); assert.equal(a.git, '有修改');
  assert.equal(b.isolated, true); assert.equal(b.untracked, true); assert.equal(b.git, '未纳入');
  const withMentions = deriveDocuments(data, {mentions: true}).nodes;
  assert.equal(withMentions.get('docs/product/a.md').incoming, 2); assert.equal(withMentions.get('docs/product/a.md').indexOnly, false);
  assert.deepEqual([...a.crossRoles], ['engineering']);
});

test('filter, status counts, sort and paging', () => {
  const docs = [...deriveDocuments(data).nodes.values()];
  assert.deepEqual(filterDocuments(docs, {query: 'eng-002'}).map(d => d.id), ['docs/engineering/b.md']);
  assert.deepEqual(filterDocuments(docs, {role: 'product'}).map(d => d.code), ['PM-001']);
  assert.deepEqual(filterDocuments(docs, {status: 'modified'}).map(d => d.code), ['PM-001']);
  assert.equal(statusCount(docs, 'unreferenced'), 2); assert.equal(statusCount(docs, 'broken'), 1); assert.equal(statusCount(docs, 'sessionNew'), 1);
  assert.deepEqual(sortDocuments(docs, {key: 'modified', direction: 'desc'}).map(d => d.modified), [3, 2, 1]);
  assert.deepEqual(sortDocuments(docs, {key: 'code', direction: 'asc'}).map(d => d.code), ['ENG-002', 'PM-001', '']);
  assert.deepEqual(sortDocuments(docs, {key: 'role', direction: 'asc'}, data.roles).map(d => d.role)[0], 'product');
  const page = paginate([1, 2, 3, 4, 5], 9, 2);
  assert.deepEqual(page, {rows: [5], page: 3, pages: 3, total: 5, from: 5, to: 5});
  assert.deepEqual(paginate([], 1, 25), {rows: [], page: 1, pages: 1, total: 0, from: 0, to: 0});
});

test('broken links filter and CSV escaping', () => {
  const {nodes} = deriveDocuments(data);
  assert.equal(filterBroken(data.brokenLinks, nodes, {role: 'engineering'}).length, 0);
  assert.equal(filterBroken(data.brokenLinks, nodes, {query: 'PM-001', reason: '目标不存在'}).length, 1);
  assert.equal(toCsv(['a', 'b'], [['x,y', 'say "hi"']]), '﻿a,b\n"x,y","say ""hi"""');
});
