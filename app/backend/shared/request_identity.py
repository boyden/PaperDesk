"""Current bounded idempotency keys shared by extension and MCP.

The timestamp is part of the immutable identity, not a server receipt or a renewable
lease. Even after a receipt is deleted, replaying that exact old key cannot execute.
"""
import re
import time

RETENTION_SECONDS = 30 * 24 * 3600
FUTURE_SECONDS = 0
PATTERN = re.compile(r'r1\.([0-9]{13})\.([a-f0-9]{32})')


def issued_at(value):
    match = PATTERN.fullmatch(value) if isinstance(value, str) else None
    if not match:
        raise ValueError('request_id must be r1.<13-digit Unix milliseconds>.<32 lowercase hex random characters>.')
    return int(match[1]) / 1000


def require_executable(value, now=None):
    now = time.time() if now is None else now
    issued = issued_at(value)
    if issued > now + FUTURE_SECONDS or issued + RETENTION_SECONDS <= now:
        raise ValueError('This request_id is outside its execution window; it is not executed again. Re-read before starting a new intended operation.')
    return value


def upgrade(value):
    """One-time import of an old identity: lookup-only epoch, never a fresh execution key."""
    import hashlib
    if isinstance(value, str) and PATTERN.fullmatch(value):
        return value
    return 'r1.0000000000000.' + hashlib.sha256(str(value).encode()).hexdigest()[:32]
