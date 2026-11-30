"""Source checks for the backend boundaries of ADR-07 (architecture 07 D3/D6) that imports alone cannot show.

- The entry adapters in `backend/integrations` touch only their own state tables in SQL; business tables are read
  and written through the owning domain's public functions.
- No `routes.py` runs SQL.
- No business domain or storage module imports `backend.integrations`.
- The pure-rule modules import no database or web framework and no backend module that is not itself pure, and read
  no clock (time.time, time.monotonic, datetime.now/utcnow/today, date.today, ...); parsing a recorded time
  (datetime.fromisoformat) is allowed.
- Business domains (except their routes.py) and context.py import no web framework; they raise domain errors
  (backend.shared.errors, D8), and no entry adapter catches HTTPException.
- Every routes.py imports only the web framework, the few stdlib modules request/response shaping needs and its own
  domain (D9 whitelist), so resource libraries (PDF, HTTP client, database, archives, clock, randomness) and other
  domains' modules stay out of routes.
- Every SQL write (INSERT, UPDATE, DELETE, REPLACE) is in a file of the table's owner (D10 ownership table below);
  the reading-position columns of `papers` are updated only by reading. A write whose table is built at run time
  writes only the tables of its module's BACKUP_TABLES, all owned by that domain.
- Other domains and the entry adapters import only a domain's public modules (D11), as listed in PUBLIC_MODULES of
  the domain's `__init__.py` with the reason for each; app.py and context.py are the assembly and exempt.
- The tools under `app/scripts/` are an outer layer like the entry adapters (architecture 08 E4): they own no table,
  so they run no SQL write at all, and they import only a domain's public modules (D10, D11).

This is a heuristic over source text: SQL is found in every string literal (multi-line strings, module constants and
f-string parts included) by the table name after FROM/JOIN/INTO/UPDATE/TABLE. Import direction is checked by
import-linter (app/.importlinter, run by `scripts/qa/run_qa.py full`); this test covers what import-linter cannot.
"""
import ast
import re
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2] / 'backend'
# Build, QA and maintenance tools (architecture 08 E4); an outer layer checked like the entry adapters.
SCRIPTS = Path(__file__).resolve().parents[2] / 'scripts'
INTEGRATIONS = BACKEND / 'integrations'
DOMAINS = ('library', 'reading', 'notes', 'translation', 'analysis', 'settings', 'storage')

# Each adapter's own state tables: idempotency ledgers and task records of that entry, not business data.
ALLOWED_ADAPTER_TABLES = {
    # The old task/unit tables and SQLite catalogue are read only for their one-time adapter migration;
    # domain tasks are authoritative afterwards (test_remote_translation_lifecycle proves the old tables drop).
    'mcp': {'mcp_operations', 'mcp_tasks', 'mcp_artifacts', 'mcp_reader_commands', 'mcp_translation_bindings',
            'mcp_translation_tasks', 'mcp_translation_units', 'sqlite_master'},
    # extension_imports_next exists only while the one-time ledger rebuild runs; sqlite_master is SQLite's catalog.
    'extension': {'extension_imports', 'extension_imports_next', 'sqlite_master'},
    # The archived ReadPaper sources and their conversion ledger belong to the library (library.readpaper_sources).
    'readpaper': set(),
}
# Modules designed as pure rules (their docstrings say so): values in, decisions out. The domain errors they raise are pure too.
PURE_RULE_MODULES = ('notes/rules.py', 'reading/rules.py', 'reading/opening_position.py', 'library/rules.py', 'shared/errors.py')
IMPURE_IMPORTS = {'sqlite3', 'fastapi', 'starlette'}
# Clock reads a pure module must not make (it takes the time from its caller); parsing or formatting a given time is fine.
CLOCK_READS = {'time.' + name for name in ('time', 'time_ns', 'monotonic', 'monotonic_ns', 'perf_counter', 'perf_counter_ns',
                                          'process_time', 'process_time_ns', 'localtime', 'gmtime', 'ctime', 'asctime', 'strftime')}
