# PaperDesk MCP stdio adapter

This directory has its own exact npm lock. It uses the official MCP server/client SDK 2.4.0 and Zod 4.2.0. Node 20.3 or newer is required; the installed SDK's own minimum is Node 20. The additional requirement covers the adapter's abort-signal composition.

Install with `npm ci --ignore-scripts` in this directory. Start the actual installed Node executable with the absolute path to `server.mjs`; the working directory does not matter. PaperDesk's connection configuration supplies `PAPERDESK_ORIGIN` (literal loopback origin) and `PAPERDESK_MCP_TOKEN` (paired secret) through the environment. The adapter does not enable MCP, generate a pairing, start PaperDesk, open a database, or configure another application. Generate a real configuration explicitly in the PaperDesk settings UI; do not put a token in shell arguments or committed files.

The first implemented subset is read-only:

- `paperdesk_get_status`
- `paperdesk_list_papers`
- `paperdesk_get_paper`
- `paperdesk_list_notes`
- `paperdesk_get_note`

Discovery is the intersection of this catalog and current backend authorization. Both discovery and calls recheck the authenticated backend. Reader control, writing, translation execution, export and resources are not published. Filtering, opaque pagination cursors, provenance and revisions are produced by the same running PaperDesk backend; the adapter does not manufacture snapshots or silently truncate results. Response bodies over 16 MiB fail with `LIMIT_EXCEEDED`.

The main process reserves stdout exclusively for SDK protocol messages and uses the SDK's standard protocol negotiation. `probe.mjs` is a separate settings diagnostic: it starts the main process through the official SDK, discovers tools, calls `paperdesk_get_status`, and writes exactly one JSON result. It runs against the paired running backend, has an eleven-second deadline and cleans up its child; it never tests a translation provider. Its output contains no token.

Run `npm test` for pure-client and official-SDK stdio tests. Those tests bind a temporary loopback synthetic backend and require an environment that permits localhost sockets; no real PaperDesk library or provider is used. `tests/realBackend.mjs` is an explicit integration runner for a separately created synthetic library and ephemeral pairing, not an automatic test against the user's installation. Source and protocol tests do not constitute acceptance in a user MCP host.
