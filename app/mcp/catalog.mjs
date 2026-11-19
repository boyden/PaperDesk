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
const list = item => z.object({
  items: z.array(item), next_cursor: z.string().nullable(), total: z.number().int().nonnegative(),
  filters: object, sort: z.string(), snapshot_revision: z.string(),
}).strict();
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
];

export const RESOURCE_TEMPLATES = [
  ['paperdesk://papers/{paper_id}/metadata', 'paper_metadata', 'Paper metadata, revision and reader URL (same as paperdesk_get_paper).', 'paperdesk_get_paper'],
  ['paperdesk://papers/{paper_id}/pages/{page}', 'paper_page_text', 'Stored extracted text of one 1-based page, up to 50000 code points, with its snapshot ref.', 'paperdesk_read_pages'],
  ['paperdesk://papers/{paper_id}/notes/{note_id}', 'paper_note', 'One note of this paper with complete content and source refs (same as paperdesk_get_note).', 'paperdesk_get_note'],
].map(([uriTemplate, name, description, tool]) => ({uriTemplate, name, description, mimeType: 'application/json', tool}));

export function availableResourceTemplates(session) {
  const permitted = new Set(session.tools);
  return RESOURCE_TEMPLATES.filter(entry => permitted.has(entry.tool)).map(({tool: _tool, ...template}) => template);
}

export const CATALOG = new Map(definitions.map(([name, description, input, data]) => {
  const output = result(data);
  const inputSchema = z.toJSONSchema(input, {target: 'draft-7'});
  for (const key of ['tags', 'kinds']) if (inputSchema.properties?.[key]) inputSchema.properties[key].uniqueItems = true;
  return [name, {name, input, output, tool: {
    name: 'paperdesk_' + name, description,
    inputSchema,
    outputSchema: z.toJSONSchema(output, {target: 'draft-7'}),
    annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false},
  }}];
}));

export function availableTools(session) {
  const permitted = new Set(session.tools);
  return [...CATALOG.values()].filter(entry => permitted.has(entry.tool.name)).map(entry => entry.tool).sort((a, b) => a.name.localeCompare(b.name));
}
