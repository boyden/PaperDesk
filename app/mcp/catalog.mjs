import * as z from 'zod/v4';

const id = z.string().min(1).max(128);
const strings = z.array(z.string().min(1)).refine(values => new Set(values).size === values.length, 'Values must be unique');
const page = {cursor: z.string().min(1).optional(), limit: z.number().int().min(1).max(100).optional()};
const object = z.record(z.string(), z.unknown());
const paper = z.object({paper_id: id, title: z.string()}).passthrough();
const noteSummary = z.object({note_id: id, paper_id: id, kind: z.string()}).passthrough();
const note = noteSummary.extend({content: z.string()});
const pageNumber = z.number().int().min(1);
const paperIdentity = {paper_id: id, short_id: z.string().nullable(), title: z.string(), reader_url: z.string(), page_count: z.number().int().nonnegative()};
const pageSlice = z.object({page: pageNumber, text: z.string(), start: z.number().int().nonnegative(), end: z.number().int().nonnegative(),
  page_length: z.number().int().nonnegative(), complete: z.boolean(), has_text: z.boolean(), ref: z.string(), precision: z.literal('text_offset'),
  notice: z.literal('NO_EXTRACTABLE_TEXT').optional(), page_image_available: z.boolean().optional()}).strict();
const match = z.object({match_id: z.string(), page: pageNumber, text: z.string(), start: z.number().int().nonnegative(), end: z.number().int().nonnegative(),
  before: z.string(), after: z.string(), source_ref: z.object({ref: z.string(), start: z.number().int().nonnegative(), end: z.number().int().nonnegative()}).strict(),
  precision: z.literal('text_offset')}).strict();
const list = (item, extra = {}) => z.object({
  items: z.array(item), next_cursor: z.string().nullable(), total: z.number().int().nonnegative(),
  filters: object, sort: z.string(), snapshot_revision: z.string(), ...extra,
}).strict();
const owner = {paper_id: id, short_id: z.string().nullable(), title: z.string()};
const requestId = z.string().min(8).max(128).regex(/^[^\x00-\x20\x7f]+$/, 'request_id must be visible characters without spaces');
const nonEmpty = schema => schema.refine(value => Object.keys(value).length > 0, 'patch must change at least one field');
const uniqueIds = z.array(id).refine(values => new Set(values).size === values.length, 'Values must be unique');
const sourceRef = z.union([z.string().min(1).max(512), z.object({ref: z.string().min(1).max(512), start: z.number().int().nonnegative(), end: z.number().int().positive()}).strict()]);
const written = z.object({replayed: z.boolean()}).passthrough();
const colors = z.enum(['yellow', 'blue', 'pink', 'purple', 'orange']);
const READ = {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false};
// Writes are idempotent per request_id: retrying the same request_id and arguments returns the stored operation.
const ADD = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const CHANGE = {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false};
const WRITE_NOTE = ' Needs the "read, control and organize" permission. Send a new request_id (8-128 visible characters) per intended write and reuse it only to retry the same call; a retry returns the stored operation and never writes twice.';
const error = z.object({code: z.string(), message: z.string(), details: z.unknown().optional(), retryable: z.boolean().optional()}).passthrough();
const result = data => z.object({
  ok: z.boolean(), status: z.enum(['succeeded', 'failed']), data: data.nullable(), error: error.nullable(),
  operation_id: z.string().optional(),
}).strict().refine(value => value.ok
  ? value.status === 'succeeded' && value.data !== null && value.error === null
  : value.status === 'failed' && value.data === null && value.error !== null, 'Result state must match its content');

export const SESSION_SCHEMA = z.object({
  connection_id: id, scope_revision: z.string(), tools: z.array(z.string().regex(/^paperdesk_[a-z][a-z0-9_]*$/)),
  installation_id: id, server_version: z.string(),
});

