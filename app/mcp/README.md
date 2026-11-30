# PaperDesk MCP stdio adapter

This directory has its own exact npm lock. It uses the official MCP server/client SDK 2.4.0 and Zod 4.2.0. Node 20.3 or newer is required; the installed SDK's own minimum is Node 20. The additional requirement covers the adapter's abort-signal composition.

Install with `npm ci --ignore-scripts` in this directory. Start the actual installed Node executable with the absolute path to `server.mjs`; the working directory does not matter. PaperDesk's connection configuration supplies `PAPERDESK_ORIGIN` (literal loopback origin) and `PAPERDESK_MCP_TOKEN` (paired secret) through the environment. The adapter does not enable MCP, generate a pairing, start PaperDesk, open a database, or configure another application. Generate a real configuration explicitly in the PaperDesk settings UI; do not put a token in shell arguments or committed files.

Each connection has the permission the user chose in PaperDesk settings: **read** or **organize** ("read, control and organize"). Tool arguments can never widen it; narrowing in settings applies to the next call.

Read tools (both permissions):

- `paperdesk_get_status`, `paperdesk_list_papers`, `paperdesk_get_paper`, `paperdesk_list_folders`, `paperdesk_list_notes`, `paperdesk_get_note`
- `paperdesk_read_pages` (1–5 stored text pages, default 20000 / maximum 50000 Unicode code points, cursor continuation)
- `paperdesk_search_text` (every case-insensitive literal match with page, context and `source_ref {ref,start,end}`; no coordinates)
- `paperdesk_list_figures`, `paperdesk_get_figure` (catalog data and table cells; images are not published), `paperdesk_list_references` (PDF text and links only, no online lookup), `paperdesk_list_attachments` (metadata only), `paperdesk_list_translations`, `paperdesk_get_translation` (stored results; never calls a provider)
- `paperdesk_get_operation` (this connection's own write operations)

Write tools (organize only; each takes a `request_id` in the current timestamped form below):

- `paperdesk_update_paper` (patch + `expected_fields`, the same field rules and compare-and-swap as the web editor; `authors` is an array of name strings; no position/progress/identity fields)
- `paperdesk_create_folder`, `paperdesk_update_folder` (`expected_revision`), `paperdesk_set_paper_folders` (add/remove/replace for 1–100 papers with `expected_revisions`; all or nothing)
- `paperdesk_create_note` (sources only through returned refs; the server copies the real text), `paperdesk_update_note` / `paperdesk_delete_note` (`expected_revision`), `paperdesk_replay_note_change` (undo/redo on the history shared with the web page, `expected_history_revision`)

Translation tools (organize **and** "allow translation tasks" ticked for the connection in settings; only for a translation the user asked for):

- `paperdesk_prepare_translation` (mode `dictionary` with one `source_ref` to a word or short phrase, `translate_selection` with `source_refs`, `translate_page` with `page_range` start = end, or `translate_full` without any range; optional `service` and `target_language`). Builds the same reviewed snapshot as the web and returns the actual service, local/remote, the complete text of every request and a 15-minute `snapshot_token`. Nothing is sent.
- `paperdesk_execute_translation` (`request_id`, `snapshot_token`) runs that snapshot once as a background task, calling local and remote services directly (no PaperDesk preview, Send or open reader page). Results are saved to the paper's translation history.
- `paperdesk_retry_translation` (`request_id`, `operation_id`, `expected_revision`, `scope` `failed_units` | `whole_request`) retries an ended translation with the original service, language and source and returns a new operation with `retry_of`.
- Units in flight without a confirmed answer (read timeout, dropped connection, PaperDesk restart) make the task `execution_unknown`; they are never re-sent automatically, and `whole_request` is refused while any exist.

Each write runs the web's own business transaction and records its operation in the same SQLite transaction (`mcp_operations`). Retrying the same connection, `request_id` and arguments returns the same `operation_id` and stored result (`replayed: true`) without writing again; the same key with different arguments is `CONFLICT` (`REQUEST_ID_REUSED`). Finished operations, results and their keys are removed after 30 continuous days from completion; active tasks remain. A missing key cannot start work once its embedded creation time is 30 days old. No permanent tombstone remains. A failed write is rolled back and leaves no operation. Open PaperDesk pages are not pushed a change notification yet; they show MCP writes after their next reload.

Resource templates (listed only when the matching tool is granted; `resources/list` is empty because concrete URIs come from tools): `paperdesk://papers/{paper_id}/metadata`, `paperdesk://papers/{paper_id}/pages/{page}`, `paperdesk://papers/{paper_id}/notes/{note_id}`, `paperdesk://papers/{paper_id}/translations/{result_id}`. Each read goes through the same backend tool, permission and size limit; a note or translation must belong to the paper in its URI.

Discovery is the intersection of this catalog and current backend authorization. Both discovery and calls recheck the authenticated backend. Approval-gated changes (`prepare_change`/`commit_change`) and figure images are not published. Filtering, opaque pagination cursors, provenance and revisions are produced by the same running PaperDesk backend; the adapter does not manufacture snapshots or silently truncate results. Response bodies over 16 MiB fail with `LIMIT_EXCEEDED`.

The main process reserves stdout exclusively for SDK protocol messages and uses the SDK's standard protocol negotiation. `probe.mjs` is a separate settings diagnostic: it starts the main process through the official SDK, discovers tools, calls `paperdesk_get_status`, and writes exactly one JSON result. It runs against the paired running backend, has an eleven-second deadline and cleans up its child; it never tests a translation provider. Its output contains no token.

Run `npm test` for pure-client and official-SDK stdio tests. Those tests bind a temporary loopback synthetic backend and require an environment that permits localhost sockets; no real PaperDesk library or provider is used. `tests/realBackend.mjs` is an explicit integration runner for a separately created synthetic library and ephemeral pairing, not an automatic test against the user's installation. Source and protocol tests do not constitute acceptance in a user MCP host.

Current request identity: `r1.<13-digit Unix milliseconds>.<32 lowercase random hex>`. Generate it once per intended action, for example `"r1." + Date.now() + "." + crypto.randomUUID().replaceAll("-", "")`, and reuse the exact value on retries. Future or 30-day-old unknown keys cannot execute. Current reader URLs use the stable `paper_id`; retired six-letter addresses are invalid.
