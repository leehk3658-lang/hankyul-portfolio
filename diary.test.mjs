import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from './dist/server/index.js';
import {binding} from './local.mjs';

test('server DB preserves history, links, UTC times and unique completion',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'pds-test-'));
  const path=join(folder,'diary.sqlite');
  const env={DB:binding(path)};
  t.after(()=>{env.DB.close();rmSync(folder,{recursive:true,force:true});});
  const origin='https://diary.example';
  const request=body=>worker.fetch(new Request(origin+'/api/diary',body?{
    method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body),
  }:{}),env);
  const save=async body=>{
    const response=await request(body);
    assert.equal(response.status,200,await response.text());
  };
  const read=async()=> (await request()).json();
  const id=crypto.randomUUID(), taskId=crypto.randomUUID(), runId=crypto.randomUUID();
  const original={id,table:'plans',title:'검증용 계획',start_date:'2026-12-14',end_date:'2026-12-20',priority:'높음',criteria:'회고 근거 확인',estimate:100};
  await save({...original,action:'create'});
  await save({...original,action:'edit',estimate:120});
  const first=await read();
  assert.equal(first.plan_history[0].estimate,100);
  const title='<script>document.body.remove()</script>';
  await save({id:taskId,table:'tasks',action:'create',plan_id:id,title,due:'2026-12-16',priority:'보통',tag:'검증',estimate:30});
  await save({id:runId,table:'runs',action:'create',task_id:taskId,started:'2026-12-15T09:00',ended:'2026-12-15T09:40',blocker:'확인 필요'});
  const complete={id:taskId,table:'tasks',action:'complete'};
  await Promise.all([save(complete),save(complete)]);
  await save({id,table:'reviews',action:'save',improvement:'검증 시간을 10분 추가'});
  const next=crypto.randomUUID();
  await save({...original,id:next,criteria:'검증 시간을 10분 추가',from_review:id,action:'create'});
  const before=await read();
  assert.equal(before.completions.length,1);
  assert.equal(before.tasks[0].title,title);
  assert.equal(before.plans.find(p=>p.id===id).estimate,120);
  assert.equal(before.runs[0].started,'2026-12-15T00:00:00.000Z');
  assert.equal(before.runs[0].minutes,40);
  assert.equal(before.plans.find(p=>p.id===next).from_review,id);
  env.DB.close();
  env.DB=binding(path);
  assert.deepEqual(await read(),before);
  await save({...complete,action:'reopen'});
  assert.equal((await read()).completions.length,0);
  await save({id:taskId,table:'tasks',action:'delete'});
  assert.equal((await read()).tasks[0].deleted,1);
  assert.match((await worker.fetch(new Request(origin),env)).headers.get('content-security-policy'),/script-src 'self'/);
});
