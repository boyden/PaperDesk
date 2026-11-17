"""Bitmap resolution follows PDF page zoom and remains bounded for bad inputs."""
import pymupdf as fitz
import pytest

from test_workflows import client
from test_reader_details import paper, clean_added_records


def pixels(paper, scale):
    response = client.get('/api/papers/' + paper['id'] + '/page/1/image', params={'scale': scale})
    assert response.status_code == 200, response.text[:250]
    assert response.headers['content-type'] == 'image/png'
    return fitz.Pixmap(response.content)


def test_page_zoom_requests_three_times_actual_pixels(paper):
    normal = pixels(paper, 1)
    enlarged = pixels(paper, 3)
    assert enlarged.width == normal.width * 3
    assert enlarged.height == normal.height * 3
    assert enlarged.n == 3 and enlarged.alpha == 0


def test_extreme_scale_is_bounded_without_falling_back_to_blurry_preview(paper):
    layout = client.get('/api/papers/' + paper['id'] + '/page/1').json()
    large = pixels(paper, 1e20)
    # Raster bounds round fractional edges outward by at most one pixel per axis.
    assert max(large.width, large.height) <= 6001
    assert large.width * large.height <= 24_000_000 + large.width + large.height + 1
    assert large.width <= layout['width'] * 8 + 1
    assert large.height <= layout['height'] * 8 + 1
    assert large.width >= layout['width'] * 3
    assert large.height >= layout['height'] * 3
    tiny = pixels(paper, -100)
    assert layout['width'] * .2 <= tiny.width <= layout['width'] * .2 + 1
    assert layout['height'] * .2 <= tiny.height <= layout['height'] * .2 + 1


@pytest.mark.parametrize('scale', ['NaN', 'Inf', '-Inf'])
def test_nonfinite_scale_is_rejected_before_rendering(paper, scale):
    response = client.get('/api/papers/' + paper['id'] + '/page/1/image', params={'scale': scale})
    assert response.status_code == 400
    assert '清晰度参数无效' in response.json()['detail']
