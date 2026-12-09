const source = 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.5665&lon=126.978';
const timezone = 'Asia/Seoul';
const key = 'seoul-temperature-v1.json';

const json = (value, status = 200) => Response.json(value, {
  status, headers: { 'cache-control': 'no-store' }
});

async function read(bucket) {
  const object = await bucket.get(key);
  return { object, rows: object ? await object.json() : [] };
}

async function commit(bucket, row) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const {object, rows} = await read(bucket);
    const existing = rows.find(item => item.record_date === row.record_date);
    if (existing && existing.fetched_at >= row.fetched_at) return rows;
    const next = [...rows.filter(item => item.record_date !== row.record_date), row]
      .sort((a, b) => a.record_date.localeCompare(b.record_date));
    const onlyIf = object ? {etagMatches: object.etag} : {etagDoesNotMatch: '*'};
    if (await bucket.put(key, JSON.stringify(next), {onlyIf})) return next;
  }
  throw new Error('storage_busy');
}

async function fetchReading() {
  const signal = AbortSignal.timeout(8000);
  let response;
  try {
    response = await fetch(source, {signal, headers: {
      'user-agent': 'SeoulTemperatureT04/1.0 (https://seoul-temperature-t04.afloatperiwinkle3.chatgpt.site)'
    }});
  } catch {
    throw new Error(signal.aborted ? 'timeout' : 'offline');
  }
  if ([401, 403].includes(response.status)) throw new Error('auth');
  if (response.status === 429) throw new Error('rate_limit');
  if (!response.ok) throw new Error('upstream');
  let raw;
  try {
    raw = await response.json();
  } catch {
    throw new Error(signal.aborted ? 'timeout' : 'schema_error');
  }
  const fetchedAt = new Date().toISOString();
  const point = raw?.properties?.timeseries?.[0];
  const meta = raw?.properties?.meta;
  const value = point?.data?.instant?.details?.air_temperature;
  const time = Date.parse(point?.time);
  if (!Number.isFinite(value) || !Number.isFinite(time) || meta?.units?.air_temperature !== 'celsius') {
    throw new Error('schema_error');
  }
  return {
    signal_id: 'seoul-temperature', normalized_value: value, unit: '°C',
    source_name: 'MET Norway', source_url: source,
    source_observed_at: new Date(time).toISOString(),
    fetched_at: fetchedAt, record_timezone: timezone,
    record_date: new Intl.DateTimeFormat('sv-SE', {timeZone: timezone}).format(new Date(fetchedAt)),
    raw: {properties: {meta, timeseries: [point]}}
  };
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/' && request.method === 'GET') {
      return new Response(page, {headers: {'content-type': 'text/html; charset=utf-8'}});
    }
    if (path === '/app.js' && request.method === 'GET') {
      return new Response(client, {headers: {'content-type': 'text/javascript; charset=utf-8'}});
    }
    if (path === '/api/readings' && ['GET', 'POST'].includes(request.method)) {
      try {
        let {rows} = await read(env.BUCKET);
        if (request.method === 'GET') return json({rows});
        let row;
        try {
          row = await fetchReading();
        } catch (error) {
          return json({rows, freshness: rows.length ? 'stale' : 'unavailable', error_code: error.message});
        }
        rows = await commit(env.BUCKET, row);
        return json({rows, freshness: 'fresh', error_code: 'none'});
      } catch {
        return json({error_code: 'storage'}, 503);
      }
    }
    if (path.startsWith('/source/') && request.method === 'GET') {
      const sha = path.split('/')[2];
      if (sha === sourceCommit) {
        return new Response(Uint8Array.from(atob(sourceArchive), c => c.charCodeAt(0)), {
          headers: {'content-type': 'application/gzip', 'content-disposition': 'attachment; filename="seoul-temperature-' + sha + '.tar.gz"'}
        });
      }
    }
    return new Response('Not found', {status: 404});
  }
};
