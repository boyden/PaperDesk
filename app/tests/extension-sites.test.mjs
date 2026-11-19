// The version-shipped site table and the permission-state reads behind the extension's site settings (PD-EXT-004).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUPS, SITES, allSites, groupSites, originPattern, permissionOf, readPermissions, searchSites, siteForHost, unlistedGrants, userSiteFor,
} from '../extension/lib/sites.js';

const names = list => list.map(site => site.id);

test('table: stable ids, exact single-host patterns, no duplicate hosts, nothing verified', () => {
  assert.equal(SITES.length, 32);
  assert.equal(new Set(SITES.map(site => site.id)).size, SITES.length);
  assert.equal(new Set(SITES.map(site => site.host)).size, SITES.length);
  const groups = new Set(GROUPS.map(group => group.id));
  for (const site of SITES) {
    assert.match(site.host, /^[a-z0-9.-]+$/, site.id);
    assert.equal(site.match, `https://${site.host}/*`);
    assert.ok(!site.match.includes('*.') && !/^https:\/\/\*/.test(site.match), 'no subdomain or all-site pattern');
    assert.ok(groups.has(site.group), site.id);
    assert.ok(site.name && site.publisher && site.maintained && site.evidence.startsWith('https://' + site.host), site.id);
    assert.equal(site.status, 'unverified', site.id + ' must stay unverified until tested in a real browser');
    assert.equal(site.userAdded, false);
  }
  assert.deepEqual(GROUPS.map(group => SITES.filter(site => site.group === group.id).length), [10, 9, 4, 2, 7]);
});

test('search finds sites by name, publisher, domain and conference acronym; conferences add no per-year entries', () => {
  const sites = allSites();
  assert.deepEqual(names(searchSites(sites, 'nature')), ['nature', 'springerlink'], 'name and publisher both match');
  assert.ok(names(searchSites(sites, 'elsevier')).includes('sciencedirect'));
  assert.deepEqual(names(searchSites(sites, 'ARXIV.org')), ['arxiv']);
  assert.deepEqual(names(searchSites(sites, 'https://openreview.net/forum?id=x')), ['openreview']);
  assert.deepEqual(names(searchSites(sites, 'cvpr')).sort(), ['cvf', 'ieee']);
  assert.deepEqual(names(searchSites(sites, 'ICLR')), ['openreview']);
  assert.deepEqual(names(searchSites(sites, 'miccai')), ['springerlink']);
  assert.deepEqual(names(searchSites(sites, 'EMNLP')), ['aclanthology']);
  assert.deepEqual(names(searchSites(sites, 'neurips')).sort(), ['neurips', 'openreview']);
  assert.deepEqual(names(searchSites(sites, 'icml')), ['pmlr']);
  assert.deepEqual(searchSites(sites, 'no-such-site-zzz'), []);
  assert.equal(searchSites(sites, '  ').length, sites.length);
  for (const site of SITES) assert.ok(site.aliases.every(alias => !/\d{4}/.test(alias)), 'no year in ' + site.id);
});

test('grouping keeps table order and skips empty groups', () => {
  const all = groupSites(allSites());
  assert.deepEqual(all.map(entry => entry.group.id), GROUPS.map(group => group.id));
  const found = groupSites(searchSites(allSites(), 'pmc'));
  assert.deepEqual(found.map(entry => [entry.group.id, names(entry.sites)]), [['repository', ['pmc']]]);
});

test('user-added sites are HTTPS only, deduplicated against the table, and survive a table change as plain data', () => {
  assert.equal(userSiteFor('http://plain.example/'), null);
  assert.equal(userSiteFor('chrome://extensions'), null);
  const mine = userSiteFor('https://Papers.Example.org/a/b?x=1');
  assert.deepEqual([mine.host, mine.match, mine.userAdded, mine.status, mine.group], ['papers.example.org', 'https://papers.example.org/*', true, 'unverified', 'user']);
  const stored = [{host: 'papers.example.org', added: 1}, {host: 'papers.example.org', added: 2}, {host: 'arxiv.org', added: 3}, {host: 'bad host'}, null];
  const merged = allSites(stored);
  assert.equal(merged.length, SITES.length + 1, 'duplicates and hosts the table already ships are shown once');
  assert.equal(merged.at(-1).userAdded, true);
  assert.equal(merged.find(site => site.host === 'arxiv.org').userAdded, false);
  assert.equal(siteForHost('ARXIV.ORG').id, 'arxiv');
  assert.equal(siteForHost('papers.example.org'), null);
  assert.equal(originPattern('x.org'), 'https://x.org/*');
});

test('permission state is read from the browser on every call and never requests', async () => {
  const granted = new Set(['https://arxiv.org/*']);
  const calls = [];
  const permissions = {
    async contains({origins}) { calls.push(['contains', ...origins]); return origins.every(origin => granted.has(origin)); },
    async request() { throw new Error('reading state must not request'); },
    async remove() { throw new Error('reading state must not remove'); },
  };
  const sites = allSites([{host: 'papers.example.org', added: 1}]);
  let states = await readPermissions(permissions, sites);
  assert.equal(states.arxiv, 'allowed');
  assert.equal(states.nature, 'denied');
  assert.equal(states['user:papers.example.org'], 'denied');
  assert.equal(Object.keys(states).length, sites.length);
  granted.delete('https://arxiv.org/*');           // revoked outside the extension, then settings reopened
  granted.add('https://www.nature.com/*');
  states = await readPermissions(permissions, sites);
  assert.deepEqual([states.arxiv, states.nature], ['denied', 'allowed']);
  assert.ok(calls.every(call => call[0] === 'contains' && call.length === 2), 'one origin per call, never a broad pattern');
  assert.equal(await permissionOf({contains: async () => { throw new Error('nope'); }}, sites[0]), 'restricted');
});

test('grants that the table and user list do not cover are listed so they can be removed; loopback is not', () => {
  const sites = allSites();
  const origins = ['http://127.0.0.1/*', 'http://localhost/*', 'https://arxiv.org/*', 'https://old.example.net/*', 'https://*/*', 'http://*/*'];
  const extra = unlistedGrants(origins, sites);
  assert.deepEqual(extra.map(site => site.match), ['https://old.example.net/*', 'https://*/*', 'http://*/*']);
  assert.deepEqual(extra.map(site => site.name), ['old.example.net', '所有 HTTPS 站点', '所有 HTTP 站点']);
  assert.ok(extra.every(site => site.group === 'other'));
});
