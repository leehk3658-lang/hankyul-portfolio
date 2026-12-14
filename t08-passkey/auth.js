import {generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse} from '@simplewebauthn/server';
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode = str => Uint8Array.from(atob(str.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const hash = async str => encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str))));
const fail = (status,message) => {throw Object.assign(new Error(message),{status})};
const cookie = (name,value,age) => '__Host-'+name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
export async function api(req,db,origin) {
 const url = new URL(req.url), path = url.pathname, now = Date.now();
 const stmt = (sql,...args)=>db.prepare(sql).bind(...args);
 const first = (sql,...args)=>stmt(sql,...args).first();
 const all = async(sql,...args)=>(await stmt(sql,...args).all()).results;
 const headers = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 const reply = (data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 const cookies = Object.fromEntries((req.headers.get('Cookie')||'').split(/; */).map(s=>s.split('=')));
 const sid = await hash(cookies['__Host-sid']||'');
 const session = await first('SELECT account FROM sessions WHERE id=? AND expires>?',sid,now);
 const account = session?.account, rpID = new URL(origin).hostname;
 try {
  if(req.method==='GET'){
   if(path==='/api/state')return reply({account:account||null});
   if(!account)fail(401,'패스키 로그인이 필요합니다.');
   if(path==='/api/keys')return reply(await all('SELECT id,label,created FROM keys WHERE account=? ORDER BY created',account));
   if(path==='/api/notes'||path.startsWith('/api/notes/')){
    if(path!=='/api/notes' && path!=='/api/notes/'+account)fail(403,'이 계정의 자료를 열 권한이 없습니다.');
    return reply({account,items:await all('SELECT title,body FROM notes WHERE account=? ORDER BY title',account)});
   }
   fail(404,'경로를 확인해 주세요.');
  }
  if(req.method!=='POST'||req.headers.get('Origin')!==origin)fail(403,'요청 출처를 확인해 주세요.');
  if(!req.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'JSON 요청이 필요합니다.');
  const raw=await req.text();
  if(raw.length>65536)fail(413,'요청이 너무 큽니다.');
  let body;try{body=JSON.parse(raw)}catch{fail(400,'JSON을 확인해 주세요.')}
  if(path==='/api/logout'){
   await stmt('DELETE FROM sessions WHERE id=?',sid).run();
   headers.append('Set-Cookie',cookie('sid','',0)); return reply({ok:true});
  }
  if(path==='/api/keys/delete'){
   if(!account)fail(401,'패스키 로그인이 필요합니다.');
   const result=await stmt('DELETE FROM keys WHERE id=? AND account=? AND (SELECT count(*) FROM keys WHERE account=?)>1 RETURNING id',body.id,account,account).first();
   if(!result)fail(409,'삭제할 수 없습니다. 계정에 패스키 한 개 이상이 필요합니다.');
   return reply({ok:true});
  }
  const match=path.match(/^\/api\/(register|login)\/(options|verify)$/);
  if(!match)fail(404,'경로를 확인해 주세요.');
  const [,kind,step]=match, register=kind==='register';
  if(step==='options'){
   const owner=register?(account||random()):null;
   const options=register?await generateRegistrationOptions({rpName:'관찰의 기록',rpID,userName:'노트 '+owner.slice(0,8),userID:decode(owner),attestationType:'none',supportedAlgorithmIDs:[-7,-257],authenticatorSelection:{residentKey:'required',userVerification:'required'},excludeCredentials:(await all('SELECT id FROM keys WHERE account=?',owner)).map(k=>({id:k.id}))}):await generateAuthenticationOptions({rpID,userVerification:'required'});
   const token=random();
   await db.batch([stmt('DELETE FROM flows WHERE expires<=? OR id=?',now,await hash(cookies['__Host-flow']||'')),stmt('DELETE FROM sessions WHERE expires<=?',now),stmt('INSERT INTO flows VALUES(?,?,?,?,?,?)',await hash(token),kind,owner,options.challenge,now+120000,account?sid:null)]);
   headers.append('Set-Cookie',cookie('flow',token,120));return reply(options);
  }
  const flow=await first('DELETE FROM flows WHERE id=? RETURNING *',await hash(cookies['__Host-flow']||''));
  headers.append('Set-Cookie',cookie('flow','',0));
  if(!flow||flow.kind!==kind||flow.expires<=now||flow.session!==(account?sid:null))fail(401,'인증 요청이 만료되었거나 이미 사용되었습니다.');
  const common={response:body.credential,expectedChallenge:flow.challenge,expectedRPID:rpID,expectedOrigin:origin,requireUserVerification:true};
  const token=random(), sessionHash=await hash(token);
  const openSession=owner=>stmt('INSERT INTO sessions VALUES(?,?,?)',sessionHash,owner,now+3600000);
  if(register){
   const label=String(body.label||'').trim();
   if(!label||label.length>40)fail(400,'패스키 이름을 1~40자로 입력해 주세요.');
   let verified;try{verified=await verifyRegistrationResponse(common)}catch{fail(401,'등록 응답을 검증할 수 없습니다.')}
   if(!verified.verified)fail(401,'등록 검증에 실패했습니다.');
   const key=verified.registrationInfo.credential, owner=flow.account;
   const writes=[stmt('INSERT INTO keys VALUES(?,?,?,?,?,?)',key.id,owner,encode(key.publicKey),key.counter,label,new Date(now).toISOString())];
   if(!account){
    const code=random().slice(0,8);
    for(const [title,body] of [['프로젝트 메모','달빛 온실의 센서 배치도를 그렸다.'],['지원 목록','가상의 별숲 연구소를 후보에 적었다.'],['개인 회고','관찰 결과를 한 줄씩 정리해 보았다.']])writes.push(stmt('INSERT INTO notes VALUES(?,?,?)',owner,title,body+' · '+code));
    writes.push(openSession(owner));
   }
   await db.batch(writes);
   if(!account)headers.append('Set-Cookie',cookie('sid',token,3600));
   return reply({ok:true});
  }
  const key=await first('SELECT * FROM keys WHERE id=?',body.credential?.id||'');
  if(!key||body.credential?.response?.userHandle!==key.account)fail(401,'이 계정에서 사용할 수 없는 패스키입니다.');
  let verified;try{verified=await verifyAuthenticationResponse({...common,credential:{id:key.id,publicKey:decode(key.pub),counter:key.counter}})}catch{fail(401,'서명을 확인할 수 없습니다.')}
  if(!verified.verified)fail(401,'서명을 확인할 수 없습니다.');
  const results=await db.batch([stmt('INSERT INTO sessions SELECT ?,account,? FROM keys WHERE id=? AND counter=?',sessionHash,now+3600000,key.id,key.counter),stmt('UPDATE keys SET counter=? WHERE id=? AND counter=?',verified.authenticationInfo.newCounter,key.id,key.counter)]);
  if(!results[0].meta.changes)fail(401,'패스키 상태가 변경되었습니다.');
  headers.append('Set-Cookie',cookie('sid',token,3600));return reply({ok:true});
 }catch(e){return reply({error:e.status?e.message:'요청을 처리하지 못했습니다.'},e.status||500)}
}
