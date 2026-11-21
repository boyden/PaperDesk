from pathlib import Path
from scripts.qa.run_qa import report_directory


def test_qa_reports_resolve_from_a_fresh_checkout_without_old_links(tmp_path):
    app = tmp_path / 'checkout' / 'app'
    app.mkdir(parents=True)
    report = report_directory(app, 'synthetic-run', 'smoke')
    assert report == tmp_path / 'checkout/archive/qa/runs/synthetic-run-smoke'
    report.mkdir(parents=True)
    (report / 'RESULT.md').write_text('synthetic result')
    assert not (app / 'qa').exists()
    assert (tmp_path / 'checkout/archive/qa/runs/synthetic-run-smoke/RESULT.md').is_file()


def test_qa_reports_use_the_real_repository_when_invoked_through_a_symlink(tmp_path):
    app = tmp_path / 'repository/app'
    app.mkdir(parents=True)
    alias = tmp_path / 'invocation'
    alias.symlink_to(app, target_is_directory=True)
    assert report_directory(alias, 'same', 'reader') == report_directory(app, 'same', 'reader')
    assert not (tmp_path / 'archive').exists()
