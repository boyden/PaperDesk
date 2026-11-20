"""Domain errors (ADR-07 D8): what business code raises instead of an HTTP exception.

Each class carries a stable `code`, which the MCP and extension adapters map to their own error codes, and the HTTP
`status` that `backend.app`'s one exception handler answers with as `{"detail": message}`. `message` is the
user-facing text. Classes keep the status each raise site had before D8, so a class is a status, never a guess:

| class | code | HTTP |
|---|---|---|
| InvalidInput | INVALID_INPUT | 400 |
| PreconditionFailed | PRECONDITION_FAILED | 403 (an explicit step is missing: preview/confirmation, settings page) |
| NotFound | NOT_FOUND | 404 |
| Conflict | CONFLICT | 409 (stale expected values, nothing to undo/redo, name taken, not ready yet) |
| TooLarge | TOO_LARGE | 413 |
| Unprocessable | UNPROCESSABLE | 422 |
| Busy | BUSY | 429 |
| OperationFailed | OPERATION_FAILED | 500 (a local write failed and was rolled back) |
| UpstreamFailed | UPSTREAM_FAILED | 502 (an external service failed) |
| Unavailable | UNAVAILABLE | 503 |
| UpstreamTimeout | UPSTREAM_TIMEOUT | 504 |
"""


class DomainError(Exception):
    """Base class; raise a subclass. `str(error)` is the message."""
    code, status = 'DOMAIN_ERROR', 400

    def __init__(self, message):
        super().__init__(message)
        self.message = message


class InvalidInput(DomainError):
    code, status = 'INVALID_INPUT', 400


class PreconditionFailed(DomainError):
    code, status = 'PRECONDITION_FAILED', 403


class NotFound(DomainError):
    code, status = 'NOT_FOUND', 404


class Conflict(DomainError):
    code, status = 'CONFLICT', 409


class TooLarge(DomainError):
    code, status = 'TOO_LARGE', 413


class Unprocessable(DomainError):
    code, status = 'UNPROCESSABLE', 422


class Busy(DomainError):
    code, status = 'BUSY', 429


class OperationFailed(DomainError):
    code, status = 'OPERATION_FAILED', 500


class UpstreamFailed(DomainError):
    code, status = 'UPSTREAM_FAILED', 502


class Unavailable(DomainError):
    code, status = 'UNAVAILABLE', 503


class UpstreamTimeout(DomainError):
    code, status = 'UPSTREAM_TIMEOUT', 504
