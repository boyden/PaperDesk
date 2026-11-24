"""Draws the flowcharts of docs/engineering/figure-recognition-pipeline.md as SVG files next to this script.

Run after changing a diagram: python3 docs/engineering/figure-recognition-diagrams/make.py
Each diagram is a list of boxes, arrows and groups placed by hand on a 760-wide canvas; the style follows the
cards used in chat (rounded boxes, bold title, function name underneath)."""
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).parent
FONT = "PingFang SC, Hiragino Sans GB, Microsoft YaHei, -apple-system, Helvetica, Arial, sans-serif"
MONO = "SF Mono, Menlo, Consolas, monospace"
STYLES = {  # fill, stroke, title, subtitle
    'doc': ('#EEEDFE', '#534AB7', '#26215C', '#3C3489'),    # once per document
    'page': ('#E1F5EE', '#0F6E56', '#04342C', '#085041'),   # every page
    'out': ('#F1EFE8', '#888780', '#2C2C2A', '#5F5E5A'),    # results, plain steps
    'warn': ('#FAECE7', '#993C1D', '#4A1B0C', '#712B13'),   # missed, needs a fix
    'ok': ('#EAF3DE', '#3B6D11', '#173404', '#27500A'),     # done
}
ARROW = '#888780'


def text_width(s, size):
    return sum(size if ord(c) > 0x2E7F else size*.58 for c in s)


class Diagram:
    def __init__(self, name, width, height, title):
        self.name, self.width, self.height, self.title, self.parts = name, width, height, title, []

    def box(self, x, y, w, h, title, sub='', style='page', mono_sub=True):
        fill, stroke, tc, sc = STYLES[style]
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1"/>')
        lines = title.split('\n')
        subs = sub.split('\n') if sub else []
        total = len(lines)*20 + len(subs)*18
        ty = y + (h-total)/2 + 15
        for line in lines:
            self.check(line, 16, w, title)
            self.parts.append(f'<text x="{x+w/2}" y="{ty}" text-anchor="middle" font-size="16" font-weight="600" fill="{tc}">{escape(line)}</text>')
            ty += 20
        for line in subs:
            self.check(line, 13, w, title)
            family = f' font-family="{MONO}"' if mono_sub and line.isascii() else ''
            self.parts.append(f'<text x="{x+w/2}" y="{ty}" text-anchor="middle" font-size="13" fill="{sc}"{family}>{escape(line)}</text>')
            ty += 18
        return (x, y, w, h)

    def check(self, line, size, w, owner):
        if text_width(line, size) > w-16:
            print(f'  ! {self.name}: "{line}" may not fit in "{owner.splitlines()[0]}" ({text_width(line, size):.0f} > {w-16})')

    def group(self, x, y, w, h, label):
        self.parts.insert(0, f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="none" stroke="#B4B2A9" stroke-dasharray="5 4"/>'
                             f'<text x="{x+18}" y="{y+26}" font-size="15" font-weight="600" fill="#2C2C2A">{escape(label)}</text>')

    def note(self, x, y, s, size=13, anchor='start', color='#5F5E5A'):
        for i, line in enumerate(s.split('\n')):
            self.parts.append(f'<text x="{x}" y="{y+i*(size+5)}" font-size="{size}" text-anchor="{anchor}" fill="{color}">{escape(line)}</text>')

    def arrow(self, *points, label='', at=None, dashed=False, both=False):
        d = 'M' + ' L'.join(f'{px} {py}' for px, py in points)
        extra = ' stroke-dasharray="5 4"' if dashed else ''
        start = ' marker-start="url(#head)"' if both else ''
        self.parts.append(f'<path d="{d}" fill="none" stroke="{ARROW}" stroke-width="1.5"{extra}{start} marker-end="url(#head)"/>')
        if label:
            lx, ly = at or ((points[0][0]+points[1][0])/2 + 8, (points[0][1]+points[1][1])/2 + 4)
            self.parts.append(f'<text x="{lx}" y="{ly}" font-size="12" fill="#5F5E5A">{escape(label)}</text>')

    def down(self, a, b, label=''):
        """Straight arrow from the bottom middle of box a to the top middle of box b."""
        x = a[0]+a[2]/2
        self.arrow((x, a[1]+a[3]), (x, b[1]-2), label=label)

    def right(self, a, b, label=''):
        y = a[1]+a[3]/2
        self.arrow((a[0]+a[2], y), (b[0]-2, y), label=label, at=((a[0]+a[2]+b[0])/2-14, y-6) if label else None)

    def save(self):
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.width}" height="{self.height}" '
               f'viewBox="0 0 {self.width} {self.height}" font-family="{FONT}" role="img">'
               f'<title>{escape(self.title)}</title>'
               '<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
               f'<path d="M1 1 L9 5 L1 9" fill="none" stroke="{ARROW}" stroke-width="1.6"/></marker></defs>'
               f'<rect width="{self.width}" height="{self.height}" fill="#FFFFFF"/>'
               + ''.join(self.parts) + '</svg>\n')
        (HERE / f'{self.name}.svg').write_text(svg)
        print('wrote', self.name)


