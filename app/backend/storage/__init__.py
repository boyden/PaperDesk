"""Shared database schema upgrades.

Public modules (ADR-07 D11; PUBLIC_MODULES below, checked by tests/backend/test_architecture_sql.py):
library_identity exposes stable local library identity and explicit source bindings. portable_database creates
a clean database from an explicit caller-provided projection, without importing business domains. The startup schema and
retention owns app-managed temporary file deadlines and their local clock; composition supplies domain cleanup.
The one-time upgrades are run only by the application assembly (context.py).
"""
PUBLIC_MODULES = ('library_identity', 'portable_database', 'retention')
