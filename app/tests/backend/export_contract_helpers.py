"""Read the single current Markdown export contract, never the obsolete single MD."""
import io
import zipfile


def markdown_text(response):
    assert response.status_code == 200, response.text[:300]
    assert response.headers['content-type'].startswith('application/zip')
    with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
        assert bundle.testzip() is None
        return bundle.read('notes.md').decode('utf-8')