CLOCK_READS |= {'datetime.datetime.now', 'datetime.datetime.utcnow', 'datetime.datetime.today', 'datetime.date.today'}
TABLE = re.compile(r'\b(?:FROM|JOIN|INTO|UPDATE|TABLE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?)\s+([A-Za-z_][A-Za-z0-9_]*)')


def strings(path):
    """Every string literal in the module, f-string parts included."""
    tree = ast.parse(path.read_text(), str(path))
    return [node.value for node in ast.walk(tree) if isinstance(node, ast.Constant) and isinstance(node.value, str)]


def adapter_tables():
    found = {}
    for path in sorted(INTEGRATIONS.rglob('*.py')):
        adapter = path.relative_to(INTEGRATIONS).parts[0]
        if adapter == '__init__.py':
            continue
        for text in strings(path):
            for name in TABLE.findall(text):
                found.setdefault(adapter, {}).setdefault(name, set()).add(path.relative_to(BACKEND).as_posix())
    return found


def test_every_adapter_package_is_listed():
    packages = {p.name for p in INTEGRATIONS.iterdir() if p.is_dir() and (p / '__init__.py').exists()}
    assert packages == set(ALLOWED_ADAPTER_TABLES)


def test_adapters_touch_only_their_own_tables_in_sql():
    found = adapter_tables()
    foreign = {adapter: {name: sorted(files) for name, files in tables.items() if name not in ALLOWED_ADAPTER_TABLES[adapter]}
               for adapter, tables in found.items()}
    assert not any(foreign.values()), 'business tables in adapter SQL; call the owning domain instead: %r' % foreign
    # The check sees the ledgers it should, so a broken pattern cannot pass silently.
    assert {'mcp_operations', 'mcp_tasks'} <= set(found['mcp']) and 'extension_imports' in found['extension']


def test_routes_run_no_sql():
    offenders = [p.relative_to(BACKEND).as_posix() for p in sorted(BACKEND.rglob('routes.py')) if 'execute(' in p.read_text()]
    assert offenders == []


def test_domains_do_not_import_adapters():
    offenders = [p.relative_to(BACKEND).as_posix() for domain in DOMAINS for p in sorted((BACKEND / domain).rglob('*.py'))
                 if 'backend.integrations' in p.read_text()]
    assert offenders == []


def imported_modules(path):
    """Absolute names of every module the file imports (relative imports resolved against its package)."""
    package = ('backend.' + '.'.join(path.relative_to(BACKEND).parts[:-1])).rstrip('.') if path.is_relative_to(BACKEND) else ''
    names = []
    for node in ast.walk(ast.parse(path.read_text(), str(path))):
        if isinstance(node, ast.Import):
            names += [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            base = node.module or ''
            if node.level:
                parent = package.split('.')[:len(package.split('.')) - node.level + 1]
                base = '.'.join(parent + ([base] if base else []))
            names += [base] + [base + '.' + alias.name for alias in node.names]
    return names


def clock_reads(path=None, source=None):
    """Every reference to a CLOCK_READS function in the module, by its full name (import aliases resolved), in order."""
    tree = ast.parse(source if source is not None else path.read_text(), str(path))
    aliases = {}  # local name -> full dotted name
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                aliases[alias.asname or alias.name.split('.')[0]] = alias.name if alias.asname else alias.name.split('.')[0]
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            for alias in node.names:
                aliases[alias.asname or alias.name] = node.module + '.' + alias.name

    def full(node):
        if isinstance(node, ast.Name):
            return aliases.get(node.id)
        if isinstance(node, ast.Attribute):
            base = full(node.value)
            return base and base + '.' + node.attr
        return None
    found = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.Name, ast.Attribute)) and (name := full(node)) in CLOCK_READS:
            found.append((node.lineno, node.col_offset, name))
    return [name for _, _, name in sorted(found)]


