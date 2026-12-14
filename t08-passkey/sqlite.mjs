import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function database(file=':memory:'){
 const db=new DatabaseSync(file);
 if(!db.prepare("SELECT name FROM sqlite_master WHERE name='keys'").get())db.exec(readFileSync('drizzle/0000_auth.sql','utf8'));
 function statement(sql,args=[]){
  const q=db.prepare(sql);
  return {bind:(...v)=>statement(sql,v),first:()=>q.get(...args)||null,all:()=>({results:q.all(...args)}),run:()=>({meta:q.run(...args)})};
 }
 return {prepare:statement,batch(statements){db.exec('BEGIN');try{const result=statements.map(q=>q.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}};
}
