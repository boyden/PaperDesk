"""Source checks for the backend boundaries of ADR-07 (architecture 07 D3/D6) that imports alone cannot show.

- The entry adapters in `backend/integrations` touch only their own state tables in SQL; business tables are read
  and written through the owning domain's public functions.
- No `routes.py` runs SQL.
- No business domain or storage module imports `backend.integrations`.

This is a heuristic over source text: SQL is found in every string literal (multi-line strings, module constants and
f-string parts included) by the table name after FROM/JOIN/INTO/UPDATE/TABLE. Import direction is checked again by
import-linter (stage F); this test covers what import-linter cannot.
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
