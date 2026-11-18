// Architecture 06 D1: figure and reference analysis is never on the PDF opening path.
// It starts after the target page is shown (browser idle), or immediately when the
// reader actually needs it (panel open, pinned figure restored, figure/citation clicked).
export const ANALYSIS_KINDS = ['figures', 'references'];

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

export function createAnalysisLoader({loaders, onError = () => {}, schedule = scheduleWhenIdle}) {
  const pending = new Map(), loaded = new Set();
  let disposed = false, scheduled = false, cancel = null;
  function ensure(kind) {
    if (typeof loaders[kind] !== 'function') return Promise.reject(new Error('Unknown analysis kind: ' + kind));
    if (pending.has(kind)) return pending.get(kind);
    const promise = Promise.resolve().then(() => loaders[kind]()).then(value => {
      loaded.add(kind);
      return value;
    }, error => {
      // A failed request may be retried by the next trigger; report it once.
      pending.delete(kind);
      if (!disposed) onError(error);
      throw error;
    });
    pending.set(kind, promise);
    return promise;
  }
  return {
    ensure,
    isLoaded: kind => loaded.has(kind),
    requested: kind => pending.has(kind),
    afterReady() {
      if (disposed || scheduled) return;
      scheduled = true;
      cancel = schedule(() => {
        cancel = null;
        if (disposed) return;
        for (const kind of ANALYSIS_KINDS) ensure(kind).catch(() => {});
      });
    },
    destroy() {
      disposed = true;
      cancel?.();
      cancel = null;
    },
  };
}

// Click handlers keep their original result: use loaded data as is, otherwise wait for this load once.
export async function analysisData(loader, kind, current) {
  if (loader.isLoaded(kind)) return current;
  try { return await loader.ensure(kind); }
  catch { return current; }
}
