"""Draws the flowcharts of docs/architecture/03-features/03.04-figure-table-parsing.md as SVG files next to this script.

Run after changing a diagram: python3 docs/architecture/03-features/figure-recognition-diagrams/make.py
Every box names the functions of app/backend/analysis/figures.py that do that part (monospace line), so a reader
can search the file for them. Boxes are placed by hand on a 760-wide canvas; heights follow the text."""
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).parent
FONT = "PingFang SC, Hiragino Sans GB, Microsoft YaHei, -apple-system, Helvetica, Arial, sans-serif"
MONO = "SF Mono, Menlo, Consolas, monospace"
STYLES = {  # fill, stroke, title, text
    'doc': ('#EEEDFE', '#534AB7', '#26215C', '#3C3489'),    # once per document
    'page': ('#E1F5EE', '#0F6E56', '#04342C', '#085041'),   # every page
    'out': ('#F1EFE8', '#888780', '#2C2C2A', '#5F5E5A'),    # results, plain steps
    'warn': ('#FAECE7', '#993C1D', '#4A1B0C', '#712B13'),   # missed, needs a look
    'ok': ('#EAF3DE', '#3B6D11', '#173404', '#27500A'),     # done
}
ARROW = '#888780'
GAP = 34  # vertical space between stacked boxes


def text_width(s, size, mono=False):
    return sum(size if ord(c) > 0x2E7F else size*(.62 if mono else .58) for c in s)


class Diagram:
    def __init__(self, name, width, title):
        self.name, self.width, self.title, self.parts, self.bottom = name, width, title, [], 0

    def box(self, x, y, w, title, desc='', funcs='', style='page', h=None):
        """A rounded box: bold title, optional plain description, optional monospace function names."""
        fill, stroke, tc, sc = STYLES[style]
        rows = [(line, 16, '600', tc, False) for line in title.split('\n')]
        rows += [(line, 13, '400', sc, False) for line in desc.split('\n') if desc]
        rows += [(line, 12.5, '400', sc, True) for line in funcs.split('\n') if funcs]
        need = sum(20 if size == 16 else 18 for _, size, *_ in rows) + 22
        h = max(h or 0, need)
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1"/>')
        ty = y + (h - need)/2 + 26
        for line, size, weight, color, mono in rows:
            if text_width(line, size, mono) > w-18:
                print(f'  ! {self.name}: "{line}" is wider than its box "{title.splitlines()[0]}"')
            family = f' font-family="{MONO}"' if mono else ''
            self.parts.append(f'<text x="{x+w/2}" y="{ty}" text-anchor="middle" font-size="{size}" font-weight="{weight}" '
                              f'fill="{color}"{family}>{escape(line)}</text>')
            ty += 20 if size == 16 else 18
        self.bottom = max(self.bottom, y+h)
        return (x, y, w, h)

    def stack(self, x, y, w, specs, gap=GAP, labels=()):
        """Boxes one under another with arrows; specs are box() argument tuples without x, y, w."""
        boxes = []
        for i, spec in enumerate(specs):
            b = self.box(x, y, w, *spec)
            if boxes:
                self.down(boxes[-1], b, labels[i-1] if i-1 < len(labels) else '')
            boxes.append(b)
            y = b[1]+b[3]+gap
        return boxes

    def group(self, x, y, w, h, label):
        self.parts.insert(0, f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="none" stroke="#B4B2A9" stroke-dasharray="5 4"/>'
                             f'<text x="{x+18}" y="{y+26}" font-size="15" font-weight="600" fill="#2C2C2A">{escape(label)}</text>')
        self.bottom = max(self.bottom, y+h)

    def note(self, x, y, s, size=13, anchor='start', color='#5F5E5A', mono=False):
        family = f' font-family="{MONO}"' if mono else ''
        for i, line in enumerate(s.split('\n')):
            self.parts.append(f'<text x="{x}" y="{y+i*(size+5)}" font-size="{size}" text-anchor="{anchor}" fill="{color}"{family}>{escape(line)}</text>')
        self.bottom = max(self.bottom, y+(s.count('\n')+1)*(size+5))

    def arrow(self, *points, label='', at=None, dashed=False, both=False):
        d = 'M' + ' L'.join(f'{px} {py}' for px, py in points)
        extra = ' stroke-dasharray="5 4"' if dashed else ''
        start = ' marker-start="url(#head)"' if both else ''
        self.parts.append(f'<path d="{d}" fill="none" stroke="{ARROW}" stroke-width="1.5"{extra}{start} marker-end="url(#head)"/>')
        if label:
            lx, ly = at or ((points[0][0]+points[1][0])/2 + 8, (points[0][1]+points[1][1])/2 + 4)
            self.parts.append(f'<text x="{lx}" y="{ly}" font-size="12" fill="#5F5E5A">{escape(label)}</text>')

    def down(self, a, b, label=''):
        x = a[0]+a[2]/2
        self.arrow((x, a[1]+a[3]), (x, b[1]-2), label=label)

    def right(self, a, b):
        y = a[1]+a[3]/2
        self.arrow((a[0]+a[2], y), (b[0]-2, y))

    def save(self):
        height = self.bottom + 20
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.width}" height="{height}" '
               f'viewBox="0 0 {self.width} {height}" font-family="{FONT}" role="img">'
               f'<title>{escape(self.title)}</title>'
               '<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
               f'<path d="M1 1 L9 5 L1 9" fill="none" stroke="{ARROW}" stroke-width="1.6"/></marker></defs>'
               f'<rect width="{self.width}" height="{height}" fill="#FFFFFF"/>'
               + ''.join(self.parts) + '</svg>\n')
        (HERE / f'{self.name}.svg').write_text(svg)
        print('wrote', self.name)


