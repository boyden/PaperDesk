import {getDocument, AnnotationMode, AnnotationEditorType} from 'pdfjs-dist/build/pdf.mjs';
import {PDFViewer, EventBus, PDFLinkService, PDFFindController, DownloadManager, LinkTarget} from 'pdfjs-dist/web/pdf_viewer.mjs';
import {pageContentBounds, pageNumberToIndex, pageIndexToNumber} from './CoordinateAdapter.js';
import {adaptDocumentTextLayers} from './TextLayerAdapter.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

/** Owns one official PDF.js viewer. All business-facing page numbers are 1-based. */
export class PdfViewerController {
  constructor({container, viewerElement, zoom = 100, onPage, onReady, onError, onProgress, onReadingActivity, loadTimeout = 60000, dependencies = {}}) {
    const api = {PDFViewer, EventBus, PDFLinkService, PDFFindController, DownloadManager, getDocument, ...dependencies};
    this.container = container;
    this.viewerElement = viewerElement;
    this.onPage = onPage;
    this.onReady = onReady;
    this.onError = onError;
    this.onProgress = onProgress;
    this.onReadingActivity = onReadingActivity;
    this.loadTimeout = loadTimeout;
    this.zoom = clamp(zoom, 25, 400);
    this.ready = false;
    this.disposed = false;
    this.generation = 0;
    this.loadingTask = null;
    this.taskDestructions = new WeakMap();
    this.loadAbort = null;
    this.pdfDocument = null;
    this.abort = new AbortController();
    this.eventBus = new api.EventBus();
    this.linkService = new api.PDFLinkService({eventBus: this.eventBus, externalLinkTarget: LinkTarget.BLANK,
      externalLinkRel: 'noopener noreferrer nofollow', ignoreDestinationZoom: true});
    this.findController = new api.PDFFindController({linkService: this.linkService, eventBus: this.eventBus});
    this.viewer = new api.PDFViewer({container, viewer: viewerElement, eventBus: this.eventBus,
      linkService: this.linkService, findController: this.findController, downloadManager: new api.DownloadManager(),
      textLayerMode: 1, annotationMode: AnnotationMode.ENABLE_FORMS,
      annotationEditorMode: AnnotationEditorType.DISABLE, enableSelectionRendering: false,
      imageResourcesPath: '/pdfjs/images/', enableAutoLinking: true,
      maxCanvasPixels: 24000000, maxCanvasDim: 6000, enableDetailCanvas: true,
      minDurationToUpdateCanvas: 100, abortSignal: this.abort.signal});
    this.linkService.setViewer(this.viewer);
    this.getDocument = api.getDocument;
    this.scrollFrame = null;
    this.resizeFrame = null;
    this.scrollListener = () => this.schedulePosition();
    container.addEventListener('scroll', this.scrollListener, {passive: true, signal: this.abort.signal});
    this.lastWidth = container.clientWidth;
    this.resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      if (!width || width === this.lastWidth) return;
      this.lastWidth = width;
      cancelAnimationFrame(this.resizeFrame);
      this.resizeFrame = requestAnimationFrame(() => { if (this.ready) this.setZoom(this.zoom); });
    });
    this.resizeObserver.observe(container);
  }

  on(event, callback) {
    if (this.disposed) return () => {};
    this.eventBus.on(event, callback, {signal: this.abort.signal});
    return () => this.eventBus.off(event, callback);
  }

  getPageView(pageNumber) { return this.viewer.getPageView(pageNumberToIndex(Math.max(1, Math.round(pageNumber) || 1))); }

  async load(pid, {page = 1, fraction = 0} = {}) {
    if (this.disposed) return;
    const generation = ++this.generation;
    this.loadAbort?.abort();
    const loadAbort = this.loadAbort = new AbortController();
    const cancelled = new Promise(resolve => loadAbort.signal.addEventListener('abort', () => resolve(null), {once: true}));
    this.ready = false;
    this.pendingPosition = {page, fraction};
    const previous = this.loadingTask;
    this.loadingTask = null;
    this.viewer.setDocument(null);
    this.linkService.setDocument(null);
    this.pdfDocument = null;
    if (previous) await this.destroyTask(previous);
    if (this.disposed || generation !== this.generation) return;
    let task, deadline;
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('PDF loading timed out. Please reopen it.')), this.loadTimeout); });
    const wait = promise => Promise.race([promise, cancelled, timeout]);
    const progress = value => { if (this.isCurrent(generation)) this.onProgress?.(value); };
    try {
      progress({stage:'downloading'});
      task = this.loadingTask = this.getDocument({url: `/api/papers/${encodeURIComponent(pid)}/pdf`,
      cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/', isEvalSupported: false, useWasm: false, disableWorkerRendering: true,
      fontExtraProperties: true});
      task.onProgress = ({loaded,total}) => progress({stage:'downloading',loaded,total});
      task.onPassword = () => { if (this.isCurrent(generation)) this.onError?.(new Error('Unlock this PDF locally before importing it.')); loadAbort.abort(); };
      const doc = await wait(task.promise);
      if (!doc || !this.isCurrent(generation)) { await this.destroyTask(task); return; }
      progress({stage:'pages'});
      adaptDocumentTextLayers(doc);
      this.pdfDocument = doc;
      const initialized = new Promise(resolve => this.eventBus.on('pagesinit', resolve, {once: true, signal: loadAbort.signal}));
      this.linkService.setDocument(doc);
      this.viewer.setDocument(doc);
      await wait(Promise.race([initialized, this.viewer.pagesPromise]));
      if (!this.isCurrent(generation)) return;
      this.applyZoom();
      // All placeholder sizes must be resolved before restoring an offset. A
      // late change in an earlier page's height must not move the saved anchor.
      // First-page reading must not wait for every page in a long PDF. Saved
      // offsets on later pages still wait for page sizes before restoration.
      if (this.pendingPosition.page > 1) await wait(this.viewer.pagesPromise);
      if (!this.isCurrent(generation)) return;
      const target = this.pendingPosition;
      await wait(this.ensurePage(target.page));
      if (!this.isCurrent(generation)) return;
      this.viewer.currentPageNumber = clamp(Math.round(target.page) || 1, 1, doc.numPages);
      this.applyZoom();
      this.scrollToPosition(target);
      await wait(new Promise(resolve => requestAnimationFrame(resolve)));
      if (!this.isCurrent(generation)) return;
      this.scrollToPosition(target);
      this.ready = true;
      this.pendingPosition = null;
      this.onReady?.(doc);
      this.eventBus.dispatch('paperdeskready', {source: this, document: doc});
      this.schedulePosition();
    } catch (error) {
      if (this.isCurrent(generation)) {
        this.onError?.(error);
        this.viewer.setDocument(null);
        this.linkService.setDocument(null);
        this.pdfDocument = null;
        if (this.loadingTask === task) this.loadingTask = null;
      }
      await this.destroyTask(task);
    } finally { clearTimeout(deadline); loadAbort.abort(); }
  }

  destroyTask(task) {
    if (!task) return Promise.resolve();
    let destruction = this.taskDestructions.get(task);
    if (!destruction) {
      destruction = Promise.resolve().then(() => task.destroy()).catch(() => {});
      this.taskDestructions.set(task, destruction);
    }
    return destruction;
  }

  isCurrent(generation) { return !this.disposed && generation === this.generation; }

  async ensurePage(page) {
    const number = clamp(Math.round(page) || 1, 1, this.pdfDocument?.numPages || 1);
    const view = this.getPageView(number), doc = this.pdfDocument;
    if (view && !view.pdfPage && doc) {
      const pdfPage = await doc.getPage(number);
      if (doc === this.pdfDocument && !this.disposed && !view.pdfPage) view.setPdfPage(pdfPage);
    }
    return number;
  }

  applyZoom(page = this.viewer.currentPageNumber) {
    if (!this.pdfDocument || !this.viewer.pagesCount || !this.container.clientWidth) return;
    // PDFViewer fits the current page. Explicit navigation and a toolbar zoom
    // must set that page first, including mixed portrait/landscape/CropBox PDFs.
    this.viewer.currentPageNumber = clamp(Math.round(page) || 1, 1, this.viewer.pagesCount);
    this.viewer.currentScaleValue = 'page-width';
    if (this.zoom !== 100) this.viewer.currentScale = this.viewer.currentScale * this.zoom / 100;
  }

  setZoom(zoom) {
    this.zoom = clamp(zoom, 25, 400);
    if (!this.ready) return;
    const anchor = this.position();
    this.ready = false;
    this.applyZoom(anchor?.page);
    if (anchor) this.scrollToPosition(anchor);
    this.ready = true;
    this.schedulePosition();
  }

  scrollToPosition({page, fraction = 0}) {
    const number = clamp(Math.round(page) || 1, 1, this.viewer.pagesCount || 1);
    const view = this.getPageView(number);
    if (!view) return;
    this.viewer.scrollPageIntoView({pageNumber: number});
    const bounds = pageContentBounds(view.div), root = this.container.getBoundingClientRect();
    const top = this.container.scrollTop + bounds.top - root.top + clamp(fraction, 0, .999) * bounds.height - 24;
    this.container.scrollTop = Math.max(0, top);
    this.viewer.update();
  }

  async jumpTo(page, fraction = 0) {
    if (!this.ready) { this.pendingPosition = {page, fraction}; return; }
    const generation = this.generation;
    const number = await this.ensurePage(page);
    if (!this.isCurrent(generation)) return;
    this.ready = false;
    this.applyZoom(number);
    this.scrollToPosition({page: number, fraction});
    this.ready = true;
    this.schedulePosition();
  }

  position() {
    if (!this.ready || this.disposed || !this.viewer.pagesCount) return null;
    const root = this.container.getBoundingClientRect();
    const y = root.top + 24;
    let low = 0, high = this.viewer.pagesCount - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (this.viewer.getPageView(mid).div.getBoundingClientRect().top <= y) low = mid;
      else high = mid - 1;
    }
    const bounds = pageContentBounds(this.viewer.getPageView(low).div);
    return {page: pageIndexToNumber(low), fraction: clamp((y - bounds.top) / Math.max(1, bounds.height), 0, .999)};
  }

  // This method is deliberately absent from scroll/render/zoom/restore paths.
  // Native intent arrives before the default scroll; consumers sample position
  // after it settles rather than persisting this pre-movement snapshot.
  readingActivity(type) {
    if (!['scroll', 'navigate', 'selection', 'annotation', 'resume'].includes(type)) return false;
    const position = this.position();
    if (!position) return false;
    this.onReadingActivity?.({type, ...position});
    return true;
  }

  schedulePosition() {
    cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = requestAnimationFrame(() => {
      const position = this.position();
      if (!position) return;
      this.onPage?.(position.page);
      this.eventBus.dispatch('paperdeskposition', {source: this, ...position});
    });
  }

  search(query, options = {}) {
    this.searchState = {query: String(query || ''), caseSensitive: false, entireWord: false,
      highlightAll: true, findPrevious: false, matchDiacritics: false, ...options};
    this.eventBus.dispatch('find', {source: this, type: '', ...this.searchState});
  }

  findAgain(previous = false) {
    if (!this.searchState?.query) return;
    this.eventBus.dispatch('find', {source: this, ...this.searchState, type: 'again', findPrevious: previous});
  }

  searchSnapshot() {
    return {pageMatches: this.findController.pageMatches || [], pageMatchesLength: this.findController.pageMatchesLength || [],
      selected: this.findController.selected, query: this.searchState?.query || ''};
  }

  async goToSearchResult(page) {
    const generation = this.generation;
    this.clearSearchNavigation?.();
    await this.jumpTo(page, 0);
    if (!this.isCurrent(generation) || !this.ready) return;
    // The result list groups matches by page. Native highlights remain owned by
    // PDFFindController; selecting a row must not invent another match source.
    const view = this.getPageView(page);
    const scroll = () => view?.div.querySelector('.textLayer .highlight')?.scrollIntoView({block: 'center'});
    if (view?.div.querySelector('.textLayer .highlight')) scroll();
    else {
      const off = this.on('textlayerrendered', event => { if (event.pageNumber === page) { off(); scroll(); } });
      this.clearSearchNavigation = off;
    }
  }

  focus() { this.container.focus({preventScroll: true}); }
  panBy(dx) { if (Number.isFinite(dx)) this.container.scrollBy({left: dx, behavior: 'smooth'}); }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    ++this.generation;
    this.loadAbort?.abort();
    this.clearSearchNavigation?.();
    cancelAnimationFrame(this.scrollFrame);
    cancelAnimationFrame(this.resizeFrame);
    this.resizeObserver.disconnect();
    // PDFViewer has no public destroy(). setDocument(null) cancels rendering,
    // clears pages and document listeners; abortSignal removes lifetime listeners
    // and its ResizeObserver in the pinned 6.5.438 implementation.
    this.viewer.setDocument(null);
    this.linkService.setDocument(null);
    this.findController.setDocument(null);
    this.abort.abort();
    this.viewer.renderingQueue.onIdle = null;
    this.pdfDocument = null;
    const task = this.loadingTask;
    this.loadingTask = null;
    await Promise.allSettled([this.destroyTask(task), this.viewer.l10n?.destroy?.()]);
  }
}