const definitions = [
  ['get_status', 'Read the authenticated PaperDesk connection, running build and actually available capabilities.',
    z.object({}).strict(), SESSION_SCHEMA.extend({limitations: object})],
  ['list_papers', 'List lightweight paper metadata. Omit cursor on the first page; reuse the returned cursor with the same filters. Data changes may require restarting the listing.',
    z.object({query: z.string().optional(), folder_id: id.optional(), tags: strings.optional(), importance_min: z.number().int().min(0).max(5).optional(),
      status: z.enum(['unread', 'reading', 'done']).optional(), sort: z.enum(['updated_desc', 'title_asc', 'year_desc', 'last_read_desc']).optional(), ...page}).strict(), list(paper)],
  ['get_paper', 'Read one paper by its returned ID, including revision, history revision and a local reader URL. Does not open the reader or change reading history.',
    z.object({paper_id: id}).strict(), z.object({paper, revision: z.string(), history_revision: z.string(),
      ref: z.string(), reader_url: z.string()}).strict()],
  ['list_notes', 'List note summaries and source metadata, newest first. Fetch a note separately for its complete personal text. This action never creates or translates notes.',
    z.object({paper_id: id.optional(), query: z.string().optional(),
      kinds: z.array(z.enum(['summary', 'excerpt', 'vocabulary', 'highlight', 'screenshot', 'drawing', 'text'])).refine(values => new Set(values).size === values.length, 'Values must be unique').optional(),
      tags: strings.optional(), color: z.enum(['yellow', 'blue', 'pink', 'purple', 'orange']).optional(), ...page}).strict(), list(noteSummary)],
  ['get_note', 'Read the original note ID, complete personal content, immutable source metadata and revisions. Unknown source pages are not replaced with the current reader page.',
    z.object({note_id: id}).strict(), z.object({note, revision: z.string(), history_revision: z.string(), refs: z.array(object)}).strict()],
  ['read_pages', 'Read stored extracted text of 1 to 5 pages (1-based). Default 20000, maximum 50000 Unicode code points per call; if truncated, call again with next_cursor and the same arguments. Each page has a snapshot ref; start/end are code point offsets into it. No OCR, translation or reading-position change.',
    z.object({paper_id: id, start_page: pageNumber, end_page: pageNumber.optional(), max_chars: z.number().int().min(1).max(50000).optional(), cursor: z.string().min(1).optional()}).strict(),
    z.object({...paperIdentity, start_page: pageNumber, end_page: pageNumber, pages: z.array(pageSlice), returned_chars: z.number().int().nonnegative(),
      total_chars: z.number().int().nonnegative(), truncated: z.boolean(), next_cursor: z.string().nullable(), snapshot_revision: z.string()}).strict()],
  ['search_text', 'Find every case-insensitive literal occurrence of query in one paper\'s stored page text, in page and offset order. Each match has its page, context and a source_ref {ref,start,end} into the page text snapshot; no coordinates are returned.',
    z.object({paper_id: id, query: z.string().min(1).max(200), start_page: pageNumber.optional(), end_page: pageNumber.optional(), ...page}).strict(),
    z.object({...paperIdentity, items: z.array(match), next_cursor: z.string().nullable(), total: z.number().int().nonnegative(),
      filters: object, sort: z.literal('page_offset_asc'), snapshot_revision: z.string()}).strict()],
  ['list_folders', 'List folders with direct paper/child counts and each folder revision (needed by update_folder). Optional parent_id lists one level.',
    z.object({parent_id: id.optional(), ...page}).strict(), list(z.object({folder_id: id, name: z.string(), parent_id: id.nullable(), revision: z.string()}).passthrough())],
  ['list_figures', 'List the paper\'s figures and tables as PaperDesk catalogs them: figure_id, page, kind, the caption\'s own label (null when the caption has none; never an index), caption and normalized region. Hidden items only with include_hidden. Images are not returned.',
    z.object({paper_id: id, kind: z.enum(['image', 'table']).optional(), include_hidden: z.boolean().optional(), ...page}).strict(),
    list(z.object({figure_id: id, page: pageNumber, kind: z.string(), figure_label: z.string().nullable(), caption: z.string()}).passthrough(), owner)],
  ['get_figure', 'Read one figure or table of this paper, including table cells when available. The image itself is not published through MCP yet (image is null).',
    z.object({paper_id: id, figure_id: id}).strict(), z.object({...owner, figure: z.object({figure_id: id}).passthrough(), revision: z.string()}).strict()],
  ['list_references', 'List the reference entries recognized in the PDF text and links, with DOI/arXiv/URL when present and matching local papers. Nothing is looked up online.',
    z.object({paper_id: id, ...page}).strict(),
    list(z.object({reference_id: z.string(), label: z.string(), text: z.string(), local_matches: z.array(object)}).passthrough(), {...owner, style: z.string(), source: z.string()})],
  ['list_attachments', 'List attachment metadata of this paper (ID, name, size, time). File bytes and file paths are never returned.',
    z.object({paper_id: id, ...page}).strict(), list(z.object({attachment_id: id, name: z.string(), size: z.number().int().nonnegative()}).passthrough(), owner)],
  ['list_translations', 'List stored translation and dictionary results of this paper, newest batch first, with summaries, real provider/target and completeness. Never calls a provider.',
    z.object({paper_id: id, mode: z.enum(['dictionary', 'translate_selection', 'translate_page', 'translate_full', 'unknown']).optional(), ...page}).strict(),
    list(z.object({result_id: id, batch: z.string(), mode: z.string(), completeness_known: z.boolean()}).passthrough(), owner)],
  ['get_translation', 'Read one stored translation result of this paper with complete original and translated text, sources, provider and completeness. Never calls a provider.',
    z.object({paper_id: id, result_id: id}).strict(), z.object({...owner, translation: z.object({result_id: id, original: z.string(), translated: z.string()}).passthrough(), revision: z.string()}).strict()],
  ['get_operation', 'Read the stored result of one of this connection\'s write operations by operation_id. Writes are committed synchronously, so a found operation is final; refresh only re-reads it and never re-executes.',
    z.object({operation_id: id, refresh: z.boolean().optional()}).strict(),
    z.object({operation_id: id, tool: z.string(), request_id: z.string(), status: z.string(), committed: z.boolean(), created: z.number(), expires_at: z.number(), result: object}).strict(), READ],
  ['update_paper', 'Change only the given metadata fields of one paper in place, with the same field rules as the PaperDesk editor. expected_fields must contain exactly the patched fields with the values you read; a different stored value returns CONFLICT and changes nothing. Folders use set_paper_folders; reading position, progress and identity cannot be patched.' + WRITE_NOTE,
    z.object({request_id: requestId, paper_id: id, patch: nonEmpty(z.object({title: z.string().optional(), authors: z.array(z.string()).optional(), year: z.string().optional(),
      journal: z.string().optional(), doi: z.string().optional(), abstract: z.string().optional(), tags: z.array(z.string()).optional(),
      status: z.enum(['unread', 'reading', 'done']).optional(), remarks: z.string().optional(), takeaway: z.string().optional(),
      importance: z.number().int().min(0).max(5).optional(), impact_factor: z.string().optional(), quartile: z.string().optional(), metric_year: z.string().optional()}).strict()),
      expected_fields: z.record(z.string(), z.unknown())}).strict(), written, CHANGE],
  ['create_folder', 'Create one folder, optionally under parent_id.' + WRITE_NOTE,
    z.object({request_id: requestId, name: z.string().min(1).max(80), parent_id: id.optional()}).strict(), written, ADD],
  ['update_folder', 'Rename a folder and/or move it (parent_id null = top level). expected_revision is the revision from list_folders; a changed folder returns CONFLICT.' + WRITE_NOTE,
    z.object({request_id: requestId, folder_id: id, patch: nonEmpty(z.object({name: z.string().min(1).max(80).optional(), parent_id: id.nullable().optional()}).strict()),
      expected_revision: z.string().min(1)}).strict(), written, CHANGE],
  ['set_paper_folders', 'Add, remove or replace folder memberships for 1-100 papers at once. expected_revisions maps every paper_id to its folders_revision from list_papers/get_paper; if any is stale or any folder is missing, nothing is changed.' + WRITE_NOTE,
    z.object({request_id: requestId, paper_ids: uniqueIds.min(1).max(100), folder_ids: uniqueIds.max(500), mode: z.enum(['add', 'remove', 'replace']),
      expected_revisions: z.record(z.string(), z.string())}).strict(), written, CHANGE],
  ['create_note', 'Create one note on a paper. Excerpt, vocabulary and highlight notes need source_refs returned by read_pages/search_text/get_note (a ref string, or {ref,start,end} code-point range of that snapshot); the server copies the real source text, so you never type the quote. A summary may omit sources; without page its page stays unknown. translation_result_id saves a stored translation result instead and cannot be combined with source_refs or page; saving the same result again returns the existing note.' + WRITE_NOTE,
    z.object({request_id: requestId, paper_id: id, kind: z.enum(['summary', 'excerpt', 'vocabulary', 'highlight']), content: z.string(),
      source_refs: z.array(sourceRef).min(1).max(50).optional(), translation_result_id: id.optional(), tags: z.array(z.string()).optional(),
      color: colors.optional(), page: z.number().int().nonnegative().optional()}).strict(), written, ADD],
  ['update_note', 'Edit a note\'s own content, tags, color or (free notes only) page in place, keeping its ID. expected_revision is the note revision you read; if the note changed, CONFLICT lists the changed fields when known and nothing is written. Sources cannot be edited.' + WRITE_NOTE,
    z.object({request_id: requestId, note_id: id, patch: nonEmpty(z.object({content: z.string().optional(), tags: z.array(z.string()).optional(),
      color: colors.optional(), page: z.number().int().nonnegative().optional()}).strict()), expected_revision: z.string().min(1)}).strict(), written, CHANGE],
  ['delete_note', 'Delete one note into the paper\'s shared undo history (the same history as the PaperDesk page). Undo it with replay_note_change and the returned expected_history_revision.' + WRITE_NOTE,
    z.object({request_id: requestId, note_id: id, expected_revision: z.string().min(1)}).strict(), written, CHANGE],
  ['replay_note_change', 'Undo or redo the latest note change of one paper on the history shared with the PaperDesk page. expected_history_revision (from get_paper/get_note or the last write) must still be current, so another entry\'s later change is never undone by mistake.' + WRITE_NOTE,
    z.object({request_id: requestId, paper_id: id, action: z.enum(['undo', 'redo']), expected_history_revision: z.string().min(1)}).strict(), written, CHANGE],
];

