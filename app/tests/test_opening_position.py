"""Pure synthetic ten-page opening-policy tests: no application or database."""
import copy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.reading.opening_position import RESUME_WINDOW_SECONDS, opening_position


NOW = 1_800_000_000
DAY = 24 * 60 * 60


def decide(*, elapsed=DAY, known=True, explicit_page=None, source=None, **changes):
    paper = {'pages': 10, 'page': 8, 'read_offset': .4, 'last_read_at': NOW - elapsed,
             'status': 'done', 'reading_progress': 100}
    paper.update(changes)
    return opening_position(paper, server_now=NOW, position_known=known,
                            explicit_page=explicit_page, source=source)


@pytest.mark.parametrize('elapsed,page,reason', [
    (29 * DAY, 8, 'recent'), (30 * DAY, 8, 'recent'),
    (30 * DAY + 1, 1, 'stale'), (31 * DAY, 1, 'stale'),
])
def test_exact_thirty_day_boundary(elapsed, page, reason):
    result = decide(elapsed=elapsed)
    assert RESUME_WINDOW_SECONDS == 30 * 86400
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (
        page, .4 if page == 8 else 0, reason)
    assert result['resume'] == {'page': 8, 'offset': .4}
    assert result['position_known'] is True
    assert result['server_now'] == NOW


@pytest.mark.parametrize('timestamp', [None, 0, -1, '', 'bad', float('nan'), float('inf'), True])
def test_unknown_invalid_time_starts_at_top_but_preserves_resume(timestamp):
    result = decide(last_read_at=timestamp)
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (1, 0, 'unknown_time')
    assert result['resume'] == {'page': 8, 'offset': .4}


def test_future_time_is_not_recent():
    result = decide(last_read_at=NOW + 1)
    assert result['reason'] == 'future_time'
    assert result['initial_page'] == 1
    assert result['resume'] == {'page': 8, 'offset': .4}


@pytest.mark.parametrize('page,offset', [(1, 0), (8, .4), (10, .999)])
def test_provenance_is_required_even_with_done_status_and_recent_timestamp(page, offset):
    result = decide(known=False, page=page, read_offset=offset)
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (1, 0, 'unknown_position')
    assert result['resume'] is None
    assert result['position_known'] is False


@pytest.mark.parametrize('changes', [
    {'page': 0}, {'page': 11}, {'page': None}, {'page': True}, {'page': 2.5},
    {'read_offset': -0.01}, {'read_offset': 1}, {'read_offset': None},
    {'read_offset': float('nan')}, {'pages': 0}, {'pages': None},
])
def test_invalid_saved_position_is_not_clamped_or_invented(changes):
    result = decide(**changes)
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (1, 0, 'invalid_position')
    assert result['resume'] is None


@pytest.mark.parametrize('explicit,expected,warnings', [
    (3, 3, []), ('3', 3, []), (0, 1, ['explicit_page_clamped']),
    (-2, 1, ['explicit_page_clamped']), (20, 10, ['explicit_page_clamped']),
])
def test_explicit_page_overrides_age_and_source(explicit, expected, warnings):
    result = decide(elapsed=31 * DAY, explicit_page=explicit,
                    source={'page': 5, 'offset': .2, 'reliable': True})
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (expected, 0, 'explicit_page')
    assert result['warnings'] == warnings
    assert result['resume'] == {'page': 8, 'offset': .4}


@pytest.mark.parametrize('explicit', ['bad', '3.5', True, float('nan'), {}, ''])
def test_invalid_explicit_page_is_ignored_with_explanation(explicit):
    result = decide(explicit_page=explicit)
    assert (result['initial_page'], result['reason']) == (8, 'recent')
    assert result['warnings'] == ['explicit_page_invalid']


def test_reliable_source_overrides_age_and_invalid_explicit_target():
    result = decide(elapsed=31 * DAY, explicit_page='bad',
                    source={'page': 3, 'offset': .6, 'reliable': True})
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (3, .6, 'source')
    assert result['warnings'] == ['explicit_page_invalid']


@pytest.mark.parametrize('source,warning', [
    ({'page': 3, 'offset': .6}, 'source_unreliable'),
    ({'page': 3, 'offset': .6, 'reliable': 1}, 'source_unreliable'),
    ('bad', 'source_unreliable'),
    ({'page': 'bad', 'reliable': True}, 'source_page_invalid'),
    ({'page': 3, 'offset': 1, 'reliable': True}, 'source_offset_invalid'),
])
def test_invalid_source_falls_back_to_saved_policy(source, warning):
    result = decide(source=source)
    assert (result['initial_page'], result['reason']) == (8, 'recent')
    assert result['warnings'] == [warning]


def test_unknown_page_count_cannot_validate_an_explicit_target():
    result = decide(pages=0, explicit_page=3)
    assert (result['initial_page'], result['reason']) == (1, 'invalid_position')
    assert result['warnings'] == ['page_count_unknown']


def test_saved_homepage_is_valid_only_with_provenance_and_zero_is_preserved():
    result = decide(page=1, read_offset=0)
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (1, 0, 'recent')
    assert result['resume'] == {'page': 1, 'offset': 0}


def test_genuine_end_position_is_not_reset_by_done_or_percentage_handling():
    result = decide(page=10, read_offset=.999, reading_progress=100, status='done')
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (10, .999, 'recent')
    assert result['resume'] == {'page': 10, 'offset': .999}


def test_explicit_source_does_not_require_a_known_previous_position_or_time():
    result = decide(known=False, last_read_at=None,
                    source={'page': 3, 'offset': .6, 'reliable': True})
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (3, .6, 'source')
    assert result['resume'] is None
    assert result['position_known'] is False


def test_invalid_targets_cannot_turn_a_stale_position_into_recent():
    result = decide(elapsed=31 * DAY, explicit_page='bad',
                    source={'page': 3, 'offset': -1, 'reliable': True})
    assert (result['initial_page'], result['initial_offset'], result['reason']) == (1, 0, 'stale')
    assert result['resume'] == {'page': 8, 'offset': .4}
    assert result['warnings'] == ['explicit_page_invalid', 'source_offset_invalid']


def test_resume_snapshot_and_original_paper_are_independent():
    paper = {'pages': 10, 'page': 8, 'read_offset': .4, 'last_read_at': NOW - 31 * DAY, 'status': 'done'}
    before = copy.deepcopy(paper)
    result = opening_position(paper, server_now=NOW, position_known=True)
    assert paper == before
    paper.update(page=2, read_offset=.1, last_read_at=NOW)
    assert result['resume'] == {'page': 8, 'offset': .4}
    assert result['reason'] == 'stale'
    assert paper['status'] == 'done'


def test_elapsed_seconds_ignore_calendar_timezone_and_dst():
    # The same instant and exact elapsed interval always yield the same decision.
    result = decide(last_read_at=NOW - RESUME_WINDOW_SECONDS)
    assert result['reason'] == 'recent'
    assert decide(last_read_at=NOW - RESUME_WINDOW_SECONDS - .001)['reason'] == 'stale'


@pytest.mark.parametrize('now', [None, 0, -1, True, 'bad', float('nan'), float('inf')])
def test_invalid_server_clock_is_rejected_without_fallback_clock(now):
    with pytest.raises(ValueError):
        opening_position({}, server_now=now, position_known=False)


@pytest.mark.parametrize('known', [0, 1, None, 'true'])
def test_provenance_must_be_explicit_boolean(known):
    with pytest.raises(TypeError):
        opening_position({}, server_now=NOW, position_known=known)
