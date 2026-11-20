"""The result of one generated download, shared by every domain that produces one and by the entries that deliver it
(ADR-07 D8: domains return bytes or a path; each web route wraps it as a response, MCP stores it as an artifact).

Small, but kept (ADR-07 D12): the shared kernel's only other module is errors.py, which ADR-07 D8 names as the domain
errors module; a download value there would be misplaced, and the kernel has no service or rules file to take it."""
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class Export:
    """One generated download: an existing file (`path`) or bytes (`content`). The web routes answer it as a download
    response (`download` in each routes.py); MCP stores the same bytes as an artifact."""
    filename: str
    media_type: str
    content: bytes = None
    path: Path = None  # an existing file served unchanged (original PDF)
    details: dict = field(default_factory=dict)  # actual scope and completeness of this export
    headers: dict = field(default_factory=dict)

    def data(self):
        return self.path.read_bytes() if self.path is not None else self.content
