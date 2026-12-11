const $ = id => document.getElementById(id);
const errors = {
  timeout: ['응답 지연', '잠시 기다린 뒤 다시 조회하세요.'],
  auth: ['외부 데이터 소스 접근 거부', '원천 API의 공개 접근 정책을 확인하세요.'],
  rate_limit: ['호출 제한', '호출 제한이 풀린 뒤 다시 조회하세요.'],
  offline: ['연결 불가', '네트워크 연결을 확인한 뒤 다시 조회하세요.'],
  schema_error: ['응답 형식 변경', 'API 문서에서 필드와 단위를 확인하세요.'],
  upstream: ['원천 서버 오류', '원천 서비스가 복구된 뒤 다시 조회하세요.'],
  storage: ['기록 저장소 오류', '잠시 뒤 조회를 다시 시도하세요.'],
  previous_day: ['이전 날짜 기록', '오늘의 실제 데이터를 조회하세요.']
};
const dateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium'
});
const day = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'});
function appendRow(id, cells) {
  const row = $(id).insertRow();
  for (const content of cells) {
    const cell = row.insertCell();
    if (content instanceof Node) cell.append(content);
    else cell.textContent = content;
  }
}
function link(url) {
  const a = document.createElement('a');
  a.href = url;
  a.textContent = 'MET Norway';
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}
function badge(id, state, label) {
  $(id).dataset.state = state;
  $(id).textContent = label;
}
let readings = [];
function renderLive(rows, state, code) {
  readings = rows;
  const latest = rows.at(-1);
  const previous = rows.at(-2);
  $('count').textContent = '· ' + rows.length + '건';
  $('daily').replaceChildren();
  for (const row of rows) {
    appendRow('daily', [row.record_date, row.normalized_value + ' ' + row.unit,
      dateTime.format(new Date(row.source_observed_at)), dateTime.format(new Date(row.fetched_at)), link(row.source_url)]);
  }
  if (latest) {
    const unit = document.createElement('small');
    unit.textContent = ' ' + latest.unit;
    $('value').replaceChildren(String(latest.normalized_value), unit);
    $('observed').textContent = dateTime.format(new Date(latest.source_observed_at));
    $('fetched').textContent = dateTime.format(new Date(latest.fetched_at));
    $('raw').textContent = JSON.stringify({
      original_response_excerpt: latest.raw,
      daily_storage: Object.fromEntries(Object.entries(latest).filter(([field]) => field !== 'raw')),
      displayed_value: latest.normalized_value + ' ' + latest.unit
    }, null, 2);
  }
  if (previous) {
    const delta = Number((latest.normalized_value - previous.normalized_value).toFixed(8));
    const adjacent = day.format(new Date(Date.parse(latest.record_date + 'T00:00:00+09:00') - 86400000)) === previous.record_date;
    $('delta').textContent = (adjacent ? '전일 대비 ' : '직전 기록 대비 ') + (delta > 0 ? '+' : '') + delta + ' ' + latest.unit
      + ' (' + latest.normalized_value + ' − (' + previous.normalized_value + '))';
  } else {
    $('delta').textContent = rows.length ? '변화값은 다른 KST 날짜에 한 번 더 조회하면 표시됩니다.' : '아직 정상 조회 기록이 없습니다.';
  }
  const labels = {fresh:'정상', stale:'오래된 값', unavailable:'조회 실패', idle:'조회 대기'};
  badge('status', state, labels[state] + (state === 'idle' ? '' : ' · ' + state));
  const detail = errors[code]?.join(' · ') ?? '';
  const refreshFailed = (state === 'stale' || state === 'unavailable') && detail && code !== 'previous_day';
  $('message').textContent = refreshFailed ? '갱신 실패 · ' + detail : detail;
}

async function loadLive(method) {
  const button = $('refresh');
  button.disabled = true;
  if (method === 'POST') button.textContent = '조회 중…';
  let code;
  try {
    const response = await fetch('/api/readings', {method, cache: 'no-store'});
    const data = await response.json();
    if (!response.ok) {
      code = 'storage';
    } else {
      const latest = data.rows.at(-1);
      const previousDay = latest && latest.record_date !== day.format(new Date());
      const state = data.freshness ?? (previousDay ? 'stale' : latest ? 'fresh' : 'idle');
      code = data.error_code ?? (previousDay ? 'previous_day' : 'none');
      renderLive(data.rows, state, code);
    }
  } catch {
    code = 'offline';
  } finally {
    if (['storage', 'offline'].includes(code)) renderLive(readings, readings.length ? 'stale' : 'unavailable', code);
    button.textContent = errors[code] && code !== 'previous_day' ? '실제 데이터 다시 시도' : '실제 데이터 조회';
    button.disabled = false;
  }
}
$('upstream').href = source;
if (sourceCommit) $('sourceArchive').href = '/source/' + sourceCommit + '/seoul-temperature.tar.gz';
else $('sourceArchive').hidden = true;
$('refresh').addEventListener('click', () => loadLive('POST'));
loadLive('GET');

const adapter = (() => {
  const module = {exports:{}};
  REFERENCE_ADAPTER
  return module.exports;
})();
let lab = adapter.resetEvaluationState();
function reset() {
  lab = adapter.resetEvaluationState();
  $('runs').replaceChildren();
  badge('labStatus', '', '재생 대기');
  $('labMessage').textContent = '';
  $('labResult').textContent = '';
  $('recover').hidden = true;
}
function play(name) {
  lab = adapter.runFixture(lab, fixtures[name]);
  const {freshness, error_code: code} = lab.status;
  const row = lab.daily_readings.at(-1);
  const state = freshness + ' / ' + code;
  const reading = row ? row.normalized_value + ' ' + row.unit : '—';
  appendRow('runs', [lab.last_run.fixture_id, state, reading, lab.daily_readings.length, row?.record_id ?? '—']);
  badge('labStatus', freshness, (freshness === 'stale' ? '오래된 값 · ' : '') + state);
  $('labMessage').textContent = errors[code]?.join(' · ') ?? '';
  if (lab.last_run.retry_after_seconds) $('labMessage').textContent += ' 대기 시간 ' + lab.last_run.retry_after_seconds + '초';
  $('labResult').textContent = '마지막 정상값 ' + reading + ' · 일별 행 ' + lab.daily_readings.length + '건'
    + (lab.last_delta === null ? '' : ' · 변화 ' + lab.last_comparison.direction + ' ' + lab.last_delta + ' ' + row.unit);
  $('recover').hidden = freshness !== 'stale';
}
const scenarios = {
  'timeout':'응답 지연', 'auth-401':'401 접근 거부', 'rate-429':'429 호출 제한',
  'offline':'오프라인', 'schema-break':'형식 변경', 'normal-d2':'일별 저장 검증'
};
for (const [name, label] of Object.entries(scenarios)) {
  const button = document.createElement('button');
  button.textContent = label;
  button.addEventListener('click', () => {
    reset();
    play('normal-d1-a');
    play('normal-d1-b');
    if (name === 'normal-d2') play('normal-d1-b');
    play(name);
  });
  $('scenarios').append(button);
}
$('reset').addEventListener('click', reset);
$('recover').addEventListener('click', () => play('recover-d2'));
$('assets').textContent = assetReport;
