"""Source checks for the backend boundaries of ADR-07 (architecture 07 D3/D6) that imports alone cannot show.

- The entry adapters in `backend/integrations` touch only their own state tables in SQL; business tables are read
  and written through the owning domain's public functions.
- No `routes.py` runs SQL.
- No business domain or storage module imports `backend.integrations`.
- The pure-rule modules import no database, web framework or clock, and no backend module that is not itself pure.
- Business domains (except their routes.py) and context.py import no web framework; they raise domain errors
  (backend.shared.errors, D8), and no entry adapter catches HTTPException.
- Every routes.py imports only the web framework, the few stdlib modules request/response shaping needs and its own
  domain (D9 whitelist), so resource libraries (PDF, HTTP client, database, archives, clock, randomness) and other
  domains' modules stay out of routes.

This is a heuristic over source text: SQL is found in every string literal (multi-line strings, module constants and
f-string parts included) by the table name after FROM/JOIN/INTO/UPDATE/TABLE. Import direction is checked by
import-linter (app/.importlinter, run by `scripts/run_qa.py full`); this test covers what import-linter cannot.
"""
import ast
import re
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1] / 'backend'
INTEGRATIONS = BACKEND / 'integrations'
DOMAINS = ('library', 'reading', 'notes', 'translation', 'analysis', 'settings', 'storage')

# Each adapter's own state tables: idempotency ledgers and task records of that entry, not business data.
ALLOWED_ADAPTER_TABLES = {
    'mcp': {'mcp_operations', 'mcp_tasks', 'mcp_artifacts', 'mcp_reader_commands', 'mcp_translation_tasks', 'mcp_translation_units'},
    # extension_imports_next exists only while the one-time ledger rebuild runs; sqlite_master is SQLite's catalog.
    'extension': {'extension_imports', 'extension_imports_next', 'sqlite_master'},
    # The archived ReadPaper sources and their conversion ledger belong to the library (library.readpaper_sources).
    'readpaper': set(),
}
# Modules designed as pure rules (their docstrings say so): values in, decisions out. The domain errors they raise are pure too.
PURE_RULE_MODULES = ('notes/rules.py', 'reading/opening_position.py', 'shared/errors.py')
IMPURE_IMPORTS = {'sqlite3', 'fastapi', 'starlette', 'time', 'datetime'}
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
    package = ('backend.' + '.'.join(path.relative_to(BACKEND).parts[:-1])).rstrip('.')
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
    assert offenders == {}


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