def overall():
    d = Diagram('1-overall', 760, 1110, '图 1 总流程')
    W, X = 440, 160
    a = d.box(X, 20, W, 78, '① 整篇预扫描（每篇一次）', 'read_layout\n正文字号 · 页眉页脚 · 单双栏 · 表注在表格上方还是下方', 'doc', mono_sub=False)
    d.group(20, 126, 720, 730, '每一页重复（scan_page）')
    b = d.box(X, 170, W, 64, '② 每页分类：图注、正文、图形', 'PageView')
    c = d.box(X, 266, W, 64, '表格线索（本页有表注才找）', 'table_evidence · find_ruled_tables')
    d.arrow((380, 98), (380, 168)); d.down(b, c)
    d.group(50, 362, 660, 290, '③ 每页配对 · 固定顺序，先配先占')
    bw, gap = 180, 36
    x0 = 380 - (3*bw + 2*gap)/2
    pa = d.box(x0, 406, bw, 64, 'a 有线表格', 'pair_line_tables')
    pb = d.box(x0+bw+gap, 406, bw, 64, 'b 图', 'pair_figures')
    pc = d.box(x0+2*(bw+gap), 406, bw, 64, 'c 无线表格', 'pair_text_tables')
    x1 = 380 - (2*bw + gap)/2
    pd = d.box(x1, 516, bw, 64, 'd 侧边', 'pair_side')
    pe = d.box(x1+bw+gap, 516, bw, 64, 'e 图片表格', 'pair_picture_tables')
    d.right(pa, pb); d.right(pb, pc)
    cx = pc[0]+bw/2
    d.arrow((cx, 470), (cx, 493), (x1+bw/2, 493), (x1+bw/2, 514))
    d.right(pd, pe)
    d.note(380, 626, '每一步只处理前面还没配上的图注；被占走的图形，后面不能再用', anchor='middle')
    d.arrow((380, 330), (380, 360))
    e = d.box(X, 680, W, 64, '④ 同号去重，留框大的', 'one_per_label')
    f = d.box(X, 772, W, 64, '⑤ 没人要的大图形（界面不显示）', 'find_uncaptioned')
    d.arrow((380, 652), (380, 678)); d.down(e, f)
    g = d.box(X, 884, W, 64, '⑥ 跨页图注（整篇再看一遍）', 'pair_facing_pages', 'doc')
    d.arrow((380, 836), (380, 882))
    h = d.box(X, 980, W, 110, '结果：图表列表', '按 PDF 字节 + 规则代码指纹缓存（rules_version）\n指纹算 figures.py 和 reading/pdf.py\n打开论文时叠加人工校正 FigureCatalog.overlay', 'out', mono_sub=False)
    d.down(g, h)
    d.save()


