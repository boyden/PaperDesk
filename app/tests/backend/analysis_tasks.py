"""Analysis-process tasks used only by test_analysis_jobs.py (imported in the child process)."""
import os
import time


def pages(doc, progress):
    for number in range(1, len(doc) + 1):
        progress(number, len(doc))
    return {'pages': len(doc), 'finished': time.time()}


def sleepy(doc, progress):
    progress(0, len(doc))
    time.sleep(30)
    return {}


def brief(doc, progress):
    progress(0, len(doc))
    time.sleep(1)
    return {}


def burn(doc, progress):
    # Pure-Python CPU work: holds the analysis process's GIL, never the API's.
    deadline = time.monotonic() + 1.5
    count = 0
    while time.monotonic() < deadline:
        count += 1
        if count % 200000 == 0:
            progress(1, 1)
    return {'count': count}


def crash(doc, progress):
    os._exit(3)


def broken(doc, progress):
    raise ValueError('unreadable layout')
