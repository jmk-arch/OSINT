import {readFile,readdir,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {normalizeRecord,parseImport} from '../public/lib/core.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const required=['public/index.html','public/app.js','public/styles.css','public/data/demo.json','api/config.js','api/session.js','api/search.js','api/health.js','scripts/dev-server.mjs','vercel.json'];
for(const name of required) await access(path.join(root,name));
let checked=0;
async function walk(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) await walk(file);
    else if(/\.(m?js)$/.test(entry.name)){
      const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
      if(result.status!==0) throw new Error(result.stderr||`Invalid JavaScript: ${file}`);
      checked++;
    }
  }
}
for(const name of ['public','api','server','scripts','tests']) await walk(path.join(root,name));
const records=JSON.parse(await readFile(path.join(root,'public/data/demo.json'),'utf8'));
const clean=records.map(normalizeRecord);
if(new Set(clean.map(x=>x.id)).size!==clean.length) throw new Error('Duplicate demo IDs');
for(const ext of ['json','csv']){
  const result=parseImport(await readFile(path.join(root,`public/data/import-example.${ext}`),'utf8'),`import-example.${ext}`);
  if(result.rejected || !result.records.length) throw new Error(`Invalid ${ext} import template`);
}
const config=JSON.parse(await readFile(path.join(root,'vercel.json'),'utf8'));
if(config.outputDirectory!=='dist'||config.buildCommand!=='npm run build') throw new Error('Unexpected deployment configuration');
console.log(`TRACEFIELD check passed: ${checked} JavaScript files, ${clean.length} demo records, import templates and Vercel configuration.`);
