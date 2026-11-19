import {useCallback, useEffect, useState} from 'react';
import {paperPath, readPaperRoute} from '../shared/paperRoutes';

// History moves that only change the query (settings sub-pages) re-read to an equal library route;
// keep the same object so the shell does not reload the library for them.
const sameLibraryRoute = (a, b) => a.kind === 'library' && b.kind === 'library';

export function usePaperRoute() {
  const [route, setRoute] = useState(() => readPaperRoute(window.location));
  useEffect(() => {
    const onPop = () => setRoute(previous => {
      const next = readPaperRoute(window.location);
      return sameLibraryRoute(previous, next) ? previous : next;
    });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((path, replace = false) => {
    // Avoid duplicate history entries when the current address is reopened.
    const sameAddress = window.location.pathname + window.location.search === path;
    window.history[replace || sameAddress ? 'replaceState' : 'pushState'](null, '', path);
    setRoute(readPaperRoute(window.location));
  }, []);
  const openPaper = useCallback((id, page) => navigate(paperPath(id, page)), [navigate]);
  const openLibrary = useCallback(() => navigate('/'), [navigate]);
  return {route, openPaper, openLibrary};
}