def overall():
    d = Diagram('1-overall', 760, '图 1 总流程')
    X, W = 130, 500
    d.note(380, 26, 'scan(doc, progress, trace)：整篇的入口', 13, 'middle', '#2C2C2A')
    a = d.box(X, 40, W, '① 整篇预扫描（每篇一次）', '正文字号 · 页眉页脚 · 单双栏 · 表注在表格上方还是下方',
              'read_layout → read_blocks, vote_table_side\nread_blocks → caption_cut, join_titles', 'doc')
    top = a[1]+a[3]+28
    b = d.box(X, top+46, W, '② 每页分类：图注、正文、图形', '',
              'PageView: sort_text, collect_graphics,\nmark_bars, mark_textboxes, settle_text\ncaption_label, is_body')
    c = d.box(X, b[1]+b[3]+GAP, W, '表格线索（本页有表注才找）', '',
              'table_evidence → find_tables (PyMuPDF),\nfind_ruled_tables → find_rules, header_top, ruled_cells')
    d.arrow((380, a[1]+a[3]), (380, b[1]-2)); d.down(b, c)
    gy = c[1]+c[3]+GAP
    bw, gap = 196, 26
    x0 = 380 - (3*bw + 2*gap)/2
    row1 = gy+46
    pa = d.box(x0, row1, bw, 'a 有线表格', '', 'pair_line_tables\nis_beside,\nowned_by_other,\ntext_rows', h=114)
    pb = d.box(x0+bw+gap, row1, bw, 'b 图', '', 'pair_figures\ngrow, with_labels\nspan, band', h=114)
    pc = d.box(x0+2*(bw+gap), row1, bw, 'c 无线表格', '', 'pair_text_tables\ntext_rows, rows,\nrow_claim,\ntext_cells', h=114)
    x1 = 380 - (2*bw + gap)/2
    row2 = row1+114+40
    pd = d.box(x1, row2, bw, 'd 侧边', '', 'pair_side\nside, is_beside', h=114)
    pe = d.box(x1+bw+gap, row2, bw, 'e 图片表格', '', 'pair_picture_tables\ngrow, band, find_rules', h=114)
    d.right(pa, pb); d.right(pb, pc)
    cx = pc[0]+bw/2
    d.arrow((cx, row1+114), (cx, row1+114+20), (x1+bw/2, row1+114+20), (x1+bw/2, row2-2))
    d.right(pd, pe)
    d.note(380, row2+114+30, '每一步只处理还没配上的图注；配上时用 claim, absorb 登记占了哪些图形', anchor='middle')
    gh = row2+114+50-gy
    d.group(x0-24, gy, 3*bw+2*gap+48, gh, '③ 每页配对 · 固定顺序，先配先占')
    d.arrow((380, c[1]+c[3]), (380, gy-2))
    e = d.box(X, gy+gh+GAP, W, '④ 同号去重，留框大的', '', 'one_per_label')
    f = d.box(X, e[1]+e[3]+GAP, W, '⑤ 没人要的大图形（界面不显示）', '', 'find_uncaptioned')
    d.arrow((380, gy+gh), (380, e[1]-2)); d.down(e, f)
    d.group(20, top, 720, f[1]+f[3]+22-top, '每一页重复：scan_page')
    g = d.box(X, f[1]+f[3]+22+GAP, W, '⑥ 跨页图注（整篇再看一遍）', '', 'pair_facing_pages', 'doc')
    d.arrow((380, f[1]+f[3]), (380, g[1]-2))
    h = d.box(X, g[1]+g[3]+GAP, W, '结果：图表列表',
              '按 PDF 字节 + 规则代码指纹缓存，打开论文时叠加人工校正',
              'make_item, automatic_id\njobs.rules_version (figures.py + reading/pdf.py)\nFigureCatalog.overlay', 'out')
    d.down(g, h)
    d.save()


