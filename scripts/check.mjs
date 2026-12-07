#!/usr/bin/env node
// Local/offline validation only: no production login, cron, API or database.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));process.chdir(root);
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
function run(label,command,args){
  const r=spawnSync(command,args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
  if(r.error||r.status!==0){console.error('FALHOU: '+label);if(r.stdout)process.stderr.write(r.stdout);if(r.stderr)process.stderr.write(r.stderr);if(r.error)console.error(r.error.message);process.exit(r.status||1);}
}
const js=files('js').concat(files('api')).filter(f=>/\.(?:js|mjs)$/.test(f)&&!f.includes('.test.'));
for(const file of js)run('sintaxe de '+file,process.execPath,['--check',file]);
console.log('OK: sintaxe de '+js.length+' arquivos JavaScript.');
const tests=files('tests').filter(f=>/\.test\.(?:cjs|mjs)$/.test(f)).concat(files('api/_lib').filter(f=>/\.test\.mjs$/.test(f)));
run('contratos de módulos, navegação, andamentos, painel e APIs',process.execPath,['--test',...tests]);
console.log('OK: '+tests.length+' arquivos de testes JavaScript, incluindo ordem de carga e estrutura da tela.');
run('coletores DataJud/DJEN com dados sintéticos',process.env.PYTHON||'python3',['-m','unittest','discover','-s','ops/datajud','-p','test_*.py']);
console.log('OK: testes dos coletores DataJud/DJEN. Nenhum serviço externo foi chamado.');
