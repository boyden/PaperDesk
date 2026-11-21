// Build helper (npm predev/prebuild, QA "assets" step): copy PDF.js fonts, cMaps, wasm decoders, images and the
// licence from node_modules/pdfjs-dist into web/public/pdfjs (regenerated each run) and licenses/.
import {cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../../',import.meta.url));
const source=path.join(root,'node_modules/pdfjs-dist');
const target=path.join(root,'web/public/pdfjs');
const {version}=JSON.parse(await readFile(path.join(source,'package.json'),'utf8'));
// Generated assets owned by this build script; no application data is stored here.
await rm(target,{recursive:true,force:true});
await mkdir(target,{recursive:true});
for(const name of ['cmaps','standard_fonts','wasm'])await cp(path.join(source,name),path.join(target,name),{recursive:true});
await cp(path.join(source,'web/images'),path.join(target,'images'),{recursive:true});
await cp(path.join(source,'LICENSE'),path.join(target,'LICENSE'));
await writeFile(path.join(target,'version.json'),JSON.stringify({package:'pdfjs-dist',version})+'\n');
await mkdir(path.join(root,'licenses'),{recursive:true});
await cp(path.join(source,'LICENSE'),path.join(root,'licenses','pdfjs-dist-LICENSE'));
console.log(`Prepared local PDF.js ${version} fonts and decoder assets.`);
