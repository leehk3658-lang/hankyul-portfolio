import assert from 'node:assert/strict';
import {randomBytes,createHash,generateKeyPairSync,sign} from 'node:crypto';
import {encodeCBOR} from '@levischuck/tiny-cbor';
import {writeFileSync} from 'node:fs';
import {api} from './auth.js';
import {database} from './sqlite.mjs';
const db=database(), origin='https://fixture.example', transcript=[];
const code=b=>Buffer.from(b).toString('base64url');
const digest=b=>createHash('sha256').update(b).digest();
const rp=digest('fixture.example');
const record=s=>transcript.push(s);
function device(){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
 const jwk=publicKey.export({format:'jwk'}),id=randomBytes(32);
 const pub=Buffer.from(encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]])));
 let owner;
 return {id:code(id),pub:code(pub),register(opts){
  owner=opts.user.id;
  const client=JSON.stringify({type:'webauthn.create',origin,challenge:opts.challenge});
  const data=Buffer.concat([rp,Buffer.from([69,0,0,0,0]),Buffer.alloc(16),Buffer.from([0,id.length]),id,pub]);
  return {id:code(id),rawId:code(id),type:'public-key',clientExtensionResults:{},response:{clientDataJSON:code(client),attestationObject:code(encodeCBOR(new Map([['fmt','none'],['attStmt',new Map()],['authData',data]])))}};
 },login(opts,valid=true){
  const client=JSON.stringify({type:'webauthn.get',origin,challenge:opts.challenge});
  const data=Buffer.concat([rp,Buffer.from([5,0,0,0,0])]);
  const sig=sign('sha256',Buffer.concat([data,digest(client)]),privateKey);if(!valid)sig[sig.length-1]^=1;
  return {id:code(id),rawId:code(id),type:'public-key',clientExtensionResults:{},response:{authenticatorData:code(data),clientDataJSON:code(client),signature:code(sig),userHandle:owner}};
 }};
}
function browser(label){
 const jar={};
 async function request(path,body,status=200){
  const headers={Origin:origin,Cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; '),'Content-Type':'application/json'};
  const method=body===undefined?'GET':'POST';
  const res=await api(new Request(origin+'/api/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),db,origin);
  const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));
  for(const c of res.headers.getSetCookie()){const [name,value]=c.split(';')[0].split('=');jar[name]=value}
  record(label+' '+method+' /api/'+path+' → '+res.status+' '+JSON.stringify(data).slice(0,900));return data;
 }
 return {jar,request};
}
record('로컬 통합 시험 · SQLite · Node 가상 인증기 · 개인키는 테스트 프로세스 메모리에만 보관. 쿠키 값 전부 생략.');
const a=browser('A'),b=browser('B'),a1=device(),a2=device(),b1=device();
await a.request('notes',undefined,401);
const abandoned=await a.request('register/options',{});assert.equal(db.prepare('SELECT count(*) AS n FROM keys').first().n,0);record('등록 대화상자 취소에 해당하는 검증 요청 생략 → 자격 증명 0개');
async function register(client,key,label){
 const opts=await client.request('register/options',{}),cred=key.register(opts);
 if(key===a1){assert.notEqual(opts.challenge,abandoned.challenge);record('등록 요청 본문 '+JSON.stringify({credential:cred,label}))}
 await client.request('register/verify',{credential:cred,label});
 const stored=db.prepare('SELECT pub FROM keys WHERE id=?').bind(key.id).first();assert.equal(stored.pub,key.pub);
 record('저장한 COSE 공개키 '+stored.pub);
}
async function login(client,key,status=200,valid=true){
 const opts=await client.request('login/options',{}), credential=key.login(opts,valid);
 await client.request('login/verify',{credential},status);return {opts,credential};
}
await register(a,a1,'노트북 가상 키');await register(a,a2,'예비 가상 키');await register(b,b1,'별숲 가상 키');
assert.equal((await a.request('keys')).length,2);
const saved=a.jar['__Host-sid'];await a.request('logout',{});a.jar['__Host-sid']=saved;await a.request('notes',undefined,401);
const bad=await login(a,a1,401,false);
const opts=await a.request('login/options',{});assert.notEqual(opts.challenge,bad.opts.challenge);
const flow=a.jar['__Host-flow'],cred=a1.login(opts);
await a.request('login/verify',{credential:cred});
const replay=browser('동일 요청 재전송');replay.jar['__Host-flow']=flow;await replay.request('login/verify',{credential:cred},401);
const notesA=await a.request('notes'),notesB=await b.request('notes');assert.notDeepEqual(notesA.items,notesB.items);
await a.request('notes/'+notesB.account,undefined,403);assert.equal((await b.request('notes')).items.length,notesB.items.length);
await b.request('notes/'+notesA.account,undefined,403);assert.equal((await a.request('notes')).items.length,notesA.items.length);
assert.deepEqual(await a.request('notes?account='+notesB.account),notesA);
await a.request('keys/delete',{id:a1.id});await a.request('logout',{});
await login(a,a1,401);await login(a,a2);await a.request('notes');await a.request('keys/delete',{id:a2.id},409);
record('교차 권한 검사 전후 A 3→3, B 3→3. 삭제한 키 401, 남은 키 200. 모든 단언 통과.');
writeFileSync('evidence.txt',transcript.join('\n')+'\n');console.log('PASS · '+transcript.length+' evidence lines');