def caption_paths():
    d = Diagram('2-caption-paths', 760, '图 2 一个图注的去向')
    top = d.box(230, 20, 300, '这是图注还是表注？', '', 'caption_label', 'out')
    W, fx, tx = 340, 15, 405
    d.arrow((330, top[3]+20), (330, top[3]+40), (fx+W/2, top[3]+40), (fx+W/2, top[3]+62))
    d.note(fx+W/2-10, top[3]+34, '图注 Figure / 图', 12, 'end')
    d.arrow((430, top[3]+20), (430, top[3]+40), (tx+W/2, top[3]+40), (tx+W/2, top[3]+62))
    d.note(tx+W/2+10, top[3]+34, '表注 Table / 表', 12)
    y0 = top[3]+64
    miss = ('漏掉', '', '', 'warn')
    fig = d.stack(fx, y0, W, [
        ('③b 向上、向下串图形', '每段空白 ≤ 45pt，包括图注到第一块', 'pair_figures → grow\nFIGURE_GAP, BELOW_BIAS'),
        ('③d 左右 40pt 内的图形', '上下叠着的也按 45pt 串进来', 'pair_side → side, is_beside\nSIDE, FIGURE_GAP'),
        ('⑥ 前一页或后一页的整页图', '那一页没有任何图注，图形占页面 25% 以上', 'pair_facing_pages\nfind_uncaptioned, FACING'),
        miss], labels=['没配上']*3)
    tab = d.stack(tx, y0, W, [
        ('③a 上下 60pt 内的有线表格', '网格表或三线表', 'pair_line_tables\ntext_rows, NEAR'),
        ('③a 第二轮：左右 40pt 内', '没被用掉、不属于别的表注', 'pair_line_tables\nis_beside, owned_by_other, SIDE'),
        ('③c 对齐的文字行', '先下方再上方，行间空白 ≤ 25pt\n夹在两个表注间要明显更近', 'pair_text_tables → text_rows\nrow_claim, table_side_clear\nTABLE_GAP, NEARER, TABLE_NOTE'),
        ('③e 图片或画出来的表格', '整页统一方向取图形', 'pair_picture_tables → grow\nTABLE_GAP, table_side_sure'),
        miss], labels=['没配上']*4)
    y = max(fig[-1][1]+fig[-1][3], tab[-1][1]+tab[-1][3]) + 34
    d.note(380, y, '每一步配上就停，没配上才往下走', 13, 'middle', '#173404')
    d.note(380, y+24, '表注不走 ⑥；③d 对表注也会再试，但条件和 ③a 第二轮相同，实际不会多配上', anchor='middle')
    d.note(380, y+48, '③b 在 ③c 之前：紧挨着图的无线表格，文字可能已被图包进去', anchor='middle')
    d.save()