def test_pure_rule_modules_import_no_io():
    pure = {'backend.' + m[:-3].replace('/', '.') for m in PURE_RULE_MODULES}
    offenders = {}
    for module in PURE_RULE_MODULES:
        for name in imported_modules(BACKEND / module):
            impure = name.split('.')[0] in IMPURE_IMPORTS
            # A backend import must be a pure module (or its package, or a name inside it), so the rule cannot be
            # bypassed through another backend module.
            foreign = name.startswith('backend.') and not any(
                name == p or p.startswith(name + '.') or name.startswith(p + '.') for p in pure)
            if impure or foreign:
                offenders.setdefault(module, []).append(name)
        offenders.setdefault(module, []).extend(clock_reads(BACKEND / module))
        if not offenders[module]:
            del offenders[module]
    assert offenders == {}
    # The clock check sees a clock read, so a broken walk cannot pass silently.
    sample = 'import time\nfrom datetime import datetime as dt, date\nx = (time.time(), dt.now(), date.today(), dt.fromisoformat(s))\n'
    assert clock_reads(source=sample) == ['time.time', 'datetime.datetime.now', 'datetime.date.today']


def test_domains_raise_domain_errors_not_http():
    """ADR-07 D8: the web framework stays in routes.py, app.py and the adapters' own HTTP endpoints."""
    files = [p for domain in DOMAINS + ('shared',) for p in sorted((BACKEND / domain).rglob('*.py')) if p.name != 'routes.py']
    offenders = sorted({p.relative_to(BACKEND).as_posix() for p in files + [BACKEND / 'context.py']
                        for name in imported_modules(p) if name.split('.')[0] in {'fastapi', 'starlette'}})
    assert offenders == []
    catching = [p.relative_to(BACKEND).as_posix() for p in sorted(INTEGRATIONS.rglob('*.py')) if 'except HTTPException' in p.read_text()]
    assert catching == []


# D9: what a routes.py may import besides its own package. Each entry is the module or a prefix of it.
ROUTES_ALLOWED_IMPORTS = (
    'fastapi',                # routing, request parameters, UploadFile, responses
    'starlette.background',   # BackgroundTask: remove the backup's temporary directory after the response is sent
    'typing',                 # Optional query parameters
    'urllib.parse',           # quote: the RFC 5987 Content-Disposition filename of an attachment download
    'backend.shared.errors',  # domain errors, should a route raise one for a request check
)


def test_routes_import_only_the_web_framework_and_their_own_domain():
    """ADR-07 D9: a route parses the request, calls one function of its own domain and wraps the response."""
    routes = sorted(BACKEND.rglob('routes.py'))
    offenders = {}
    for path in routes:
        own = 'backend.' + '.'.join(path.relative_to(BACKEND).parts[:-1])
        for name in imported_modules(path):
            if not any(name == m or name.startswith(m + '.') for m in ROUTES_ALLOWED_IMPORTS + (own,)):
                offenders.setdefault(path.relative_to(BACKEND).as_posix(), []).append(name)
    assert offenders == {}
    # The check sees every routes.py, each importing the framework, so a broken walk cannot pass silently.
    assert len(routes) >= 7 and all('fastapi' in imported_modules(p) for p in routes)


# D10: the owner of every table. Business domains from architecture 07 D10, plus paper_sources (library.service
# records where a paper's PDF came from) and the analysis cache tables results/quarantine (analysis-cache.sqlite3).
# storage's one-time upgrades may write any table (architecture 05 section 1); adapter ledgers are ALLOWED_ADAPTER_TABLES.
TABLE_OWNERS = {
    'library': {'papers', 'folders', 'folder_order', 'paper_folders', 'paper_number_reservations', 'library_uploads', 'sidebar_order', 'page_text',
                'readpaper_sources', 'readpaper_migrations', 'paper_sources', 'paper_citations'},
    'reading': {'reading_activity'},
    'notes': {'notes', 'note_history', 'note_creation_receipts', 'attachments', 'translation_task_notes', 'translation_task_note_members', 'note_origins', 'ai_answer_notes', 'ai_note_sources'},
    'translation': {'translations', 'translation_batches', 'translation_jobs', 'translation_job_units', 'translation_history_upgrades', 'chats',
                    'ai_context_snapshots', 'ai_paper_summaries', 'ai_turns', 'remote_translation_tasks', 'remote_translation_units'},
    'analysis': {'figure_regions', 'results', 'analysis_deletions', 'quarantine'},
    'storage': {'schema_upgrades', 'library_identity', 'restore_source_bindings', 'retention_files'},
    'settings': {'restore_operations'},
    **ALLOWED_ADAPTER_TABLES,
}
# The reading-position columns of papers: written only by reading (reading.service.store_position), together with
# the status change of a first saved position (D10's one listed exception).
READING_POSITION_COLUMNS = {'page', 'read_offset', 'reading_progress', 'last_read_at', 'read_position_known', 'read_position_evidence'}
# A write statement in a string literal. Upper case only, so prose in docstrings is not SQL; `DO UPDATE` is the upsert
# clause of an INSERT. The table is missing when the literal ends after the keyword (a table chosen at run time).
WRITE = re.compile(r'(?<!DO )\b(?P<verb>INSERT(?:\s+OR\s+[A-Z]+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+[A-Z]+)?|DELETE\s+FROM)'
                   r'(?:\s+(?P<table>[A-Za-z_][A-Za-z0-9_]*)|\s*$)(?P<rest>.*)', re.S)


