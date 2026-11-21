// ADR-08 E1/E2 (docs/architecture/08-app-layout.md): web/src is grouped by feature and its relative imports only
// point one way. This scans every relative import in web/src (JS static `import`/`export ... from`, dynamic
// `import()`, CSS `@import`) and checks each cross-directory edge against the allow table below. The table is the
// E2 diagram in 08-app-layout.md; when E2 changes, change it here in the same commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const SRC=fileURLToPath(new URL('../../web/src/',import.meta.url));

// E2 allow table: area -> areas (or single files, `area/file`) it may import. Imports inside one area are always
// allowed. `main` is web/src/main.jsx.
const WEB_IMPORT_ALLOW={
  main:['app'],
  app:['settings','reader','library','notes','translation','shared'],
  reader:['library','notes','translation','viewer','shared'],
  library:['shared'],
  notes:['shared'],
  translation:['shared','viewer/CoordinateAdapter.js'], // translation -> viewer: coordinate adapter only
  settings:['shared'],
  viewer:['shared'],
  shared:[],
};

const SOURCE=/\.(jsx?|mjs|css)$/;
const PATTERNS=[
  /(?:^|[;\n])\s*(?:import|export)\s+(?:[\w$*{},\s]+?\s+from\s+)?['"]([^'"\n]+)['"]/g, // static import / re-export
  /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,                                             // dynamic import()
  /@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)/g,                                            // CSS @import
];

function sourceFiles(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const full=path.join(dir,entry.name);
    return entry.isDirectory()?sourceFiles(full):SOURCE.test(entry.name)?[full]:[];
  });
}

function areaOf(rel){
  const parts=rel.split('/');
  return parts.length===1?(rel==='main.jsx'?'main':rel):parts[0];
}

// Resolve an extensionless specifier the way Vite does, so a file-level rule can match it.
function resolveTarget(from,spec){
  const base=path.resolve(path.dirname(from),spec.split('?')[0]);
  for(const candidate of [base,base+'.js',base+'.jsx',base+'.mjs',base+'.css',path.join(base,'index.js')]){
    try{if(readFileSync(candidate))return candidate;}catch{}
  }
  return base;
}

function webImportEdges(src=SRC){
  const edges=[];
  for(const file of sourceFiles(src)){
    const text=readFileSync(file,'utf8');
    const patterns=file.endsWith('.css')?PATTERNS.slice(2):PATTERNS.slice(0,2);
    for(const pattern of patterns)for(const match of text.matchAll(pattern)){
      const spec=match[1];
      if(!spec.startsWith('.'))continue;
      edges.push({from:path.relative(src,file).split(path.sep).join('/'),spec,to:path.relative(src,resolveTarget(file,spec)).split(path.sep).join('/')});
    }
  }
  return edges;
}

function importViolations(edges,allow=WEB_IMPORT_ALLOW){
  return edges.filter(({from,to})=>{
    const source=areaOf(from),target=areaOf(to);
    if(!(source in allow))return true;
    if(to.startsWith('..')||!(target in allow))return true;
    if(source===target)return false;
    return !allow[source].some(rule=>rule.includes('/')?rule===to:rule===target);
  }).map(({from,spec,to})=>`${from} imports '${spec}' (${areaOf(from)} -> ${to.startsWith('..')?'outside web/src':areaOf(to)})`);
}

test('ADR-08 E1: every top-level entry of web/src is an area in the E2 allow table',()=>{
  const entries=readdirSync(SRC,{withFileTypes:true}).map(entry=>entry.isDirectory()?entry.name:areaOf(entry.name));
  assert.deepEqual(entries.filter(name=>!(name in WEB_IMPORT_ALLOW)),[]);
  for(const area of Object.keys(WEB_IMPORT_ALLOW))assert.ok(entries.includes(area),'allow table lists missing area '+area);
});

test('ADR-08 E2: every relative import in web/src follows the dependency direction',()=>{
  const edges=webImportEdges();
  // The scanner must actually see imports of each kind, or an empty result would pass vacuously.
  assert.ok(edges.length>300,'too few imports found: '+edges.length);
  assert.ok(edges.some(edge=>edge.from==='main.jsx'&&edge.to==='app/AppShell.jsx'));
  assert.ok(edges.some(edge=>edge.from==='app/AppShell.jsx'&&edge.to==='settings/SettingsPanel.jsx'));
  assert.ok(edges.some(edge=>edge.from.endsWith('.jsx')&&edge.to.endsWith('.css')));
  assert.deepEqual(importViolations(edges),[]);
});

test('ADR-08 E2: the check rejects reverse, same-layer and out-of-tree imports',()=>{
  const edge=(from,to)=>({from,spec:'x',to});
  assert.deepEqual(importViolations([
    edge('app/AppShell.jsx','settings/SettingsPanel.jsx'),
    edge('reader/ReaderTools.jsx','notes/AttachmentManager.jsx'),
    edge('translation/SelectionTranslation.jsx','viewer/CoordinateAdapter.js'),
    edge('settings/ModelSettings.jsx','settings/SettingsAdvanced.jsx'),
  ]),[]);
  assert.equal(importViolations([
    edge('library/usePaperMenu.jsx','notes/AttachmentManager.jsx'),
    edge('translation/X.jsx','settings/SettingsAdvanced.jsx'),
    edge('settings/DataSettings.jsx','library/ReadPaperMigrationReport.jsx'),
    edge('shared/ui.jsx','library/PaperTable.jsx'),
    edge('notes/NoteEditor.jsx','reader/ReaderPage.jsx'),
    edge('translation/X.jsx','viewer/ReaderBridge.js'),
    edge('library/X.jsx','../outside.js'),
  ]).length,7);
});

test('ADR-08 E2: the shell hands notes and library components to the pages that may not import them',()=>{
  const shell=readFileSync(path.join(SRC,'app/AppShell.jsx'),'utf8');
  // Both paper menus (sidebar tree and main list) get the attachment manager; the data page gets the migration report.
  assert.match(shell,/usePaperMenu\(\{[^}]*\bAttachmentManager\b/);
  assert.match(shell,/<FolderTree [^>]*AttachmentManager=\{AttachmentManager\}/);
  assert.match(shell,/<SettingsPanel [^>]*MigrationReport=\{MigrationReport\}/);
  assert.match(shell,/<ReadPaperMigrationReport \{\.\.\.props\} NoteEditor=\{NoteEditor\}\/>/);
  assert.match(readFileSync(path.join(SRC,'library/FolderTree.jsx'),'utf8'),/usePaperMenu\(\{[^}]*\bAttachmentManager\b/);
  assert.match(readFileSync(path.join(SRC,'settings/SettingsPanel.jsx'),'utf8'),/<DataSettings [^>]*MigrationReport=\{MigrationReport\}/);
});