def caption_paths():
    d = Diagram('2-caption-paths', 760, 760, '图 2 一个图注的去向')
    top = d.box(230, 20, 300, 64, '这是图注还是表注？', 'caption_label', 'out')
    W = 320
    fx, tx = 20, 420
    d.arrow((330, 84), (330, 105), (fx+W/2, 105), (fx+W/2, 128)); d.note(fx+W/2-10, 98, '图注 Figure / 图', 12, 'end')
    d.arrow((430, 84), (430, 105), (tx+W/2, 105), (tx+W/2, 128)); d.note(tx+W/2+10, 98, '表注 Table / 表', 12)
    fig = [('③b 向上、向下串图形', '每段空白 ≤ 45pt（FIGURE_GAP）\n包括图注到第一块'),
           ('③d 左右 40pt 内的图形', '上下叠着的也按 45pt 串进来'),
           ('⑥ 前一页或后一页的整页图', '那一页没有任何图注\n图形占页面 25% 以上')]
    tab = [('③a 上下 60pt 内的有线表格', '网格表或三线表（NEAR）'),
           ('③a 第二轮：左右 40pt 内', '没被用掉、不属于别的表注'),
           ('③c 对齐的文字块', '先下方再上方，块间空白 ≤ 25pt'),
           ('③e 图片或画出来的表格', '整页统一方向取图形')]
    def chain(x, steps):
        y, prev = 130, None
        for title, sub in steps:
            b = d.box(x, y, W, 76, title, sub, mono_sub=False)
            if prev:
                d.down(prev, b, '没配上')
            prev, y = b, y+112
        miss = d.box(x, y, W, 56, '漏掉', '', 'warn')
        d.down(prev, miss, '没配上')
    chain(fx, fig); chain(tx, tab)
    d.note(380, 676, '每一步配上就停，没配上才往下走', 13, 'middle', '#173404')
    d.note(380, 700, '表注不走 ⑥；③d 对表注也会再试，但条件和 ③a 第二轮相同，实际不会多配上', anchor='middle')
    d.note(380, 724, '③b 在 ③c 之前：紧挨着图的无线表格，文字可能已被图包进去', anchor='middle')
    d.save()


def shared_state():
    d = Diagram('3-shared-state', 760, 560, '图 3 每页共享的状态')
    v = d.box(20, 200, 190, 120, '② PageView', 'captions 图注\nobstacles 障碍物\ngraphics 图形', mono_sub=False)
    d.group(250, 20, 220, 470, '③ 按顺序执行')
    ys = [64, 146, 228, 310, 392]
    names = [('a 有线表格', 'pair_line_tables'), ('b 图', 'pair_figures'), ('c 无线表格', 'pair_text_tables'),
             ('d 侧边', 'pair_side'), ('e 图片表格', 'pair_picture_tables')]
    boxes = [d.box(270, y, 180, 62, t, s) for y, (t, s) in zip(ys, names)]
    for a, b in zip(boxes, boxes[1:]):
        d.down(a, b)
    d.arrow((210, 260), (248, 260))
    board = d.box(550, 120, 190, 280, '共享状态（一页一份）',
                  '图形是否已被占\nGraphic.claimed\n\n表格线索是否已用\nevidence[i][3]\n\n已配好的区域 regions\n已配上的图注 matched\n结果 found', 'doc', mono_sub=False)
    d.arrow((472, 260), (548, 260), both=True)
    d.note(510, 246, '先看剩什么', 12, 'middle')
    d.note(510, 282, '配上后登记', 12, 'middle')
    d.arrow((645, 400), (645, 510))
    d.box(465, 512, 275, 40, '④ 去重 → ⑤ 没人要的 → ⑥ 跨页', '', 'out')
    d.note(20, 520, '后面的步骤只能用前面剩下的。\n改任何一步，后面所有步骤看到的都会变。', 13)
    d.save()


def verify():
    d = Diagram('4-verify', 760, 980, '图 4 改完代码怎么确认没改坏')
    X, W = 170, 420
    steps = [('改代码之前：保存当前版本，跑全库基线', 'git show HEAD:… → run_all.py', 'doc'),
             ('改 figures.py', '', 'page'),
             ('加一条测试，用构造的小 PDF 复现', 'test_figure_catalog.py', 'page'),
             ('跑测试', 'pytest', 'page'),
             ('改后再跑全库，和基线对比', 'run_all.py → compare.py', 'page'),
             ('把有变化的页画出来', 'render_changes.py：红虚框改前，绿框改后', 'page'),
             ('逐页判断：变好 / 变差 / 相同 / 有好有坏', 'JUDGE.md，可分给多个 agent', 'page')]
    y, boxes = 20, []
    for t, s, st in steps:
        boxes.append(d.box(X, y, W, 64, t, s, st, mono_sub=False))
        y += 100
    for a, b in zip(boxes, boxes[1:]):
        d.down(a, b)
    ok = d.box(X, y+30, W, 64, '按含义升版本号，更新版本表，写工程记录', '', 'ok')
    d.down(boxes[-1], ok, '没有变差')
    qa = d.box(X, y+130, W, 64, '全量 QA → 提交 → 部署', 'run_qa.py full', 'ok')
    d.down(ok, qa)
    tr = d.box(X+W+52, 620, 110, 64, '查决策记录', 'trace', 'warn')
    d.arrow((X+W, 652), (X+W+50, 652), label='有变差', at=(X+W+7, 642))
    d.arrow((X+W+107, 620), (X+W+107, 152), (X+W+2, 152), dashed=True)
    d.note(X+W+115, 400, '改了\n再来', 12)
    d.save()