# papers UPDATEs whose SET columns are built at run time, and the name of the field list each takes its columns from;
# the list must name no reading-position column. records.py: update_paper_transaction sets only the body fields in
# `allowed` (it rejects the position columns outright); bulk_update sets status and tags, the only values its one
# caller library.service.bulk lets through. metadata_repair.py: the Crossref fields in FIELDS.
RUNTIME_PAPER_UPDATES = {'library/records.py': 'allowed', 'library/metadata_repair.py': 'FIELDS'}


def assigned_strings(path, name):
    """Every string in the values assigned to `name` anywhere in the file (empty when name is None or never assigned)."""
    found = set()
    for node in ast.walk(ast.parse(path.read_text(), str(path))):
        if name and isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == name for target in node.targets):
            found |= {n.value for n in ast.walk(node.value) if isinstance(n, ast.Constant) and isinstance(n.value, str)}
    return found


def file_owner(path):
    """The domain or adapter a backend file belongs to, 'scripts' for a tool under app/scripts, or None for the
    assembly (app.py, context.py)."""
    if path.is_relative_to(SCRIPTS):
        return 'scripts'
    parts = path.relative_to(BACKEND).parts
    if parts[0] == 'integrations':
        return parts[1] if len(parts) > 2 else None
    return parts[0] if len(parts) > 1 else None


def module_constant(path, name):
    """A module-level literal constant of the file, or None unless it is assigned exactly once, to a literal."""
    values = [node.value for node in ast.walk(ast.parse(path.read_text(), str(path)))
              if isinstance(node, (ast.Assign, ast.AugAssign, ast.AnnAssign))
              and any(isinstance(target, ast.Name) and target.id == name for target in getattr(node, 'targets', [getattr(node, 'target', None)]))]
    try:
        return ast.literal_eval(values[0]) if len(values) == 1 else None
    except ValueError:
        return None


def sql_writes(path):
    """(verb, table or None, the literal's text after the table) of every write statement in the file's string literals."""
    return [(m['verb'], m['table'], m['rest']) for text in strings(path) for m in WRITE.finditer(text)]


def checked_files():
    """Every backend module and every Python tool under app/scripts, with the path reported for it."""
    return [(p, p.relative_to(BACKEND).as_posix()) for p in sorted(BACKEND.rglob('*.py'))] + \
           [(p, 'scripts/' + p.relative_to(SCRIPTS).as_posix()) for p in sorted(SCRIPTS.rglob('*.py'))]