export const RESOURCE_TEMPLATES = [
  ['paperdesk://papers/{paper_id}/metadata', 'paper_metadata', 'Paper metadata, revision and reader URL (same as paperdesk_get_paper).', 'paperdesk_get_paper'],
  ['paperdesk://papers/{paper_id}/pages/{page}', 'paper_page_text', 'Stored extracted text of one 1-based page, up to 50000 code points, with its snapshot ref.', 'paperdesk_read_pages'],
  ['paperdesk://papers/{paper_id}/notes/{note_id}', 'paper_note', 'One note of this paper with complete content and source refs (same as paperdesk_get_note).', 'paperdesk_get_note'],
  ['paperdesk://papers/{paper_id}/translations/{result_id}', 'paper_translation', 'One stored translation result of this paper (same as paperdesk_get_translation).', 'paperdesk_get_translation'],
].map(([uriTemplate, name, description, tool]) => ({uriTemplate, name, description, mimeType: 'application/json', tool}));

export function availableResourceTemplates(session) {
  const permitted = new Set(session.tools);
  return RESOURCE_TEMPLATES.filter(entry => permitted.has(entry.tool)).map(({tool: _tool, ...template}) => template);
}

export const CATALOG = new Map(definitions.map(([name, description, input, data, annotations = READ]) => {
  const output = result(data);
  const inputSchema = z.toJSONSchema(input, {target: 'draft-7'});
  for (const key of ['tags', 'kinds']) if (inputSchema.properties?.[key]) inputSchema.properties[key].uniqueItems = true;
  return [name, {name, input, output, tool: {
    name: 'paperdesk_' + name, description,
    inputSchema,
    outputSchema: z.toJSONSchema(output, {target: 'draft-7'}),
    annotations,
  }}];
}));

export function availableTools(session) {
  const permitted = new Set(session.tools);
  return [...CATALOG.values()].filter(entry => permitted.has(entry.tool.name)).map(entry => entry.tool).sort((a, b) => a.name.localeCompare(b.name));
}
