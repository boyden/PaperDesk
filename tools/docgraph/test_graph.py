import tempfile
import unittest
from pathlib import Path

from graph import DocumentGraph, references


class GraphTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.graph = DocumentGraph(self.root)
        self.graph.git_state = lambda: ('fixture', {})

    def tearDown(self):
        self.temp.cleanup()

    def write(self, path, text):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
        return target

    def test_real_links_reference_style_and_code_examples_are_distinct(self):
        source = '# Source\n[Target](product/item.md)\n`[not a link](no.md)`\n```md\n[also not](no.md)\n```\n[Reference][r]\n[r]: product/item.md\n'
        self.assertEqual(references(source), ['product/item.md', 'product/item.md'])
        self.write('docs/README.md', source)
        self.write('docs/product/item.md', '# Target')
        data = self.graph.snapshot()
        self.assertEqual(len(data['edges']), 1)
        self.assertEqual(data['brokenLinks'], [])

    def test_isolated_unreferenced_and_index_only_are_not_conflated(self):
        self.write('docs/README.md', '[A](product/a.md)')
        self.write('docs/product/a.md', '# A\n[B](../engineering/b.md)')
        self.write('docs/engineering/b.md', '# B')
        self.write('docs/qa/lone.md', '# Lone')
        nodes = {node['id']: node for node in self.graph.snapshot()['nodes']}
        self.assertTrue(nodes['docs/qa/lone.md']['isolated'])
        self.assertFalse(nodes['docs/README.md']['isolated'])
        self.assertTrue(nodes['docs/README.md']['unreferenced'])
        self.assertTrue(nodes['docs/product/a.md']['indexOnly'])
        self.assertFalse(nodes['docs/engineering/b.md']['indexOnly'])

    def test_cross_role_counts_direct_role_links_not_shared_hubs(self):
        self.write('docs/product/a.md', '[B](../engineering/b.md)\n[Shared](../FEATURE_STATUS.md)')
        self.write('docs/engineering/b.md', '# B')
        self.write('docs/FEATURE_STATUS.md', '# State')
        data = self.graph.snapshot()
        self.assertEqual(data['metrics']['links'], 2)
        self.assertEqual(data['metrics']['crossRole'], 1)

    def test_live_add_change_remove_are_memory_only_events(self):
        self.write('docs/product/a.md', '# A')
        self.assertEqual(self.graph.snapshot()['metrics']['sessionNew'], 0)
        added = self.write('docs/qa/b.md', '# B')
        self.assertEqual(self.graph.snapshot()['metrics']['sessionNew'], 1)
        self.write('docs/qa/b.md', '# Changed B')
        self.assertEqual(self.graph.snapshot()['events'][0]['kind'], 'changed')
        added.unlink()
        data = self.graph.snapshot()
        self.assertEqual(data['metrics']['sessionNew'], 0)
        self.assertEqual(data['events'][0]['kind'], 'removed')
        self.assertFalse((self.root / 'archive').exists())

    def test_untracked_is_not_a_new_file_during_this_session(self):
        self.write('docs/product/a.md', '# A')
        self.graph.git_state = lambda: ('fixture', {'docs/product/a.md': '??'})
        data = self.graph.snapshot()
        self.assertEqual(data['metrics']['untracked'], 1)
        self.assertEqual(data['metrics']['sessionNew'], 0)

    def test_scope_excludes_archive_data_licenses_and_symlinks(self):
        self.write('README.md', '# Root')
        self.write('docs/product/a.md', '# A')
        self.write('archive/private.md', 'Not served')
        self.write('app/data/private.md', 'Not served')
        self.write('app/licenses/LICENSE.md', 'Not served')
        (self.root / 'docs/link.md').symlink_to(self.root / 'archive/private.md')
        self.assertEqual(len(self.graph.snapshot()['nodes']), 2)
        for path in ['archive/private.md', 'app/data/private.md', '../private.md', 'docs/link.md']:
            with self.assertRaises(FileNotFoundError):
                self.graph.document(path)

    def test_duplicate_basenames_resolve_relative_to_each_source(self):
        self.write('docs/product/README.md', '[Own](item.md)')
        self.write('docs/engineering/README.md', '[Own](item.md)')
        self.write('docs/product/item.md', '# Product')
        self.write('docs/engineering/item.md', '# Engineering')
        edges = self.graph.snapshot()['edges']
        self.assertEqual({(e['source'], e['target']) for e in edges}, {
            ('docs/product/README.md', 'docs/product/item.md'),
            ('docs/engineering/README.md', 'docs/engineering/item.md')})

    def test_paths_are_optional_mentions_not_explicit_links(self):
        self.write('README.md', '# Root\n`docs/product/a.md`')
        self.write('docs/product/a.md', '# A')
        data = self.graph.snapshot()
        self.assertEqual(data['edges'][0]['types'], ['mention'])
        self.assertEqual(data['metrics']['links'], 0)
        self.assertEqual(data['metrics']['isolated'], 2)

    def test_directory_root_relative_and_anchor_references(self):
        self.write('README.md', '[Directory](docs/product/)\n[Anchor](/docs/product/item.md#known)\n[Bad](docs/product/item.md#absent)\n[Missing](docs/product/missing.md)')
        self.write('docs/product/README.md', '# Product index')
        self.write('docs/product/item.md', '# Item\n<a id="known"></a>\n## Known heading')
        data = self.graph.snapshot()
        self.assertEqual(data['metrics']['links'], 2)
        self.assertEqual({link['reason'] for link in data['brokenLinks']}, {'锚点不存在', '目标不存在'})

    def test_folders_without_readme_and_line_suffixed_code_links_are_not_broken(self):
        self.write('app/backend/app.py', 'print(1)\n')
        self.write('README.md', '[Folder](app/backend/)\n[Line](app/backend/app.py:12)\n[Line col](app/backend/app.py:12:4)\n'
                                '[Gone](app/backend/old.py:3)\n[Gone folder](app/missing/)')
        data = self.graph.snapshot()
        self.assertEqual(sorted(link['target'] for link in data['brokenLinks']), ['app/backend/old.py:3', 'app/missing/'])

    def test_explicit_architect_maintainer_is_classified_without_inferring_from_body(self):
        self.write('docs/engineering/a.md', '# A\n- 维护人：本聊天架构师。')
        self.write('docs/engineering/b.md', '# B\n本轮咨询架构师，不代表由其维护。')
        nodes = {node['id']: node for node in self.graph.snapshot()['nodes']}
        self.assertEqual(nodes['docs/engineering/a.md']['role'], 'architecture')
        self.assertEqual(nodes['docs/engineering/b.md']['role'], 'engineering')


if __name__ == '__main__':
    unittest.main()
