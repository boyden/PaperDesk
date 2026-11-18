import * as z from 'zod/v4';

const id = z.string().min(1).max(128);
const strings = z.array(z.string().min(1)).refine(values => new Set(values).size === values.length, 'Values must be unique');
const page = {cursor: z.string().min(1).optional(), limit: z.number().int().min(1).max(100).optional()};
const object = z.record(z.string(), z.unknown());
const paper = z.object({paper_id: id, title: z.string()}).passthrough();
const noteSummary = z.object({note_id: id, paper_id: id, kind: z.string()}).passthrough();
const note = noteSummary.extend({content: z.string()});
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
    z.object({query: z.string().optional(), folder_id: id.optional(), tags: strings.optional(), starred: z.boolean().optional(),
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
];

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
