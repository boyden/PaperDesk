"""Translation domain: translation records and runs (`service`), reviewed previews (`plans`), the AI reading
assistant's question snapshot (`assistant`), model windows and token estimates (`budget`), provider transports
(`transports`) and local Ollama jobs (`jobs`).

Public modules (ADR-07 D11), the only ones other domains and the entry adapters import (PUBLIC_MODULES below,
checked by tests/backend/test_architecture_sql.py):
- service: history, task provenance, running a reviewed snapshot and recording its results, restore merge.
- plans: the reviewed preview snapshots the web and MCP both send (the settings fingerprint and effective settings
  included); kept apart from service.py by size (D12).
- transports: the provider catalogue and request protocol (ENGINES, MODEL_SERVICES, service availability); the
  settings page validates its form against it and MCP reports it.
"""
PUBLIC_MODULES = ('service', 'plans', 'transports')