def step_3a():
    d = Diagram('5-step-3a', 760, 820, '3a 有线表格的内部流程')
    d.group(20, 20, 720, 330, '找线索 table_evidence（每页一次，3a 和 3d 共用）')
    g = d.box(50, 70, 260, 64, '网格表', "find_tables('lines_strict')")
    r = d.box(380, 70, 330, 64, '横线（长于 60pt，分段的拼起来）', 'find_rules')
    rt = d.box(380, 165, 330, 70, '三线表：从表注上、下、侧边找起点', '同宽的线 ≥ 3 条 · find_ruled_tables', mono_sub=False)
    hd = d.box(380, 265, 330, 64, '补表头（只对往下找到的）· 切单元格', '切不出 3 行的整张丢掉', mono_sub=False)
    d.down(r, rt); d.down(rt, hd)
    dd = d.box(50, 265, 260, 64, '合并，去重', '与已有线索重叠 70% 以上不收', 'out', mono_sub=False)
    d.down(g, dd)
    d.arrow((380, 297), (312, 297))
    d.group(20, 380, 720, 380, '分给表注 pair_line_tables')
    q1 = d.box(60, 425, 640, 56, '每个表注 × 每条线索：同一栏、上下相距 < 60pt（表注印在框里算 0）', '', 'page')
    q2 = d.box(60, 505, 640, 56, '排除属于别的表注的表格（表注习惯方向 table_side）', '', 'page')
    q3 = d.box(60, 585, 640, 76, '多个表注抢同一张表时依次比', '① 表注背后没有表格文字的优先（text_rows）② 在习惯一侧的优先\n③ 距离近的优先 ④ 阅读顺序', mono_sub=False)
    q4 = d.box(60, 685, 640, 56, '第二轮：剩下的表注找左右 40pt 内没被用掉的表格（is_beside）', '', 'page')
    d.down(q1, q2); d.down(q2, q3); d.down(q3, q4)
    d.arrow((380, 350), (380, 423))
    d.note(380, 795, '还没配上的表注交给 ③c。决策记录里，这一步只记配上的。', anchor='middle')
    d.save()


def step_3b():
    d = Diagram('6-step-3b', 760, 900, '3b 图的内部流程')
    s = d.box(215, 20, 240, 56, '一个图注', '', 'out')
    d.group(20, 110, 720, 330, 'grow：上下各做一次')
    g1 = d.box(40, 160, 590, 56, '左右：在图注这一栏里找（span）；高度：到最近的障碍物（band）', '', 'page')
    g2 = d.box(40, 240, 590, 56, '范围里没被占的位图、矢量图；小字可以当“桥”', '', 'page')
    g3 = d.box(40, 320, 590, 70, '从近到远串：每段空白 ≤ 45pt 就接上，否则停', '包括图注到第一块（FIGURE_GAP）', mono_sub=False)
    d.down(g1, g2); d.down(g2, g3)
    d.arrow((630, 355), (660, 355), (660, 188), (632, 188), dashed=True)
    d.note(670, 250, '更宽就按\n新宽度再\n来，一共\n最多 3 轮', 12)
    d.arrow((335, 76), (335, 108))
    p = d.box(40, 470, 590, 70, '上下都有时，选第一块更近的一边', '向上那边少算 8pt（BELOW_BIAS），因为图注通常在图下方', mono_sub=False)
    d.arrow((335, 440), (335, 468))
    c = d.box(40, 570, 590, 70, '先收与图注左右重叠的图形，其余逐个加', '加了不能把一段正文的一半以上吞进来', mono_sub=False)
    l = d.box(40, 670, 590, 56, '标记已占（claim），包进贴着的小字（with_labels）', '面板字母、坐标轴标题', 'page', mono_sub=False)
    k = d.box(40, 756, 590, 56, '框还盖着正文？裁回图注这一栏', '', 'page')
    r = d.box(115, 838, 440, 50, '记入 regions / found / matched', '', 'ok')
    d.down(p, c); d.down(c, l); d.down(l, k); d.down(k, r)
    d.save()


if __name__ == '__main__':
    for draw in (overall, caption_paths, shared_state, verify, step_3a, step_3b):
        draw()
