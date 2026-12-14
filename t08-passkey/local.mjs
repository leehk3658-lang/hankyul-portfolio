import http from 'node:http';
import {database} from './sqlite.mjs';
import worker from './dist/server/index.js';
const db=database('.local.sqlite');
http.createServer(async(req,res)=>{
 try{const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const r=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}),{DB:db});
 for(const [k,v] of r.headers)if(k!=='set-cookie')res.setHeader(k,v);
 res.setHeader('Set-Cookie',r.headers.getSetCookie());res.writeHead(r.status);res.end(await r.text());
 }catch{res.writeHead(500);res.end()}
}).listen(Number(process.env.PORT||5173),'0.0.0.0');