def write_ownership_violations():
    owners = {table: owner for owner, tables in TABLE_OWNERS.items() for table in tables}
    offenders, seen = [], 0
    for path, rel in checked_files():
        owner = file_owner(path)
        for verb, table, rest in sql_writes(path):
            seen += 1
            if owner == 'scripts':
                # A tool owns no table: it writes through the owning domain's public functions (architecture 08 E4).
                offenders.append(f'{rel}: {verb} {table} in a script; call the owning domain instead')
                continue
            if owner == 'storage':
                continue  # one-time upgrades and the startup schema copy may write any table (D10)
            if table is None:
                runtime = module_constant(path, 'BACKUP_TABLES')
                if not runtime or any(owners.get(t) != owner for t in runtime):
                    offenders.append(f'{rel}: {verb} into a run-time table outside BACKUP_TABLES of {owner}: {runtime!r}')
                continue
            if table == 'papers' and verb.startswith('UPDATE'):
                assignments = rest.split(' WHERE ')[0]
                columns = set(re.findall(r'([A-Za-z_]+)\s*=', assignments))
                dynamic = not columns
                if owner == 'reading':
                    if dynamic or not columns <= READING_POSITION_COLUMNS | {'status'}:
                        offenders.append(f'{rel}: reading updates papers columns it does not own: {sorted(columns)}')
                    continue
                if columns & READING_POSITION_COLUMNS:
                    offenders.append(f'{rel}: {owner} updates reading-position columns {sorted(columns & READING_POSITION_COLUMNS)}')
                if dynamic:
                    fields = assigned_strings(path, RUNTIME_PAPER_UPDATES.get(rel))
                    if not fields or fields & READING_POSITION_COLUMNS:
                        offenders.append(f'{rel}: run-time papers UPDATE whose column list is not a reviewed field list: {sorted(fields)}')
            if owners.get(table) != owner:
                offenders.append(f'{rel}: {verb} {table} (owner {owners.get(table)}, writer {owner})')
    return offenders, seen


def test_writes_only_by_the_table_owner():
    """ADR-07 D10: each table (and the reading-position columns of papers) is written only by its owner."""
    offenders, seen = write_ownership_violations()
    assert offenders == []
    # The check sees the writes it should, so a broken pattern cannot pass silently; it reads the scripts too.
    assert seen > 100 and any(rel.startswith('scripts/maintenance/') for _, rel in checked_files())
    writers = {file_owner(p) for p in BACKEND.rglob('*.py') for _ in sql_writes(p)}
    assert {'library', 'reading', 'notes', 'translation', 'analysis', 'storage', 'mcp', 'extension'} <= writers


def test_restore_merges_every_table_through_its_owner():
    """settings/restore.py hands each backup table to its owner's merge (D10); none is left unowned or doubly owned."""
    from backend.settings import restore
    owned = [t for owner in (restore.library_service, restore.notes_service, restore.translation_service,
                             restore.reading_service, restore.analysis_service) for t in owner.BACKUP_TABLES]
    assert sorted(owned) == sorted(restore.TABLES) and len(set(owned)) == len(owned)
    writes = sql_writes(BACKEND / 'settings' / 'restore.py')
    assert writes and {table for _, table, _ in writes} == {'restore_operations'}, 'settings may write its own commit receipts, never merge another domain’s rows itself'


def public_modules():
    """PUBLIC_MODULES of every domain's __init__.py (D11), the single list the check and the docstrings share."""
    result = {}
    for domain in DOMAINS:
        listed = module_constant(BACKEND / domain / '__init__.py', 'PUBLIC_MODULES')
        assert listed is not None, domain + '/__init__.py lists no PUBLIC_MODULES'
        missing = [m for m in listed if not (BACKEND / domain / (m + '.py')).exists()]
        assert missing == [], (domain, missing)
        result[domain] = set(listed)
    return result


def private_imports():
    public = public_modules()
    offenders, seen, scripts_seen = [], 0, 0
    for path, rel in checked_files():
        owner = file_owner(path)
        if owner is None:
            continue  # app.py and context.py assemble the application (D11)
        own = owner if owner in DOMAINS else 'outer'  # entry adapters and scripts own no domain
        for name in imported_modules(path):
            parts = name.split('.')
            if len(parts) < 3 or parts[0] != 'backend' or parts[1] not in DOMAINS or parts[1] == own:
                continue
            seen += 1
            scripts_seen += owner == 'scripts'
            if parts[2] not in public[parts[1]]:
                offenders.append(f'{rel} imports {name}')
    return sorted(set(offenders)), seen, scripts_seen


def test_other_domains_import_only_public_modules():
    """ADR-07 D11: other domains and the entry adapters import only the modules a domain lists as public."""
    offenders, seen, scripts_seen = private_imports()
    assert offenders == []
    # The check sees the cross-domain imports it should, scripts included, so a broken walk cannot pass silently.
    assert seen > 50 and scripts_seen >= 1
