// One same-origin, versioned private draft path for notes and settings. No browser persistence of content/keys.
// Stores of the same key share a queue within this page; another page is protected by the backend revision.
const stores = new Map();
export function createEditDraftStore(key, {fetchImpl = (...args) => fetch(...args)} = {}) {
  if (!/^[A-Za-z0-9:._-]{1,240}$/.test(key)) throw new Error('编辑草稿标识无效');
  // An injected transport belongs to a test, not the production page's shared registry.
  const shared = arguments[1] === undefined;
  if (shared && stores.has(key)) return stores.get(key);
  let tail = Promise.resolve(), current = null;
  const url = '/api/edit-drafts/' + encodeURIComponent(key);
  async function request(method, body) {
    const text=body===undefined?null:JSON.stringify(body);
    // Small pending edits can finish across a normal refresh. Large images stay on the ordinary awaited path.
    const response = await fetchImpl(url, {method, cache:'no-store', headers:{'Content-Type':'application/json'}, ...(text===null?{}:{body:text,keepalive:new TextEncoder().encode(text).byteLength<=60*1024})});
    let result; try { result = await response.json(); } catch { result = {}; }
    if (!response.ok) { const error = new Error(typeof result.detail === 'string' ? result.detail : '编辑草稿保存失败'); error.status = response.status; throw error; }
    current = result;
    return result.value;
  }
  function serial(action) { const result = tail.then(action, action); tail = result.catch(() => {}); return result; }
  const store = {
    load: () => serial(() => request('GET')),
    write: value => { const copy = structuredClone(value); return serial(async () => { if (!current) await request('GET'); return request('PUT', {value:copy, expected_revision:current.revision}); }); },
    clear: () => serial(async () => { if (!current) await request('GET'); return request('DELETE', {expected_revision:current.revision}); }),
  };
  if (shared) stores.set(key, store);
  return store;
}
