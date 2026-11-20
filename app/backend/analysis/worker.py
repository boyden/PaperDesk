"""Entry point of the single PDF analysis process (architecture 06, D3).

The process never touches the library database or any application state. It
receives (module, function, pdf path), opens the PDF itself, reports page
progress and returns a JSON-serialisable result together with the SHA-256 of
the exact bytes it analysed, so the API process can reject a changed file.

Kept as its own small file (ADR-07 D12 rule 3): it is the separate process's entry and imports nothing of the API.
"""
import hashlib
import importlib
import os
import signal


def run(conn, module, function, path):
    import pymupdf as fitz
    with open(path, 'rb') as stream:
        data = stream.read()
    digest = hashlib.sha256(data).hexdigest()
    task = getattr(importlib.import_module(module), function)
    with fitz.open(stream=data, filetype='pdf') as doc:
        result = task(doc, lambda done, total: conn.send(('progress', done, total)))
    return digest, result


def main(conn):
    # Ctrl-C in the launching terminal is handled by the API process, which stops this one.
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    try:
        os.nice(10)  # Reading requests in the API process keep CPU priority.
    except OSError:
        pass
    # Start-up cost is paid before the first task, outside its time limits.
    import pymupdf  # noqa: F401
    conn.send(('ready',))
    while True:
        try:
            module, function, path = conn.recv()
        except (EOFError, OSError):
            return  # The API process closed the pipe or exited.
        try:
            digest, result = run(conn, module, function, path)
            message = ('result', digest, result)
        except Exception as error:  # Report analysis errors; the process stays usable.
            message = ('error', type(error).__name__ + ': ' + str(error)[:300])
        try:
            conn.send(message)
        except (BrokenPipeError, EOFError, OSError):
            return