def shared_state():
    d = Diagram('3-shared-state', 760, '图 3 每页共享的状态')
    names = [('a 有线表格', 'pair_line_tables'), ('b 图', 'pair_figures'), ('c 无线表格', 'pair_text_tables'),
             ('d 侧边', 'pair_side'), ('e 图片表格', 'pair_picture_tables')]
    boxes = d.stack(270, 66, 190, [(t, '', f) for t, f in names], gap=22)
    d.group(250, 20, 230, boxes[-1][1]+boxes[-1][3]+20-20, '③ 按顺序执行 · scan_page')
    mid = (boxes[0][1] + boxes[-1][1]+boxes[-1][3])/2
    d.box(15, mid-100, 200, '② PageView', '图注 · 障碍物 · 图形', 'captions\nobstacles\ngraphics\nspan, band, grow,\ntext_rows, side')
    d.arrow((215, mid), (268, mid))
    board = d.box(560, mid-150, 185, '共享状态', '一页一份',
                  'Graphic.claimed\n← claim, absorb\n\nevidence[i][3]\n← pair_line_tables,\n  pair_side\n\nregions\nmatched\nfound', 'doc', h=300)
    d.arrow((462, mid), (558, mid), both=True)
    d.note(510, mid-14, '先看剩什么', 12, 'middle')
    d.note(510, mid+24, '配上后登记', 12, 'middle')
    nb = d.box(470, board[1]+board[3]+GAP, 275, '④ → ⑤ → ⑥', '', 'one_per_label, find_uncaptioned,\npair_facing_pages', 'out')
    d.down(board, nb)
    d.note(380, max(nb[1]+nb[3], boxes[-1][1]+boxes[-1][3]+20)+34,
           '后面的步骤只能用前面剩下的。改任何一步，后面所有步骤看到的都会变。', 13, 'middle')
    d.save()


def verify():
    d = Diagram('4-verify', 760, '图 4 改完代码怎么确认没改坏')
    X, W = 150, 430
    boxes = d.stack(X, 20, W, [
        ('改代码之前：保存当前版本，跑全库基线', '', 'cp backend/analysis/figures.py figures_before.py\nrun_all.py figures_before.py before.jsonl.gz', 'doc'),
        ('改 figures.py', '', 'app/backend/analysis/figures.py'),
        ('加一条测试，用构造的小 PDF 复现', '', 'app/tests/backend/test_figure_catalog.py'),
        ('跑测试', '', 'pytest test_figure_catalog.py\n       test_analysis_jobs.py'),
        ('改后再跑全库，和基线对比', '', 'run_all.py → compare.py'),
        ('把有变化的页画出来', '红虚框改前，绿框改后', 'render_changes.py'),
        ('逐页判断：变好 / 变差 / 相同 / 有好有坏', '可分给多个 agent', 'changes3/JUDGE.md'),
    ])
    judge = boxes[-1]
    ok = d.box(X, judge[1]+judge[3]+46, W, '按含义升版本号，更新版本表，写工程记录', '', '', 'ok')
    d.down(judge, ok, '没有变差')
    qa = d.box(X, ok[1]+ok[3]+GAP, W, '完成检查，交付集成人', '', 'scripts/qa/run_qa.py full', 'ok')
    d.down(ok, qa)
    jy = judge[1]+judge[3]/2
    tr = d.box(X+W+40, judge[1]-8, 136, '查决策记录', '', 'scan(trace=[])', 'warn')
    d.arrow((X+W, jy), (X+W+38, jy), label='有变差', at=(X+W+2, jy-8))
    lx = tr[0]+tr[2]/2
    fy = boxes[1][1]+boxes[1][3]/2
    d.arrow((lx, tr[1]), (lx, fy), (X+W+2, fy), dashed=True)
    d.note(lx+8, (fy+tr[1])/2, '改了\n再来', 12)
    d.save()


