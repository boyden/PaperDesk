"""One opening decision from a caller-supplied server clock; no reads or writes.

The caller establishes position provenance before calling this module. Database
defaults, reading status and percentage alone cannot establish that provenance.
The returned resume target is a detached snapshot for this opening, not a live
reference to the subsequently saved position.

Kept apart from rules.py (ADR-07 D12): ADR-07 links this file as the template for pure rules with an injected clock,
and the 30-day opening decision is one independent topic of over 100 lines.
"""
import math
import re
from collections.abc import Mapping


RESUME_WINDOW_SECONDS = 30 * 24 * 60 * 60


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        result = float(value)
    except (ValueError, OverflowError):
        return None
    return result if math.isfinite(result) else None


def _page(value):
    if isinstance(value, str):
        if not re.fullmatch(r'[+-]?[0-9]+', value.strip()):
            return None
    number = _number(value)
    return int(number) if number is not None and number.is_integer() else None


def _offset(value):
    number = _number(value)
    return number if number is not None and 0 <= number < 1 else None


def opening_position(paper, *, server_now, position_known, explicit_page=None, source=None):
    """Return initial_page/initial_offset plus a preserved resume snapshot.

    ``server_now`` is one Unix-seconds value captured by the request handler.
    ``position_known`` must be an explicit bool supplied by the provenance layer.
    Optional ``source`` is {page, offset, reliable: True}; reliability is verified
    by the caller, while this function validates its coordinates. An explicit
    page takes precedence, then a reliable source, then the saved-position rule.
    Numeric target pages outside the document are clamped with a warning;
    malformed target pages are ignored with a warning. Saved invalid positions
    are never clamped into invented valid positions.

    No clock is read here. Call once when opening and retain the returned DTO;
    do not rerun on focus, layout changes or a timer in the existing session.
    """
    now = _number(server_now)
    if now is None or now <= 0:
        raise ValueError('server_now must be finite positive Unix seconds')
    if type(position_known) is not bool:
        raise TypeError('position_known must be an explicit bool')

    pages = _page(paper.get('pages'))
    if pages is not None and pages <= 0:
        pages = None
    saved_page = _page(paper.get('page'))
    saved_offset = _offset(paper.get('read_offset', 0))
    valid_position = (position_known and pages is not None and saved_page is not None
                      and 1 <= saved_page <= pages and saved_offset is not None)
    resume = {'page': saved_page, 'offset': saved_offset} if valid_position else None
    result = {'initial_page': 1, 'initial_offset': 0, 'resume': resume,
              'reason': 'unknown_position', 'server_now': now,
              'position_known': bool(valid_position), 'warnings': []}

    def target_page(value, name):
        page = _page(value)
        if page is None:
            result['warnings'].append(name + '_invalid')
            return None
        if pages is None:
            result['warnings'].append('page_count_unknown')
            return None
        clamped = min(pages, max(1, page))
        if clamped != page:
            result['warnings'].append(name + '_clamped')
        return clamped

    if explicit_page is not None:
        target = target_page(explicit_page, 'explicit_page')
        if target is not None:
            result.update(initial_page=target, reason='explicit_page')
            return result

    if source is not None:
        if not isinstance(source, Mapping) or source.get('reliable') is not True:
            result['warnings'].append('source_unreliable')
        else:
            target = target_page(source.get('page'), 'source_page')
            offset = _offset(source.get('offset', 0))
            if offset is None:
                result['warnings'].append('source_offset_invalid')
            if target is not None and offset is not None:
                result.update(initial_page=target, initial_offset=offset, reason='source')
                return result

    if not valid_position:
        if position_known:
            result['reason'] = 'invalid_position'
        return result

    last_read = _number(paper.get('last_read_at'))
    if last_read is None or last_read <= 0:
        result['reason'] = 'unknown_time'
    elif last_read > now:
        result['reason'] = 'future_time'
    elif now - last_read > RESUME_WINDOW_SECONDS:
        result['reason'] = 'stale'
    else:
        result.update(initial_page=saved_page, initial_offset=saved_offset, reason='recent')
    return result
