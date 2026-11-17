// PDF producers can omit/mislabel the Serif flag (e.g. embedded Nimbus Roman
// exported by LaTeX). PDF.js then lays out Unicode text with sans-serif even
// though the canvas uses Roman glyphs. Scaling the whole line cannot correct
// the positions of words within it. Keep PDF.js's text and layout machinery,
// but repair known metric-compatible families before TextLayer measures them.
export function textLayerFontFamily(font, fallback) {
  const name = String(font?.name || '').replace(/^[A-Z]{6}\+/, '');
  if (!/^(NimbusRom(?:an|No9L)|Times(?:NewRoman|Roman|[-,]|$))/i.test(name)) return fallback;
  const bold = /bold|medi/i.test(name), italic = /ital|obli/i.test(name);
  const face = bold ? (italic ? 'BoldItalic' : 'Bold') : (italic ? 'Italic' : 'Regular');
  return `"PaperDeskRoman${face}", "Times New Roman", Times, serif`;
}

/** Adapt public getPage/streamTextContent APIs, without touching viewer DOM or
 * private viewer fields. Font metadata comes from fontExtraProperties in the
 * pinned PDF.js version; absent/unknown metadata leaves the stream unchanged.
 * A WeakSet prevents wrappers accumulating when a page is recycled. */
export function adaptDocumentTextLayers(document) {
  const getPage = document.getPage.bind(document), pages = new WeakSet();
  document.getPage = async (...args) => {
    const page = await getPage(...args);
    if (pages.has(page) || !page.streamTextContent) return page;
    pages.add(page);
    const streamTextContent = page.streamTextContent.bind(page);
    page.streamTextContent = (...params) => streamTextContent(...params).pipeThrough(new TransformStream({
      transform(chunk, controller) {
        const styles = {};
        for (const [id, style] of Object.entries(chunk.styles || {})) {
          const font = page.commonObjs?.has(id) ? page.commonObjs.get(id) : null;
          styles[id] = {...style, fontFamily: textLayerFontFamily(font, style.fontFamily)};
        }
        controller.enqueue({...chunk, styles});
      },
    }));
    return page;
  };
  return document;
}
