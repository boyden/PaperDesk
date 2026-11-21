import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const require = createRequire(new URL('../../package.json', import.meta.url));
const extensionDir = new URL('../../extension/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', extensionDir), 'utf8'));
const built = await build({entryPoints: [fileURLToPath(new URL('../../web/src/settings/ExtensionSettings.jsx', import.meta.url))], bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', loader: {'.css': 'empty'}, logLevel: 'silent'});
const module = {exports: {}};
Function('require', 'module', 'exports', built.outputFiles[0].text)(name => name === 'react' ? React : require(name), module, module.exports);
const {createExtensionAdminClient, PERMISSION_PURPOSES, extensionId} = module.exports;
const response = (body, status = 200) => ({ok: status < 400, status, json: async () => body});

test('manifest asks only for the documented permissions and no blanket install-time site access', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage', 'webRequest', 'downloads', 'scripting', 'alarms', 'activeTab', 'declarativeNetRequestWithHostAccess']);
  assert.deepEqual(manifest.host_permissions, ['http://127.0.0.1/*', 'http://localhost/*']);
  assert.deepEqual(manifest.optional_host_permissions, ['http://*/*', 'https://*/*']);
  assert.equal('content_scripts' in manifest, false);
  assert.equal('key' in manifest || 'update_url' in manifest || 'externally_connectable' in manifest || 'web_accessible_resources' in manifest, false);
  for (const name of manifest.permissions) assert.ok(PERMISSION_PURPOSES[name], 'settings explain ' + name);
  for (const icon of Object.values(manifest.icons)) assert.ok(existsSync(new URL(icon, extensionDir)), icon);
  assert.ok(existsSync(new URL(manifest.background.service_worker, extensionDir)));
  assert.ok(existsSync(new URL(manifest.action.default_popup, extensionDir)));
});

test('extension source carries its own name and no third-party branding or remote code', () => {
  const files = [];
  const walk = dir => { for (const entry of readdirSync(dir, {withFileTypes: true})) entry.isDirectory() ? walk(new URL(entry.name + '/', dir)) : files.push(new URL(entry.name, dir)); };
  walk(extensionDir);
  for (const file of files.filter(f => /\.(js|json|html|css)$/.test(f.pathname))) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /readpaper/i, file.pathname);
    assert.doesNotMatch(text, /<script[^>]+src=["']https?:/i, file.pathname);
    assert.doesNotMatch(text, /\beval\(|new Function\(/, file.pathname);
  }
  assert.match(manifest.name, /PaperDesk/);
});

test('settings admin client opens its session explicitly and sends CSRF on every call', async () => {
  const calls = [];
  const client = createExtensionAdminClient(async (path, options) => { calls.push([path, options]); return response(path.endsWith('browser-session') ? {csrf: 'memory-only'} : {connections: []}); });
  await assert.rejects(client.request('/admin'), /会话/);
  assert.deepEqual(calls, []);
  await client.initialize();
  await client.request('/admin');
  await client.request('/pairing-code', {method: 'POST', body: {}});
  assert.deepEqual(calls.map(([path]) => path), ['/api/extension/browser-session', '/api/extension/admin', '/api/extension/pairing-code']);
  for (const [, options] of calls.slice(1)) {
    assert.equal(options.headers['X-PaperDesk-CSRF'], 'memory-only');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers.Authorization, undefined);
  }
});

test('server error text is shown only when known; other details never reach the page', async () => {
  let detail = '扩展连接已在其他入口修改，请重新载入', status = 409, ready = false;
  const client = createExtensionAdminClient(async () => ready ? response({detail}, status) : response({csrf: 'c'}));
  await client.initialize();
  ready = true;
  await assert.rejects(client.request('/connections/x/revoke', {method: 'POST', body: {expected_revision: 'r'}}), /其他入口修改/);
  detail = 'Bearer SYNTHETIC_SECRET_VALUE';
  status = 500;
  await assert.rejects(client.request('/admin'), error => !error.message.includes('SYNTHETIC'));
  assert.equal(extensionId('chrome-extension://' + 'a'.repeat(32)), 'a'.repeat(32));
});

test('install steps describe the current site grant: one "允许常用站点" step plus "添加当前站点"', () => {
  const page = readFileSync(new URL('../../web/src/settings/ExtensionSettings.jsx', import.meta.url), 'utf8');
  const popup = readFileSync(new URL('popup.js', extensionDir), 'utf8');
  for (const label of ['允许常用站点', '添加当前站点']) {
    assert.ok(page.includes('“' + label + '”'), 'settings names ' + label);
    assert.ok(popup.includes("t('" + label + "')"), 'extension has ' + label);
  }
  assert.doesNotMatch(page, /逐个允许/);
});
