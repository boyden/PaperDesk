# PaperDesk application

Project entry and Git workflow: [../README.md](../README.md).

Run commands in this directory:

```sh
./setup.command
python3 run.py start
python3 run.py status
python3 scripts/qa/run_qa.py smoke
```

Maintained product and interaction documents are in [../docs/](../docs/).
Personal data remains in `data/` and is excluded from Git. Dependencies,
`dist/`, and `web/public/pdfjs/` are generated locally. Historical QA output
is written directly to repository `archive/qa/runs/`, created when needed.

Do not store credentials, private papers, screenshots or run reports in source
folders. Add a small synthetic test fixture only when it is needed by a test.

## Directory layout

The layout follows ADR-08 (`docs/architecture/08-app-layout.md`); boundaries are
checked by tests that run in `scripts/qa/run_qa.py full`.

| Path | What it is |
|---|---|
| `backend/` | The local FastAPI server: `app.py` assembly, `context.py`, and one package per domain (`library`, `reading`, `notes`, `translation`, `analysis`, `settings`, `storage`, `shared`). See ADR-07. |
| `backend/integrations/` | **Server-side** entry adapters: `mcp/` (MCP tools), `extension/` (browser-extension pairing and import), `readpaper/` (ReadPaper import). |
| `extension/` | The **client**: the Chrome MV3 browser extension that talks to `backend/integrations/extension`. |
| `mcp/` | The **client**: the MCP stdio server an AI client launches; it calls `backend/integrations/mcp` over HTTP. Its own tests live in `mcp/tests/`. |
| `web/src/` | The React frontend. `app/` is only the shell, routes and global styles; features are `library/`, `reader/`, `notes/`, `translation/`, `settings/`; `viewer/` is the PDF.js layer; `shared/` holds code used by two or more features. Dependencies go one way: app → features → shared (checked by `tests/web/architecture.test.mjs`). |
| `web/src/reader/` | The reading screen. On the server it is served by two domains: `backend/reading` (positions, pages, selection) and `backend/analysis` (figures and references). |
| `tests/backend/`, `tests/web/`, `tests/extension/` | Python, frontend and extension tests; `tests/fixtures/` and `tests/helpers/` are shared. `tests/backend/conftest.py` refuses to run against the real library in `data/`. |
| `scripts/build/` | Build helpers: PDF.js asset copy (run by `npm run build`) and brand assets. |
| `scripts/qa/` | `run_qa.py` (the QA runner) and its network-guard pytest plugin. |
| `scripts/maintenance/` | Data tools kept for helpers: ReadPaper import and annotation migration, reading-position review. Read-only by default; they never write business tables directly. |
| `data/`, `dist/` | Local runtime data and the built frontend (not in Git). |
