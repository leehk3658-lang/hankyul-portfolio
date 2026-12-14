import page from './page.mjs';

const fields = {
  plans: ['title','start_date','end_date','priority','criteria','estimate'],
  tasks: ['title','due','priority','tag','estimate'],
  runs: ['started','ended','blocker'],
};
const tables = ['plans','plan_history','tasks','completions','runs','reviews'];
const headers = {
  'x-content-type-options':'nosniff',
  'cache-control':'no-store',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const json = (data,status=200) => Response.json(data,{status,headers});
class InputError extends Error {}
function requireInput(ok,message) {
  if (!ok) throw new InputError(message);
}
function date(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
function values(table, body) {
  return fields[table].map(key => {
    const value = body[key];
    let ok = typeof value === 'string' && value.length <= 2000 &&
      (value.trim().length > 0 || ['tag','blocker'].includes(key));
    if (['start_date','end_date','due'].includes(key)) ok = date(value);
    if (key === 'priority') ok = ['높음','보통','낮음'].includes(value);
    if (key === 'estimate') ok = Number.isInteger(value) && value >= 0 && value <= 100000;
    if (['started','ended'].includes(key)) ok = typeof value === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && date(value.slice(0,10)) &&
      Number.isFinite(Date.parse(value + ':00+09:00'));
    requireInput(ok,'입력값을 확인하세요: ' + key);
    return typeof value === 'string' ? value.trim() : value;
  });
}

export async function handle(request, env) {
  const url = new URL(request.url);
  const db = env.DB;
  const query = (sql,...args) => db.prepare(sql).bind(...args);
  if (request.method === 'GET' && Object.hasOwn(page,url.pathname)) {
    const [type, content] = page[url.pathname];
    return new Response(content,{headers:{...headers,'content-type':type+'; charset=utf-8'}});
  }
  if (url.pathname !== '/api/diary') return json({error:'페이지를 찾을 수 없습니다.'},404);
  try {
    if (request.method === 'GET') {
      const data = await db.batch(tables.map(table => query('SELECT * FROM '+table)));
      return json(Object.fromEntries(tables.map((table,i)=>[table,data[i].results])));
    }
    requireInput(request.method === 'POST' && request.headers.get('origin') === url.origin &&
      request.headers.get('content-type')?.startsWith('application/json'),'요청 경로를 확인하세요.');
    const raw = await request.text();
    requireInput(raw.length <= 16000,'입력 내용이 너무 깁니다.');
    let body;
    try { body = JSON.parse(raw); } catch { throw new InputError('요청 형식이 올바르지 않습니다.'); }
    requireInput(body && typeof body === 'object','요청을 확인하세요.');
    const {table,action,id} = body;
    requireInput(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id),'기록 ID를 확인하세요.');
    const exists = async (sql,...args) => requireInput(await query(sql,...args).first(),'연결된 기록을 찾을 수 없습니다.');
    const activePlan = 'SELECT id FROM plans WHERE id=? AND deleted=0';
    const activeTask = 'SELECT t.id FROM tasks t JOIN plans p ON p.id=t.plan_id WHERE t.id=? AND t.deleted=0 AND p.deleted=0';
    const activeRun = 'SELECT r.id FROM runs r JOIN tasks t ON t.id=r.task_id JOIN plans p ON p.id=t.plan_id WHERE r.id=? AND t.deleted=0 AND p.deleted=0';
    if (table === 'reviews' && action === 'save') {
      await exists(activePlan,id);
      requireInput(typeof body.improvement === 'string' && body.improvement.trim() && body.improvement.length <= 2000,'개선점을 입력하세요.');
      await query('INSERT INTO reviews VALUES (?,?) ON CONFLICT(plan_id) DO UPDATE SET improvement=excluded.improvement',id,body.improvement.trim()).run();
    } else if (table === 'tasks' && ['complete','reopen'].includes(action)) {
      await exists(activeTask,id);
      await query(action === 'complete' ? 'INSERT INTO completions(task_id) VALUES (?) ON CONFLICT(task_id) DO NOTHING' : 'DELETE FROM completions WHERE task_id=?',id).run();
    } else {
      requireInput(Object.hasOwn(fields,table) && ['create','edit','delete'].includes(action),'지원하지 않는 작업입니다.');
      const active = {plans:activePlan,tasks:activeTask,runs:activeRun}[table];
      if (action !== 'create') await exists(active,id);
      if (action === 'delete') {
        await query(table === 'runs' ? 'DELETE FROM runs WHERE id=?' : 'UPDATE '+table+' SET deleted=1 WHERE id=?',id).run();
      } else {
        const columns = [...fields[table]];
        const args = values(table,body);
        if (table === 'plans') {
          requireInput(body.start_date <= body.end_date,'종료일은 시작일 이후여야 합니다.');
          if (action === 'create' && body.from_review) {
            await exists('SELECT plan_id FROM reviews WHERE plan_id=?',body.from_review);
            columns.push('from_review');
            args.push(body.from_review);
          }
        }
        if (table === 'tasks' && action === 'create') {
          await exists(activePlan,body.plan_id);
          columns.push('plan_id');
          args.push(body.plan_id);
        }
        if (table === 'runs') {
          const start = new Date(body.started + ':00+09:00');
          const end = new Date(body.ended + ':00+09:00');
          requireInput(end > start,'종료 시각은 시작 시각보다 늦어야 합니다.');
          args[0]=start.toISOString();
          args[1]=end.toISOString();
          columns.push('minutes');
          args.push((end-start)/60000);
          if (action === 'create') {
            await exists(activeTask,body.task_id);
            columns.push('task_id');
            args.push(body.task_id);
          }
        }
        const write = action === 'create'
          ? query('INSERT INTO '+table+'(id,'+columns.join(',')+') VALUES ('+Array(args.length+1).fill('?').join(',')+')',id,...args)
          : query('UPDATE '+table+' SET '+columns.map(key=>key+'=?').join(',')+' WHERE id=?',...args,id);
        if (table === 'plans' && action === 'edit') {
          const snapshot = fields.plans.join(',');
          await db.batch([query('INSERT INTO plan_history(plan_id,'+snapshot+') SELECT id,'+snapshot+' FROM plans WHERE id=?',id),write]);
        } else await write.run();
      }
    }
    return json({ok:true});
  } catch (err) {
    return err instanceof InputError ? json({error:err.message},400) : json({error:'서버 DB 작업을 완료하지 못했습니다. 다시 시도하세요.'},500);
  }
}
export default {fetch:handle};
