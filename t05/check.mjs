import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import worker from '../dist/server/index.js';

const origin = 'https://example.test';
const productionFetch = globalThis.fetch;
const html = await readFile(new URL('../worker/index.html', import.meta.url), 'utf8');
const app = await (await worker.fetch(new Request(origin + '/app.js'), {})).text();

class Element {
  dataset = {};
  listeners = {};
  children = [];
  value = '';
  set textContent(value) { this.replaceChildren(String(value)); }
  get textContent() {
    return this.children.length ? this.children.map(item => item instanceof Element ? item.textContent : String(item)).join('') : this.value;
  }
  replaceChildren(...items) { this.value = ''; this.children = items; }
  append(item) { this.children.push(item); }
  insertRow() { const row = new Element(); this.append(row); return row; }
  insertCell() { return this.insertRow(); }
  addEventListener(event, listener) { this.listeners[event] = listener; }
}

const first = '2026-12-10T14:59:00Z';
const midnight = '2026-12-10T15:00:00Z';
const next = '2026-12-10T15:01:00Z';
const same = '2026-12-10T14:59:30Z';

async function run(steps, expected) {
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"[^>]*>([^<]*)/g)].map(([, id, value]) => {
    const node = new Element();
    node.value = value;
    return [id, node];
  }));
  let stored;
  let clock = first;
  let supplied;
  const env = {BUCKET: {
    get: async () => stored && ({json: async () => JSON.parse(stored), etag: 'test'}),
    put: async (_, value) => { stored = value; return true; }
  }};
  const RealDate = Date;
  class Clock extends RealDate {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return RealDate.parse(clock); }
  }
  const originalTimeout = AbortSignal.timeout;
  globalThis.Date = Clock;
  AbortSignal.timeout = () => ({aborted: supplied === 'timeout'});
  globalThis.fetch = async () => {
    if (supplied === 'timeout' || supplied === 'offline') throw Error(supplied);
    if (typeof supplied === 'string' && /^\d+$/.test(supplied)) return new Response(null, {status: Number(supplied)});
    return Response.json({properties: {
      meta: {units: {air_temperature: 'celsius'}},
      timeseries: [{time: clock, data: {instant: {details: supplied === 'schema' ? {} : {air_temperature: supplied}}}}]
    }});
  };
  try {
    let pending;
    runInNewContext(app, {
      document: {getElementById: id => nodes[id], createElement: () => new Element()},
      Node: Element, Date: Clock,
      fetch: (path, options) => {
        pending = worker.fetch(new Request(origin + path, options), env);
        return pending;
      }
    });
    await pending;
    for (const [time, response] of steps) {
      clock = time;
      supplied = response;
      await nodes.refresh.listeners.click();
    }
    const [value, failed, dates, observed] = expected;
    if (value !== null) assert.equal(nodes.value.textContent.replace(/\s+/g, ''), value);
    if (failed !== null) {
      const status = nodes.status.textContent + ' ' + nodes.message.textContent;
      assert.equal(status.includes('갱신 실패'), failed, status);
      if (!failed) assert.equal(nodes.status.dataset.state, 'fresh');
    }
    if (dates) assert.deepEqual(nodes.daily.children.map(row => row.children[0].textContent), dates);
    if (observed) assert.equal(nodes.observed.textContent, observed);
  } finally {
    globalThis.fetch = productionFetch;
    globalThis.Date = RealDate;
    AbortSignal.timeout = originalTimeout;
  }
}

const day1 = '2026-12-10';
const day2 = '2026-12-11';
const checks = [
  [[[first, 15]], ['15°C', false]],
  [[[first, 'timeout']], ['—', true, []]],
  ...['timeout', 'offline', '401', '429', 'schema'].map(response =>
    [[[first, 15], [same, response]], ['15°C', true, null, day1 + ' 23:59:00']]),
  [[[first, 15], [midnight, 'timeout']], [null, null, [day1]]],
  [[[first, 15], [same, 'timeout'], [same, 16]], ['16°C', false, [day1]]],
  [[[first, 15], [midnight, 'timeout'], [next, 16]], ['16°C', false, [day1, day2]]]
];

let pass = 0;
for (const [index, [steps, expected]] of checks.entries()) {
  const id = 'T05-' + String(index + 1).padStart(2, '0');
  try {
    await run(steps, expected);
    pass++;
    console.log(id + ' PASS');
  } catch (error) {
    console.log(id + ' FAIL ' + error.message);
  }
}
console.log(pass + '/10 PASS');
process.exitCode = pass === checks.length ? 0 : 1;
