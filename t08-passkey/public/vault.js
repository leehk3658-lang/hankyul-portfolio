const el=id=>document.getElementById(id);
const api=async(path,body)=>{
 const r=await fetch('/api/'+path,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Error(data.error);return data;
};
function clear(){
 el('items').replaceChildren();el('keys').replaceChildren();el('inside').hidden=true;
 el('guest').hidden=false;el('enroll').hidden=true;el('vault-state').textContent='잠김 · 패스키로 내 노트를 열 수 있습니다.';
}
async function refresh(){
 clear();const {account}=await api('state');if(!account)return;
 const [notes,keys]=await Promise.all([api('notes'),api('keys')]);
 el('guest').hidden=true;el('inside').hidden=false;el('vault-state').textContent='열림 · 내 계정 '+account.slice(0,8);
 for(const note of notes.items){const card=document.createElement('article'), title=document.createElement('strong'), p=document.createElement('p');
 title.textContent=note.title;p.textContent=note.body;card.append(title,p);el('items').append(card)}
 for(const key of keys){const li=document.createElement('li'),button=document.createElement('button');
 li.append(key.label+' · '+new Date(key.created).toLocaleDateString('ko-KR')+' ');button.textContent='삭제';button.disabled=keys.length===1;
 button.onclick=()=>run(async()=>{if(confirm(key.label+' 패스키를 삭제할까요?')){await api('keys/delete',{id:key.id});await refresh()}});li.append(button);el('keys').append(li)}
}
let busy=false;
async function run(fn){if(busy)return;busy=true;el('message').textContent='';
 try{await fn()}catch(e){el('message').textContent=e.name==='NotAllowedError'?'인증이 취소되었거나 사용할 수 있는 패스키가 없습니다.':e.message}finally{busy=false}}
function enroll(){el('enroll').hidden=false;el('label').focus()}
el('new').onclick=enroll;el('add').onclick=enroll;el('cancel').onclick=()=>{el('enroll').hidden=true;el('message').textContent='등록을 취소했습니다.'};
function support(){if(!window.PublicKeyCredential?.parseCreationOptionsFromJSON)throw Error('최신 Chrome, Edge 또는 Safari에서 HTTPS 주소를 열어 주세요.')}
el('enroll').onsubmit=e=>{e.preventDefault();run(async()=>{support();const label=el('label').value.trim();if(!label)throw Error('패스키 이름을 입력해 주세요.');
 const options=await api('register/options',{});const credential=await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)});
 await api('register/verify',{credential:credential.toJSON(),label});el('label').value='';await refresh();el('message').textContent='패스키를 등록했습니다.'})};
el('login').onclick=()=>run(async()=>{support();const options=await api('login/options',{});const credential=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
 await api('login/verify',{credential:credential.toJSON()});await refresh()});
el('logout').onclick=()=>run(async()=>{await api('logout',{});await refresh();el('message').textContent='로그아웃했습니다.'});
window.addEventListener('pageshow',()=>run(refresh));window.addEventListener('pagehide',clear);
