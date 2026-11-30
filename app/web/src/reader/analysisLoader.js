// Architecture 06 D1: figure and reference analysis is never on the PDF opening path.
// It starts after the target page is shown (browser idle), or immediately when the
// reader actually needs it (panel open, pinned figure restored, figure/citation clicked).
// D4: the server answers 202 while its analysis process works; the reader polls with
// back-off and stops when it leaves the paper.
export const ANALYSIS_KINDS = ['figures', 'references'];
export const POLL_DELAYS = [1000, 2000, 4000, 5000];

export function immediateAnalysisKinds({tab, sideOpen, pinnedFigureId}) {
  const kinds = new Set();
  if (sideOpen && tab === 'figures') kinds.add('figures');
  if (sideOpen && tab === 'references') kinds.add('references');
  if (pinnedFigureId) kinds.add('figures');
  return [...kinds];
}

export function scheduleWhenIdle(run, {timeout = 2000, idle = globalThis.requestIdleCallback, cancelIdle = globalThis.cancelIdleCallback} = {}) {
  if (typeof idle === 'function') {
    const handle = idle(run, {timeout});
    return () => cancelIdle?.(handle);
  }
  const handle = setTimeout(run, 200);
  return () => clearTimeout(handle);
}

function abortError() {
  const error = new Error('Analysis polling stopped');
  error.name = 'AbortError';
  return error;
}

export function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    function stop() { clearTimeout(timer); reject(abortError()); }
    signal?.addEventListener('abort', stop, {once: true});
  });
}

// Poll one analysis endpoint until it is complete. A failed analysis rejects with
// `analysisFailed` and the server's `retryable` flag; it is not retried automatically.
export async function pollAnalysis({request, signal, onProgress = () => {}, sleep = pause, delays = POLL_DELAYS}) {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw abortError();
    const body = await request();
    if (body.status === 'complete') return body;
    if (body.status === 'failed') {
      const error = new Error(body.error || 'Analysis failed');
      error.analysisFailed = true;
      error.retryable = !!body.retryable;
      throw error;
    }
    onProgress(body);
    await sleep(delays[Math.min(attempt, delays.length - 1)], signal);
  }
}

export function createAnalysisLoader({loaders, prioritize = async () => {}, onError = () => {}, schedule = scheduleWhenIdle}) {
  const pending = new Map(), loaded = new Set(), controller = new AbortController();
  let scheduled = false, cancel = null;
  const disposed = () => controller.signal.aborted;
  function start(kind, ready) {
    const entry = {promise: null, settled: false};
    const promise = ready.then(() => loaders[kind]({signal: controller.signal})).then(value => {
      entry.settled = true;
      loaded.add(kind);
      return value;
    }, error => {
      entry.settled = true;
      // A failed request may be retried by the next trigger; report it once.
      pending.delete(kind);
      if (!disposed() && error.name !== 'AbortError') onError(error);
      throw error;
    });
    entry.promise = promise;
    pending.set(kind, entry);
    return promise;
  }
  // `priority` marks an explicit need (panel, pinned figure, click): the server moves it
  // ahead of other analyses and retries it if it had failed.
  function ensure(kind, {priority = false, refresh = false} = {}) {
    if (typeof loaders[kind] !== 'function') return Promise.reject(new Error('Unknown analysis kind: ' + kind));
    if (disposed()) return Promise.reject(abortError());
    // Refresh only a settled cache entry. Concurrent needs share the request and
    // the last usable snapshot remains available to figure/citation clicks.
    if (refresh && pending.get(kind)?.settled) pending.delete(kind);
    if (pending.has(kind)) {
      if (priority && !loaded.has(kind)) prioritize(kind).catch(() => {});
      return pending.get(kind).promise;
    }
    // A retry must reach the server before the next poll, or it would read the old failure.
    return start(kind, priority ? prioritize(kind).catch(() => {}) : Promise.resolve());
  }
  return {
    ensure,
    signal: controller.signal,
    isLoaded: kind => loaded.has(kind),
    requested: kind => pending.has(kind),
    afterReady() {
      if (disposed() || scheduled) return;
      scheduled = true;
      cancel = schedule(() => {
        cancel = null;
        if (disposed()) return;
        for (const kind of ANALYSIS_KINDS) ensure(kind).catch(() => {});
      });
    },
    destroy() {
      controller.abort();
      cancel?.();
      cancel = null;
    },
  };
}

// PD-FIG-002 / PD-REF-001 (D1): a figure-number or citation click made while that analysis is
// not finished waits where the reader is (no page jump, reading continues). Only the latest
// click is kept; cancelling, a newer click or leaving the paper drops the result, and a
// failure is reported as a failure that can be retried, never as "not recognized".
// Leaving the paper settles a waiting click at once, even if a request is still in flight.
function untilAborted(promise, signal) {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const stop = () => reject(abortError());
    signal.addEventListener('abort', stop, {once: true});
    promise.then(value => { signal.removeEventListener('abort', stop); resolve(value); },
      error => { signal.removeEventListener('abort', stop); reject(error); });
  });
}

export function createAnalysisWait({loader, onChange = () => {}}) {
  let token = 0, state = null;
  const set = value => { state = value; onChange(value); };
  return {
    // Resolves {status: 'ready', data} (loaded data, or `current` when already loaded),
    // or {status: 'failed'} / {status: 'stale'} when the click must not show anything.
    async run({kind, context, current}) {
      const id = ++token;
      if (loader.isLoaded(kind)) {
        if (state) set(null);
        return {status: 'ready', data: current};
      }
      set({id, kind, context, status: 'waiting'});
      try {
        const data = await untilAborted(loader.ensure(kind, {priority: true}), loader.signal);
        if (id !== token || loader.signal.aborted) return {status: 'stale'};
        set(null);
        return {status: 'ready', data};
      } catch (error) {
        if (id !== token || loader.signal.aborted || error.name === 'AbortError') return {status: 'stale'};
        set({id, kind, context, status: 'failed', error: error.rawMessage||error.message, retryable: error.analysisFailed ? !!error.retryable : true});
        return {status: 'failed'};
      }
    },
    cancel() { token++; if (state) set(null); },
    get state() { return state; },
  };
}
