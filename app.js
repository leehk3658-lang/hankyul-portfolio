const $ = id => document.getElementById(id);
let data;
let selected;
let metric;
let editor;
let loadingEditor = false;
let filters = {q:'',status:'',priority:'',tag:'',sort:'due'};
let period = {from:'',to:''};
const priorities = ['높음','보통','낮음'];
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
const kst = value => new Date(Date.parse(value)+9*3600000).toISOString().slice(0,16);
const timestamp = value => kst(value).replace('T',' ')+' KST';
const plan = () => data?.plans.find(row=>row.id===selected && !row.deleted);

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, action, cls='quiet') {
  const node = el('button',text,cls);
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}
async function api(body) {
  const response = await fetch('/api/diary',body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
async function refresh() {
  data = await api();
  if (!plan()) selected = data.plans.find(row=>!row.deleted)?.id;
  render();
}
function status(text,error=false) {
  $('status').textContent=text;
  $('status').classList.toggle('error',error);
}
async function mutate(body,node) {
  if (node) node.disabled = true;
  try {
    await api(body);
    await refresh();
    status('서버에 저장했습니다.');
  } catch(error) {
    status(error.message,true);
  } finally {
    if (node) node.disabled = false;
  }
}
const item = (name,label,type='text',options) => ({name,label,type,options});
const priority = item('priority','우선순위','select',priorities);
const estimate = item('estimate','예상 시간(분)','number');
const definitions = {
  plans:[item('title','계획 이름'),item('start_date','시작일','date'),item('end_date','종료일','date'),priority,item('criteria','성공 기준','textarea'),estimate],
  tasks:[item('title','할 일'),item('due','마감일','date'),priority,item('tag','태그'),estimate],
  runs:[item('started','시작 시각(KST)','datetime-local'),item('ended','종료 시각(KST)','datetime-local'),item('blocker','막힘 사유','textarea')],
  reviews:[item('improvement','다음 계획에 반영할 개선점','textarea')],
};
function select(options,value) {
  const input = el('select');
  for (const entry of options) {
    const [key,label] = Array.isArray(entry) ? entry : [entry,entry];
    const option = el('option',label);
    option.value = key;
    input.append(option);
  }
  input.value=value;
  return input;
}
function open(table, title, row={}, parent={}) {
  const initial = {start_date:today(),end_date:today(),due:today(),priority:'보통',estimate:0,...row};
  editor = {table,action:table==='reviews'?'save':row.id?'edit':'create',id:row.id || crypto.randomUUID(),...parent};
  $('form-title').textContent = title;
  $('form-error').textContent = '';
  $('fields').replaceChildren();
  for (const {name,label,type,options} of definitions[table]) {
    const wrapper=el('label',label);
    const input=type==='select'?select(options,initial[name]):el(type==='textarea'?'textarea':'input');
    if (input.tagName==='INPUT') input.type=type;
    if (type==='number') {input.min=0; input.max=100000; input.step=1;}
    if (['text','textarea'].includes(type)) input.maxLength=2000;
    input.name=name;
    input.required=!['tag','blocker'].includes(name);
    input.value=initial[name] ?? '';
    wrapper.append(input);
    $('fields').append(wrapper);
  }
  $('dialog').showModal();
}
$('cancel').onclick=()=>{if (!loadingEditor) $('dialog').close();};
$('dialog').addEventListener('cancel',event=>{if (loadingEditor) event.preventDefault();});
$('editor').onsubmit=async event=>{
  event.preventDefault();
  if (loadingEditor) return;
  loadingEditor=true;
  $('save').disabled=true;
  $('form-error').textContent='';
  const payload={...editor,...Object.fromEntries(new FormData(event.target))};
  if ('estimate' in payload) payload.estimate=Number(payload.estimate);
  try {
    await api(payload);
    if (payload.table==='plans') selected=payload.id;
    $('dialog').close();
    await refresh();
    status('서버에 저장했습니다.');
  } catch (error) {
    if ($('dialog').open) $('form-error').textContent=error.message;
    else status(error.message,true);
  } finally {
    loadingEditor=false;
    $('save').disabled=false;
  }
};
$('new-plan').onclick=()=>open('plans','새 계획');
$('export').onclick=async ()=>{
  try {
    const records=await api();
    const url=URL.createObjectURL(new Blob([JSON.stringify({schema_version:2,exported_at:new Date().toISOString(),...records},null,2)],{type:'application/json'}));
    const anchor=el('a'); anchor.href=url; anchor.download='pds-'+today()+'.json'; anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch(error) {status(error.message,true);}
};
function remove(table,id,label) {
  return button('삭제',event=>{
    if (confirm(label+'을(를) 삭제할까요?')) mutate({table,id,action:'delete'},event.currentTarget);
  });
}
function panel(title,...controls) {
  const box=el('section',undefined,'panel');
  const top=el('div',undefined,'toolbar');
  top.append(el('h2',title),...controls);
  box.append(top);
  return box;
}
function taskCard(task, completed, runs) {
  const box=el('article',undefined,'record');
  box.id='task-'+task.id;
  const done=completed.get(task.id);
  const toolbar=el('div',undefined,'toolbar');
  const actions=el('div',undefined,'actions');
  actions.append(
    button(done?'완료 취소':'완료',event=>mutate({table:'tasks',id:task.id,action:done?'reopen':'complete'},event.currentTarget)),
    button('수정',()=>open('tasks','할 일 수정',task)),remove('tasks',task.id,'할 일'));
  toolbar.append(el('h3',task.title),actions);
  box.append(toolbar,el('p',task.due+' 마감 · '+task.priority+' · '+task.estimate+'분'+(task.tag?' · #'+task.tag:''),'meta'),
    el('p',done?'완료 · '+timestamp(done.completed_at.replace(' ','T')+'Z'):'진행 중',done?'done':'meta'));
  box.append(button('+ 실행 기록',()=>open('runs','실행 기록 추가',{}, {task_id:task.id})));
  for (const run of runs) {
    const record=el('div',undefined,'record');
    record.id='run-'+run.id;
    record.append(el('p',timestamp(run.started)+' ~ '+timestamp(run.ended)+' · '+run.minutes+'분'),
      el('p',run.blocker?'막힘 · '+run.blocker:'막힘 없음','meta'),
      button('실행 수정',()=>open('runs','실행 기록 수정',{...run,started:kst(run.started),ended:kst(run.ended)})),
      remove('runs',run.id,'실행 기록'));
    box.append(record);
  }
  return box;
}
function jump(id) {
  filters={q:'',status:'',priority:'',tag:'',sort:'due'};
  render();
  const node=$(id);
  if (node) {
    node.classList.add('hit');
    node.tabIndex=-1;
    node.focus();
    node.scrollIntoView({block:'center'});
  }
}
function showReview(current,tasks,completed,runsByTask) {
  const review=data.reviews.find(row=>row.plan_id===current.id);
  const box=panel('See · 회고',button(review?'개선점 수정':'개선점 기록',()=>open('reviews','회고 개선점',review||{},{id:current.id})));
  const dates=el('div',undefined,'filters');
  for (const [key,label] of [['from','마감일 시작'],['to','마감일 끝']]) {
    const wrapper=el('label',label);
    const input=el('input');
    input.type='date'; input.value=period[key];
    input.onchange=()=>{period[key]=input.value; metric=null; render();};
    wrapper.append(input); dates.append(wrapper);
  }
  dates.append(button('전체 기간',()=>{period={from:'',to:''};metric=null;render();}));
  box.append(dates);
  if (period.from && period.to && period.from>period.to) box.append(el('p','마감일 끝은 시작일 이후여야 합니다.','error'));
  const scoped=tasks.filter(t=>(!period.from || t.due>=period.from)&&(!period.to || t.due<=period.to));
  const done=scoped.filter(t=>completed.has(t.id));
  const delayed=scoped.filter(t=>!completed.has(t.id)&&t.due<today());
  const blocked=scoped.filter(t=>runsByTask.get(t.id)?.some(r=>r.blocker));
  const taggedRuns=scoped.flatMap(t=>(runsByTask.get(t.id)||[]).map(r=>({...r,title:t.title})));
  const sum=(rows,key)=>rows.reduce((total,row)=>total+row[key],0);
  const estimate=sum(scoped,'estimate');
  const actual=sum(taggedRuns,'minutes');
  const options=[
    ['계획 수',scoped.length+'건',scoped],['완료 수',done.length+'건',done],['지연 수',delayed.length+'건',delayed],
    ['막힘 수',blocked.length+'건',blocked],['예상 시간',estimate+'분',scoped],['실제 시간',actual+'분',taggedRuns],
    ['차이',(actual-estimate)+'분',[...scoped,...taggedRuns]],
  ];
  const grid=el('div',undefined,'metrics');
  options.forEach(([label,value],index)=>{
    const control=button(label,()=>{
      metric=index; render();
      $('evidence').focus();
    });
    control.setAttribute('aria-pressed',String(index===metric));
    control.append(el('strong',value)); grid.append(control);
  });
  box.append(grid);
  if (metric!=null) {
    const [label,,records]=options[metric];
    const proof=el('section',undefined,'evidence'); proof.id='evidence'; proof.tabIndex=-1;
    proof.append(el('h3',label+'의 근거 기록'));
    if (!records.length) proof.append(el('p','해당 기간에 근거 기록이 없습니다.'));
    for (const record of records) {
      const isRun=Boolean(record.task_id);
      const id=(isRun?'run-':'task-')+record.id;
      const item=el('p');
      const link=el('a',record.title+' · '+(isRun?timestamp(record.started)+' · 실제 '+record.minutes+'분':record.due+' · 예상 '+record.estimate+'분'));
      link.href='#'+id; link.onclick=event=>{event.preventDefault();jump(id);};
      item.append(link); proof.append(item);
    }
    box.append(proof);
  }
  if (review) {
    box.append(el('h3','다음 계획에 반영할 개선점'),el('p',review.improvement),
      button('개선점을 반영한 새 계획',()=>open('plans','다음 계획',{criteria:review.improvement},{from_review:current.id})));
  }
  return box;
}
function render() {
  const list=$('plans'); list.replaceChildren(); list.className='plan-list';
  for (const row of data.plans.filter(p=>!p.deleted)) {
    list.append(button(row.title,()=>{selected=row.id;filters={q:'',status:'',priority:'',tag:'',sort:'due'};period={from:'',to:''};metric=null;render();},row.id===selected?'selected':'quiet'));
  }
  const view=$('workspace'); view.replaceChildren();
  const current=plan();
  if (!current) {
    view.append(panel('첫 계획을 등록하세요',button('계획 만들기',()=>open('plans','새 계획'))));
    return;
  }
  const tasks=data.tasks.filter(t=>t.plan_id===current.id && !t.deleted);
  const completed=new Map(data.completions.map(row=>[row.task_id,row]));
  const runsByTask=Map.groupBy(data.runs,row=>row.task_id);
  const planning=panel('Plan · '+current.title,button('계획 수정',()=>open('plans','계획 수정',current)),remove('plans',current.id,'계획'));
  planning.append(el('p',current.start_date+' ~ '+current.end_date+' · '+current.priority+' · 예상 '+current.estimate+'분','meta'),
    el('h3','성공 기준'),el('p',current.criteria));
  if (current.from_review) planning.append(el('p','이전 회고에서 이어진 계획 · '+(data.plans.find(p=>p.id===current.from_review)?.title||''),'meta'));
  const history=el('details'); history.append(el('summary','계획 수정 이력'));
  const revisions=data.plan_history.filter(row=>row.plan_id===current.id).sort((a,b)=>a.revision-b.revision);
  if (!revisions.length) history.append(el('p','수정 이력이 없습니다. 현재 내용이 최초 계획입니다.'));
  revisions.forEach((row,i)=>{
    const revision=el('div',undefined,'record');
    revision.append(el('h3',(i===0?'최초 계획':'이전 계획')+' · '+row.title),
      el('p',row.start_date+' ~ '+row.end_date+' · '+row.priority+' · '+row.estimate+'분'),
      el('p',row.criteria),el('small',timestamp(row.changed_at.replace(' ','T')+'Z')));
    history.append(revision);
  });
  planning.append(history);
  const doing=panel('Do · 할 일과 실행',button('+ 할 일',()=>open('tasks','할 일 추가',{}, {plan_id:current.id})));
  const filterBar=el('div',undefined,'filters');
  const search=el('input'); search.placeholder='이름 또는 태그 검색'; search.ariaLabel='할 일 검색'; search.value=filters.q;
  search.oninput=()=>{filters.q=search.value;showTasks();}; filterBar.append(search);
  const tags=[...new Set(tasks.map(t=>t.tag).filter(Boolean))].sort();
  for (const [key,label,options] of [
    ['status','상태',[['','전체 상태'],['open','진행 중'],['done','완료']]],
    ['priority','우선순위',[['','전체 우선순위'],...priorities]],
    ['tag','태그',[['','전체 태그'],...tags]],
    ['sort','정렬',[['due','마감일 빠른 순'],['priority','우선순위 높은 순'],['estimate','예상 시간 긴 순']]],
  ]) {
    if (!options.some(option=>(Array.isArray(option)?option[0]:option)===filters[key])) filters[key]=options[0][0];
    const input=select(options,filters[key]); input.ariaLabel=label;
    input.onchange=()=>{filters[key]=input.value;showTasks();}; filterBar.append(input);
  }
  const cards=el('div');
  function showTasks() {
    cards.replaceChildren();
    const q=filters.q.trim().toLowerCase();
    const results=tasks.filter(t=>(t.title+' '+t.tag).toLowerCase().includes(q) &&
      (!filters.priority||t.priority===filters.priority)&&(!filters.tag||t.tag===filters.tag)&&
      (!filters.status||completed.has(t.id)===(filters.status==='done')));
    const order={
      due:(a,b)=>a.due.localeCompare(b.due),
      priority:(a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority),
      estimate:(a,b)=>b.estimate-a.estimate,
    }[filters.sort];
    results.sort((a,b)=>order(a,b)||a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
    if (!results.length) cards.append(el('p',tasks.length?'검색 조건과 일치하는 할 일이 없습니다.':'아직 할 일이 없습니다.','meta'));
    for (const task of results) cards.append(taskCard(task,completed,(runsByTask.get(task.id)||[]).toSorted((a,b)=>a.started.localeCompare(b.started)||a.id.localeCompare(b.id))));
  }
  doing.append(filterBar,cards); showTasks();
  view.append(planning,doing,showReview(current,tasks,completed,runsByTask));
}
refresh().then(()=>status('')).catch(error=>status(error.message,true));
