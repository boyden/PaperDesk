import * as z from 'zod/v4';

const id = z.string().min(1).max(128);
const strings = z.array(z.string().min(1)).refine(values => new Set(values).size === values.length, 'Values must be unique');
const page = {cursor: z.string().min(1).optional(), limit: z.number().int().min(1).max(100).optional()};
const object = z.record(z.string(), z.unknown());
const paper = z.object({paper_id: id, title: z.string()}).passthrough();
const noteSummary = z.object({note_id: id, paper_id: id, kind: z.string()}).passthrough();
const note = noteSummary.extend({content: z.string()});
const pageNumber = z.number().int().min(1);
const paperIdentity = {paper_id: id, title: z.string(), reader_url: z.string(), page_count: z.number().int().nonnegative()};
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
const owner = {paper_id: id, title: z.string()};
const requestId = z.string().regex(/^r1\.[0-9]{13}\.[a-f0-9]{32}$/, 'request_id: r1.<13-digit Unix milliseconds>.<32 lowercase random hex>, new execution valid for 30 days');
const nonEmpty = schema => schema.refine(value => Object.keys(value).length > 0, 'patch must change at least one field');
const uniqueIds = z.array(id).refine(values => new Set(values).size === values.length, 'Values must be unique');
const sourceRef = z.union([z.string().min(1).max(512), z.object({ref: z.string().min(1).max(512), start: z.number().int().nonnegative(), end: z.number().int().positive()}).strict()]);
const written = z.object({replayed: z.boolean()}).passthrough();
const colors = z.enum(['yellow', 'blue', 'pink', 'purple', 'orange']);
const READ = {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false};
// Writes are idempotent per request_id: retrying the same request_id and arguments returns the stored operation.
const ADD = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const CHANGE = {readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false};
const WRITE_NOTE = ' Needs the "read, control and organize" permission. Send a new request_id (r1.<13-digit Unix milliseconds>.<32 lowercase random hex>; valid for new execution for 30 days) per intended write and reuse it only to retry the same call; a retry returns the stored operation and never writes twice.';
const error = z.object({code: z.string(), message: z.string(), details: z.unknown().optional(), retryable: z.boolean().optional()}).passthrough();
// Reader commands answer with their current operation state; only failed/cancelled carry an error.
const ENDED = ['failed', 'cancelled'];
const result = data => z.object({
  ok: z.boolean(), status: z.enum(['succeeded', 'pending', 'waiting_user', 'running', 'execution_unknown', 'failed', 'cancelled']),
  data: data.nullable(), error: error.nullable(), operation_id: z.string().optional(),
}).strict().refine(value => value.ok
  ? !ENDED.includes(value.status) && value.data !== null && value.error === null
  : ENDED.includes(value.status) && value.data === null && value.error !== null, 'Result state must match its content');
const readerId = z.string().regex(/^[0-9a-f]{32}$/, 'reader_id comes from list_readers');
const readerSummary = z.object({reader_id: readerId, paper_id: id, page: pageNumber, page_count: z.number().int().nonnegative(), zoom: z.number(),
  context_revision: z.string(), has_selection: z.boolean()}).passthrough();
const command = z.object({kind: z.enum(['open', 'navigate', 'layout']), reader_id: readerId.nullable(), paper_id: id, status: z.string(),
  expires_at: z.number(), result: object.nullable(), replayed: z.boolean().optional()}).passthrough();
