import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './dist/server/index.js';
export function binding(filename) {
  const db = new DatabaseSync(filename);
  if (!db.prepare("SELECT name FROM sqlite_master WHERE name='plans'").get()) {
    db.exec(readFileSync(new URL('./drizzle/0000_diary.sql',import.meta.url),'utf8'));
  }
  return {
    prepare(sql) {
      return {bind(...args) {
        const statement = db.prepare(sql);
        return {
          first:()=>statement.get(...args),
          run:()=>statement.run(...args),
          all:()=>({results:statement.all(...args)}),
        };
      }};
    },
    batch(statements) {
      db.exec('BEGIN');
      try {
        const result = statements.map(statement=>statement.all());
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close:()=>db.close(),
  };
}
if (process.argv[1] && import.meta.url === new URL('file:'+process.argv[1]).href) {
  const env = {DB:binding(process.env.PDS_DB || 'diary.sqlite')};
  const port = Number(process.env.PORT || 3000);
  createServer(async (req,res) => {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
      if (Buffer.concat(chunks).length > 64000) { res.writeHead(413).end(); return; }
    }
    const request = new Request(new URL(req.url,'http://'+req.headers.host),{
      method:req.method,headers:req.headers,body:chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const response = await worker.fetch(request,env);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(port,'0.0.0.0',()=>console.log('Plan–Do–See · http://localhost:'+port));
}
