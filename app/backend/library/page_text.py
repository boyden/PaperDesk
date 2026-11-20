"""Stored extracted text of each PDF page (page_text), written when a paper is imported or its PDF replaced."""


def pages(c, pid):
    """Every stored page of the paper as (page, text) rows in page order."""
    return c.execute('SELECT page,text FROM page_text WHERE paper_id=? ORDER BY page', (pid,)).fetchall()


def page(c, pid, number):
    """The text row of one stored page, or None."""
    return c.execute('SELECT text FROM page_text WHERE paper_id=? AND page=?', (pid, number)).fetchone()


def selected(c, pid, numbers):
    """(page, text) rows of the listed pages that are stored."""
    numbers = sorted(set(numbers))
    return c.execute('SELECT page,text FROM page_text WHERE paper_id=? AND page IN (%s)' % ','.join('?' * len(numbers)), [pid, *numbers]).fetchall()


def insert(c, pid, texts):
    """Store the texts of a newly imported paper as pages 1..n inside the caller's transaction."""
    c.executemany('INSERT INTO page_text(paper_id,page,text) VALUES(?,?,?)', [(pid, i + 1, text) for i, text in enumerate(texts)])


def replace(c, pid, texts):
    """Replace every stored page of the paper with the texts of its new PDF, inside the caller's transaction."""
    c.execute('DELETE FROM page_text WHERE paper_id=?', (pid,))
    insert(c, pid, texts)