const UI = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const COMMAND_NOTE = ' Returns operation_id with status pending and expires_at: the reader page must take it within 30 seconds, and it only succeeds after the page applied it and sent its receipt, so poll paperdesk_get_operation. If the user has an unsaved draft the status becomes waiting_user (up to 10 minutes) and the user decides; a started command with no receipt after 60 seconds becomes execution_unknown. Send a new request_id (r1.<13-digit Unix milliseconds>.<32 lowercase random hex>; valid for new execution for 30 days) per intended command; retrying the same request_id returns the same operation and never applies twice. MCP navigation does not count as the user\'s reading time or position.';
const target = {page: pageNumber.optional(), source_ref: sourceRef.optional()};
// Background tasks (import/export) answer with their current state; short ones usually finish within the call.
const TASK = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false};
const TASK_NOTE = ' Runs as a local task: the result is the task state (pending, running, succeeded; failed/cancelled carry an error with the partial result in details). Poll paperdesk_get_operation until it ends; paperdesk_cancel_operation stops it before the next unit. Send a new request_id (r1.<13-digit Unix milliseconds>.<32 lowercase random hex>; valid for new execution for 30 days) per intended task; retrying the same request_id returns the same operation and never runs it twice.';
const progress = z.object({done: z.number().int().nonnegative(), total: z.number().int().nonnegative(), cancel_requested: z.boolean()}).strict();
const task = z.object({kind: z.enum(['import', 'export', 'translation']), progress, task_status: z.string(), revision: z.string().optional(), replayed: z.boolean().optional()}).passthrough();
// Translation tasks (PD-MCP-008): prepare shows exactly what would be sent; execute/retry may reach a remote service.
const MODES = ['dictionary', 'translate_selection', 'translate_page', 'translate_full'];
const PREPARE = {readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false};
const TRANSLATE = {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true};
const TRANSLATION_NOTE = ' Only for a translation the user asked for. Needs the "read, control and organize" permission and "allow translation tasks" ticked for this connection in PaperDesk settings.';
const TRANSLATION_TASK_NOTE = ' Status: pending or running (poll paperdesk_get_operation; paperdesk_cancel_operation stops before the next unit), succeeded, failed or cancelled (partial results in error.details), or execution_unknown when a request may have reached the service without a confirmed answer; such a unit is never re-sent automatically. Each item gives its unit status and, once saved, the result_id for paperdesk_get_translation. Send a new request_id (r1.<13-digit Unix milliseconds>.<32 lowercase random hex>; valid for new execution for 30 days) per intended run; retrying the same request_id returns the same operation and never sends twice.';
const prepared = z.object({paper_id: id, mode: z.enum(MODES), snapshot_token: z.string().min(1), expires_at: z.number(), executed: z.literal(false),
  service: z.object({id: z.string(), remote: z.boolean()}).passthrough(), target_language: z.string(), source_pages: z.array(pageNumber), skipped_pages: z.array(pageNumber),
  characters: z.number().int().nonnegative(), requests_total: z.number().int().positive(), instructions: z.string().nullable(),
  requests: z.array(z.object({index: z.number().int().positive(), page: z.number().int().nonnegative(), text: z.string()}).strict())}).passthrough();