def step_3a():
    d = Diagram('5-step-3a', 760, '3a 有线表格的内部流程')
    g = d.box(45, 66, 280, '网格表', '至少 2 行 2 列', 'unrotated_table_evidence\npage.find_tables(lines_strict)\ntable_cells')
    r = d.stack(370, 66, 345, [
        ('横线', '长于 60pt；分段画的拼成一条', 'find_rules'),
        ('三线表：从表注上、下、侧边找起点', '同宽的线 ≥ 3 条', 'find_ruled_tables\nstart_levels, same_width'),
        ('补表头（只对往下找到的）· 切单元格', '切不出 3 行的整张丢掉', 'header_top, ruled_cells')], gap=26)
    dd = d.box(45, r[-1][1], 280, '合并，去重', '与已有线索重叠 70% 以上不收', 'unrotated_table_evidence\ninside_share', 'out', h=r[-1][3])
    d.down(g, dd)
    d.arrow((370, dd[1]+dd[3]/2), (327, dd[1]+dd[3]/2))
    g1b = r[-1][1]+r[-1][3]+20
    d.group(20, 20, 720, g1b-20, '找线索 table_evidence（每页一次，3a 和 3d 共用）')
    q = d.stack(60, g1b+30+46, 640, [
        ('每个表注 × 每条线索：同一栏、上下相距 < 60pt', '表注印在表格框里算 0pt', 'PageView.span, overlaps, inside_share, NEAR'),
        ('排除属于别的表注的表格', '在本表注“不习惯”的一侧、紧挨另一个表注；或在另一个表注旁边', 'pair_line_tables（写在函数里）, is_beside, table_side'),
        ('多个表注抢同一张表时依次比', '① 表注背后没有表格文字的优先 ② 在习惯一侧的优先\n③ 距离近的优先 ④ 阅读顺序', 'PageView.text_rows（第 ① 条）'),
        ('按顺序分配，每条线索、每个表注只用一次', '', 'PageView.absorb'),
        ('第二轮：剩下的表注找左右 40pt 内没被用掉的表格', '', 'is_beside, side_gap, owned_by_other, SIDE')], gap=24)
    d.group(20, g1b+30, 720, q[-1][1]+q[-1][3]+20-(g1b+30), '分给表注 pair_line_tables')
    d.arrow((380, g1b), (380, g1b+28))
    d.note(380, q[-1][1]+q[-1][3]+50, '还没配上的表注交给 ③c。决策记录里，这一步只记配上的。', anchor='middle')
    d.save()


def step_3b():
    d = Diagram('6-step-3b', 760, '3b 图的内部流程')
    s = d.box(215, 20, 240, '一个图注', '', 'pair_figures', 'out')
    g = d.stack(40, s[1]+s[3]+30+46, 590, [
        ('确定范围', '左右：图注这一栏；高度：到最近的障碍物（左右重叠 30% 以上才算）', 'PageView.span, PageView.band'),
        ('范围里没被占的位图、矢量图', '小字可以当“桥”', 'PageView.grow（Graphic.claimed, view.text）'),
        ('从近到远串：每段空白 ≤ 45pt 就接上，否则停', '包括图注到第一块', 'PageView.grow, FIGURE_GAP')], gap=24)
    gb = g[-1][1]+g[-1][3]+20
    d.group(20, s[1]+s[3]+30, 720, gb-(s[1]+s[3]+30), 'grow：上下各做一次')
    d.arrow((335, s[1]+s[3]), (335, s[1]+s[3]+28))
    d.arrow((630, g[-1][1]+g[-1][3]/2), (662, g[-1][1]+g[-1][3]/2), (662, g[0][1]+g[0][3]/2), (632, g[0][1]+g[0][3]/2), dashed=True)
    d.note(670, (g[0][1]+g[-1][1]+g[-1][3])/2-30, '更宽就按\n新宽度再\n来，一共\n最多 3 轮', 12)
    rest = d.stack(40, gb+34, 590, [
        ('上下都有时，选第一块更近的一边', '向上那边少算 8pt，因为图注通常在图下方', 'pair_figures, BELOW_BIAS'),
        ('先收与图注左右重叠的图形，其余逐个加', '加了不能把一段正文的一半以上吞进来', 'pair_figures, overlaps'),
        ('标记已占，包进贴着的小字', '面板字母、坐标轴标题', 'PageView.claim, PageView.with_labels'),
        ('框还盖着正文？裁回图注这一栏', '', 'pair_figures, PageView.span'),
        ('记入结果，框里剩下的小图形也标为已占', '', 'regions, found, matched · PageView.absorb', 'ok')], gap=26)
    d.arrow((335, gb), (335, rest[0][1]-2))
    d.save()


if __name__ == '__main__':
    for draw in (overall, caption_paths, shared_state, verify, step_3a, step_3b):
        draw()
