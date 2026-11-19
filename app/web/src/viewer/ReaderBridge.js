import {referenceLinkForWord} from '../shared/referenceLinks.js';

// Never synthesize page 1 / offset 0 while the viewer is still restoring.
export function progressPatch(position) {
  if (!position || !Number.isFinite(position.page) || !Number.isFinite(position.fraction)) return {};
  return {page:Math.max(1, Math.round(position.page)), read_offset:Math.max(0, Math.min(.999, position.fraction))};
}

// These offsets are the original text-item offsets exported by PDF.js's public
// find getters, not a second matcher. EOL markers aren't part of these offsets.
export function searchResultsFromFind(findController, pageTexts = new Map()) {
  let ordinal = 0;
  return (findController?.pageMatches || []).flatMap((matches, pageIndex) => {
    if (!matches?.length) return [];
    const text = pageTexts.get(pageIndex + 1) || '';
    return matches.map((start,matchIndex) => {
      const length = findController.pageMatchesLength?.[pageIndex]?.[matchIndex] || 0;
      const left = Math.max(0, start - 55), right = Math.min(text.length, start + length + 100);
      return {id:`${pageIndex + 1}:${matchIndex}`,page:pageIndex + 1,matchIndex,matchCount:matches.length,ordinal:++ordinal,
        selected:findController.selected?.pageIdx===pageIndex&&findController.selected?.matchIdx===matchIndex,
        snippet:text ? `${left ? '…' : ''}${text.slice(left, right).replace(/\s+/g, ' ')}${right < text.length ? '…' : ''}` : `${matchIndex + 1} / ${matches.length}`,
        rects:[]};
    });
  });
}

export function referenceLinkAtTextOffset(text, offset, references = []) {
  const tokens = Array.from(String(text).matchAll(/\S+/gu), match => ({text:match[0], start:match.index, end:match.index + match[0].length}));
  const index = tokens.findIndex(token => offset >= token.start && offset < token.end);
  if (index < 0) return null;
  const reference = referenceLinkForWord(tokens, index, references);
  if (reference) return reference;
  // Include the marker itself (Fig./图/Table) and its number as click targets.
  const start = Math.max(0, index - 2), end = Math.min(tokens.length, index + 3);
  const from = tokens[start].start, context = String(text).slice(from, tokens[end - 1].end);
  for (const match of context.matchAll(/(?:\b(Fig(?:ure)?\.?|Table)\s*|([图表])\s*)(\d+)[a-z]?/gi)) {
    if (offset < from + match.index || offset >= from + match.index + match[0].length) continue;
    return {type:'figure', label:match[3], table:/table|表/i.test(match[1] || match[2])};
  }
  return null;
}

export class ReaderBridge {
  constructor({controller, onSearchResults = () => {},onSearchState = () => {}}) {
    this.controller = controller;
    this.onSearchResults = onSearchResults;
    this.onSearchState = onSearchState;
    this.state = {query:'',current:0,total:0,pending:false,wrapped:false,previous:false};
    this.pageTexts = new Map();
    this.loading = new Set();
    this.query = '';
    this.destroyed = false;
    this.unsubscribers = [
      controller.on('updatefindmatchescount', () => this.refresh()),
      controller.on('updatefindcontrolstate', event => {
        if(this.destroyed||event.rawQuery!==this.query)return;
        this.state={...this.state,pending:event.state===3,wrapped:event.state===2,previous:event.previous===true};
        if(event.state!==3)this.refresh();else this.onSearchState(this.state);
      }),
    ];
  }
  search(query) {
    this.query = String(query || '').trim();
    this.state={query:this.query,current:0,total:0,pending:!!this.query,wrapped:false,previous:false};
    this.onSearchResults([]);
    this.onSearchState(this.state);
    this.controller.search(this.query);
  }
  refresh() {
    if (this.destroyed || !this.query) return;
    const stateQuery = this.controller.findController?.state?.query;
    if (stateQuery !== this.query) return;
    const results = searchResultsFromFind(this.controller.findController, this.pageTexts);
    this.onSearchResults(results);
    this.state={...this.state,query:this.query,current:results.find(result=>result.selected)?.ordinal||0,total:results.length};
    this.onSearchState(this.state);
    const pdf = this.controller.pdfDocument;
    if (!pdf) return;
    for (const result of results) {
      if (this.pageTexts.has(result.page) || this.loading.has(result.page)) continue;
      this.loading.add(result.page);
      pdf.getPage(result.page).then(page => page.getTextContent({disableNormalization:true}))
        .then(content => {
          if (this.destroyed || this.controller.pdfDocument !== pdf) return;
          this.pageTexts.set(result.page, content.items.map(item => item.str || '').join(''));
          this.refresh();
        }).catch(() => { /* A snippet failure must not hide official matches. */ })
        .finally(() => this.loading.delete(result.page));
    }
  }
  goToSearchResult(result) { return this.controller.goToSearchResult(result); }
  findAgain(previous=false) { this.controller.findAgain(previous); }
  destroy() {
    this.destroyed = true;
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
    this.pageTexts.clear();
  }
}