const translationInput = z.object({paper_id: id, mode: z.enum(MODES), source_refs: z.array(sourceRef).min(1).max(50).optional(),
  page_range: z.object({start: pageNumber, end: pageNumber}).strict().optional(), target_language: z.string().regex(/^[A-Za-z-]{2,12}$/).optional(),
  service: z.string().min(1).max(40).optional()}).strict()
  .refine(value => ['dictionary', 'translate_selection'].includes(value.mode) ? value.source_refs !== undefined && value.page_range === undefined : value.source_refs === undefined,
    'dictionary and translate_selection take source_refs (no page_range); translate_page and translate_full take no source_refs')
  .refine(value => value.mode === 'translate_page' ? value.page_range !== undefined && value.page_range.start === value.page_range.end : value.mode !== 'translate_full' || value.page_range === undefined,
    'translate_page needs page_range with start = end; translate_full takes no range')
  .refine(value => value.mode !== 'dictionary' || value.source_refs?.length === 1, 'dictionary takes exactly one source ref');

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
  ['get_operation', 'Read one of this connection\'s operations by operation_id. Writes are committed synchronously, so a found write is final. Imports, exports and translations report pending, running, cancelling, succeeded, failed or cancelled with progress, revision and their (partial) result; a translation whose request may have reached its service without a confirmed answer is execution_unknown and is never re-sent automatically. Reader commands report pending, waiting_user, running, succeeded, failed, cancelled or execution_unknown, with the reader receipt as result once succeeded. refresh=true only re-reads the reader to reconcile execution_unknown; it never re-executes or re-applies anything.',
    z.object({operation_id: id, refresh: z.boolean().optional()}).strict(),
    z.object({operation_id: id, tool: z.string(), request_id: z.string(), status: z.string(), committed: z.boolean(), created: z.number(), expires_at: z.number(),
      result: object.nullable(), error: error.nullable().optional(), command: object.optional(), progress: progress.optional(), revision: z.string().optional()}).strict(), READ],
  ['get_preferences', 'Read the default translation source, target language, dictionary source and the action after selecting text, with the available choices and a revision for update_preferences. Service addresses, keys and model settings are never returned.',
    z.object({}).strict(), z.object({translation_provider: z.string(), translation_target: z.string(), dictionary_provider: z.string(), selection_action: z.string(),
      revision: z.string(), translation_providers: z.array(object), dictionary_providers: z.array(object), selection_actions: z.array(z.string())}).strict()],
  ['list_readers', 'List the PaperDesk reader tabs that are open and connected on this computer, in the order they opened: reader_id, paper, page, zoom and context_revision. Selection text is never included here. There is no default reader; always pass a reader_id.',
    z.object({}).strict(), z.object({items: z.array(readerSummary), total: z.number().int().nonnegative()}).strict()],
  ['get_reader', 'Read one reader: paper, page, zoom, fit-width, left/right panel layout, right tab and context_revision (needed by navigate_reader/set_reader_layout). Only include_selection=true returns the current text selection, with source_refs into stored page text that create_note accepts; segments that cannot be matched to stored text have source_ref null. Reading never clears the selection or translates.',
    z.object({reader_id: readerId, include_selection: z.boolean().optional()}).strict(),
    readerSummary.extend({layout: object, fit_width: z.boolean(), selection: object.nullable().optional()})],
  ['open_reader', 'Open one paper in a new browser tab of this PaperDesk on this computer. Optional page or source_ref (one of them) sets the position; without them the normal 30-day opening position applies. Only PaperDesk\'s own reader address is opened. If no tab can be opened the result is UI_OPEN_BLOCKED with reader_url/open_url for the user; a link is never reported as an opened reader. On success get_operation returns the new reader_id.' + COMMAND_NOTE,
    z.object({request_id: requestId, paper_id: id, ...target}).strict().refine(value => !(value.page !== undefined && value.source_ref !== undefined), 'Give page or source_ref, not both'),
    command, UI],
  ['navigate_reader', 'Move one reader to a page or to a source_ref (from read_pages, search_text, get_note or get_reader selection) of the paper it shows. expected_context_revision is the context_revision from get_reader; if the user moved or changed the reader since, the result is CONTEXT_CHANGED and nothing moves. Other readers are never affected.' + COMMAND_NOTE,
    z.object({request_id: requestId, reader_id: readerId, expected_context_revision: z.string().min(1), ...target}).strict()
      .refine(value => (value.page === undefined) !== (value.source_ref === undefined), 'Give exactly one of page or source_ref'),
    command, UI],
  ['set_reader_layout', 'Change one reader\'s zoom (40-400) or fit_width (true), left/right panel open state, left_width (at least 180), right_width (at least 280) or right_tab (notes, figures, references, ai, translation, info). Widths use the same available window space as dragging; an unreachable request is not reported as applied. Switching or closing the right panel while the user edits something waits for the user (waiting_user).' + COMMAND_NOTE,
    z.object({request_id: requestId, reader_id: readerId, expected_context_revision: z.string().min(1),
      patch: nonEmpty(z.object({zoom: z.number().int().min(40).max(400).optional(), fit_width: z.literal(true).optional(), left_open: z.boolean().optional(),
        right_open: z.boolean().optional(), left_width: z.number().int().min(180).optional(), right_width: z.number().int().min(280).optional(),
        right_tab: z.enum(['notes', 'figures', 'references', 'ai', 'translation', 'info']).optional()}).strict())
        .refine(value => !(value.zoom !== undefined && value.fit_width !== undefined), 'Give zoom or fit_width, not both')}).strict(),
    command, UI],
  ['update_paper', 'Change only the given metadata fields of one paper in place, with the same field rules as the PaperDesk editor. expected_fields must contain exactly the patched fields with the values you read; a different stored value returns CONFLICT and changes nothing. Tags follow the library rule: trimmed, a leading # dropped, repeats that differ only in case kept once, at most 30 per paper (more is refused, never truncated). Folders use set_paper_folders; reading position, progress and identity cannot be patched.' + WRITE_NOTE,
    z.object({request_id: requestId, paper_id: id, patch: nonEmpty(z.object({title: z.string().optional(), authors: z.array(z.string()).optional(), year: z.string().optional(),
      journal: z.string().optional(), doi: z.string().optional(), abstract: z.string().optional(), tags: z.array(z.string()).optional(),
      status: z.enum(['unread', 'reading', 'done']).optional(), remarks: z.string().optional(), takeaway: z.string().optional(),
      importance: z.number().int().min(0).max(5).optional(), impact_factor: z.string().optional(), quartile: z.string().optional(), metric_year: z.string().optional(),
      keywords: z.array(z.string()).optional(), affiliations: z.array(z.string()).optional()}).strict()),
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
  ['update_preferences', 'Change only translation_provider, translation_target, dictionary_provider or selection_action (translate or toolbar), with the same rules as PaperDesk settings. expected_revision is the revision from get_preferences; if settings changed, CONFLICT and nothing is saved. Saving never runs a lookup or translation.' + WRITE_NOTE,
    z.object({request_id: requestId, patch: nonEmpty(z.object({translation_provider: z.string().min(1).optional(), translation_target: z.string().min(1).optional(),
      dictionary_provider: z.string().min(1).optional(), selection_action: z.enum(['translate', 'toolbar']).optional()}).strict()), expected_revision: z.string().min(1)}).strict(), written, CHANGE],
  ['import_pdf', 'Import 1-100 PDF files from the import directories the user allowed for this connection in PaperDesk settings (absolute local paths; no URLs, no other folders; symbolic links that leave an allowed directory are refused). Uses PaperDesk\'s own import: same bytes return the existing paper as duplicate, optional folder_ids are added, and attach_to (single path only) fills an existing record that has no PDF. Each file is reported in order as imported, attached, duplicate, needs_user (same bytes already belong to another paper; nothing was attached), failed with an error code, or not_started after a cancel. Needs the "read, control and organize" permission and at least one import directory.' + TASK_NOTE,
    z.object({request_id: requestId, paths: z.array(z.string().min(1).max(4096)).min(1).max(100).refine(values => new Set(values).size === values.length, 'Values must be unique'),
      folder_ids: uniqueIds.max(100).optional(), attach_to: id.optional()}).strict()
      .refine(value => value.attach_to === undefined || value.paths.length === 1, 'attach_to takes exactly one path'),
    task, TASK],
  ['export', 'Export into a PaperDesk-managed artifact (never a caller-chosen path) that this connection reads back through the returned paperdesk://artifacts/ URI (or its part_uris, in order, when larger than one read). kind: original_pdf (imported bytes), annotated_pdf, notes_markdown, notes_html, bilingual_pdf (needs batch of this paper from list_translations), table_csv (needs figure_id of a table), bibtex (1-100 papers in the given order); every other kind takes exactly one paper. ris is not available yet and returns UNSUPPORTED_CAPABILITY. The result carries artifact_id, uri, filename, mime_type, bytes, sha256, the actual scope/completeness and expires_at (30 days). Nothing is sent anywhere and the library is not changed.' + TASK_NOTE,
    z.object({request_id: requestId, kind: z.enum(['original_pdf', 'annotated_pdf', 'notes_markdown', 'notes_html', 'bibtex', 'ris', 'bilingual_pdf', 'table_csv']),
      paper_ids: uniqueIds.min(1).max(100), batch: id.optional(), figure_id: id.optional()}).strict()
      .refine(value => (value.kind === 'bilingual_pdf') === (value.batch !== undefined), 'batch is required for bilingual_pdf and not accepted otherwise')
      .refine(value => (value.kind === 'table_csv') === (value.figure_id !== undefined), 'figure_id is required for table_csv and not accepted otherwise'),
    task, TASK],
  ['cancel_operation', 'Ask PaperDesk to cancel one of this connection\'s operations and report its true state: a task not yet started is cancelled; a running import, export or translation stops before the next unit and keeps finished items (operation_status cancelling, then cancelled via get_operation, or execution_unknown if the translation request in flight got no confirmed answer); a reader command is cancelled only before the reader starts applying it; completed writes are already committed and cannot be undone by cancelling.',
    z.object({operation_id: id}).strict(),
    z.object({operation_id: id, operation_kind: z.string(), operation_status: z.string(), cancelled: z.boolean(), stopping: z.boolean(), message: z.string()}).strict(),
    {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false}],
  ['prepare_translation', 'Prepare one translation without sending anything. mode: dictionary (exactly one source_ref to a word or short phrase, at most 8 words), translate_selection (source_refs from read_pages, search_text, get_note or get_reader selection; line breaks are sent as spaces), translate_page (page_range with start = end) or translate_full (no range: PaperDesk expands the whole paper and reports source_pages and skipped_pages). Optional service (choices in get_preferences; default is the user\'s default) and target_language (default from settings); an unusable service is refused, never switched. Returns the actual service, whether it is local or remote, the complete text of every request and a snapshot_token valid for 15 minutes. Ordinary questions are not translations.' + TRANSLATION_NOTE,
    translationInput, prepared, PREPARE],
  ['execute_translation', 'Run a prepared translation exactly as prepare_translation showed it. Local and remote services are called directly: no PaperDesk preview, Send click or open reader page is needed. Results are saved to the paper\'s translation history like translations made in PaperDesk. A snapshot runs at most once; settings changed since prepare return CONFLICT and nothing is sent.' + TRANSLATION_NOTE + TRANSLATION_TASK_NOTE,
    z.object({request_id: requestId, snapshot_token: z.string().min(1).max(128)}).strict(), task, TRANSLATE],
  ['retry_translation', 'Explicitly retry an ended translation operation with its original service, language and source (they cannot be changed; changed settings return CONFLICT). expected_revision is the revision from get_operation. scope failed_units sends only units that failed or never started and reuses the successful results in the same batch; whole_request translates everything again into a new batch. Units with an unknown outcome are never re-sent: failed_units skips them, and whole_request is refused (CONFIRMATION_REQUIRED) while any exist. Returns a new operation_id whose result has retry_of.' + TRANSLATION_NOTE + TRANSLATION_TASK_NOTE,
    z.object({request_id: requestId, operation_id: id, expected_revision: z.string().min(1), scope: z.enum(['failed_units', 'whole_request'])}).strict(), task, TRANSLATE],
];

export const RESOURCE_TEMPLATES = [
  ['paperdesk://papers/{paper_id}/metadata', 'paper_metadata', 'Paper metadata, revision and reader URL (same as paperdesk_get_paper).', 'paperdesk_get_paper'],
  ['paperdesk://papers/{paper_id}/pages/{page}', 'paper_page_text', 'Stored extracted text of one 1-based page, up to 50000 code points, with its snapshot ref.', 'paperdesk_read_pages'],
  ['paperdesk://papers/{paper_id}/notes/{note_id}', 'paper_note', 'One note of this paper with complete content and source refs (same as paperdesk_get_note).', 'paperdesk_get_note'],
  ['paperdesk://papers/{paper_id}/translations/{result_id}', 'paper_translation', 'One stored translation result of this paper (same as paperdesk_get_translation).', 'paperdesk_get_translation'],
].map(([uriTemplate, name, description, tool]) => ({uriTemplate, name, description, mimeType: 'application/json', tool})).concat([
  ['paperdesk://artifacts/{artifact_id}', 'export_artifact', 'The bytes of one export artifact of this connection (from paperdesk_export), up to 8 MiB; larger artifacts are read through their part URIs.'],
  ['paperdesk://artifacts/{artifact_id}/parts/{part}', 'export_artifact_part', 'One 8 MiB part (1-based) of a larger export artifact of this connection; concatenate the parts in order and compare sha256.'],
].map(([uriTemplate, name, description]) => ({uriTemplate, name, description, tool: 'paperdesk_export'})));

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
