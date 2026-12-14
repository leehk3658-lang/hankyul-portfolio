import {mkdir, readFile, writeFile} from 'node:fs/promises';
const files = {'/':['text/html','index.html'],'/app.js':['text/javascript','app.js'],'/style.css':['text/css','style.css']};
for (const entry of Object.values(files)) entry[1] = await readFile(entry[1],'utf8');
const sources = [
  'README.md','package.json','.gitignore','.openai/hosting.json','index.html','style.css','app.js',
  'worker.mjs','local.mjs','build.mjs','diary.test.mjs','drizzle/0000_diary.sql','contracts/pds-schema-v2.json',
];
const links = sources.map(path=>'<li><a href="/source/'+path+'">'+path+'</a></li>').join('');
files['/source']=['text/html','<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><title>Plan–Do–See 소스</title><main><h1>Plan–Do–See 소스</h1><p><a href="/">다이어리 열기</a></p><ul>'+links+'</ul></main></html>'];
for (const path of sources) files['/source/'+path]=['text/plain',await readFile(path,'utf8')];
await mkdir('dist/server',{recursive:true});
const worker = await readFile('worker.mjs','utf8');
await writeFile('dist/server/index.js',worker.replace("import page from './page.mjs';",()=> 'const page = '+JSON.stringify(files)+';'));
