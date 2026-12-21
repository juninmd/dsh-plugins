/**
 * Micro-benchmarks for the plugins' Host-side hot paths. No dependencies.
 *
 *   node bench/run.mjs            # all suites
 *   node bench/run.mjs grok a2ui  # suites whose name contains a filter
 *   node bench/run.mjs --json     # machine-readable output
 *
 * Each case warms up, then runs timed batches until ~MIN_MS has elapsed and
 * reports the median time per operation across batches.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { createStore } from '../grok-mode/store.js';
import { createCrewOps, STARTER_AGENTS } from '../grok-mode/crew.js';
import { STATE_PATH, apply as applyGrok, memoryContextText } from '../grok-mode/index.js';
import { createContext, makeReq, makeRes } from '../grok-mode/test/helpers.mjs';
import { createA2UIStore, setPointer } from '../a2ui-renderer/protocol.js';
import { parseRpcBody } from '../mcp-client/protocol.js';

const MIN_MS = Number(process.env.BENCH_MIN_MS ?? 400);
const BATCHES = 7;

async function measure(fn) {
  for (let i = 0; i < 3; i += 1) await fn();
  let per = 1;
  for (;;) {
    const start = performance.now();
    for (let i = 0; i < per; i += 1) await fn();
    const elapsed = performance.now() - start;
    if (elapsed >= MIN_MS / BATCHES || per >= 1 << 20) break;
    per *= 2;
  }
  const samples = [];
  for (let b = 0; b < BATCHES; b += 1) {
    const start = performance.now();
    for (let i = 0; i < per; i += 1) await fn();
    samples.push((performance.now() - start) / per);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

/* ---------- fixtures ---------- */

const WORDS = 'cat dog coffee typescript nestjs python deploy kubernetes review morning gym brazil portuguese music guitar travel lisbon budget savings deadline meeting'.split(' ');
function sentence(i, n = 14) {
  const out = [];
  for (let k = 0; k < n; k += 1) out.push(WORDS[(i * 7 + k * 3) % WORDS.length]);
  return `Memória ${i}: ${out.join(' ')} número ${i}`;
}

async function grokStore(dir, { memories = 200, agents = 24 } = {}) {
  let tick = Date.UTC(2026, 0, 1);
  const store = createStore({ file: join(dir, `state-${memories}-${agents}.json`), now: () => new Date(tick += 1000) });
  for (let i = 0; i < memories; i += 1) await store.remember(sentence(i), [WORDS[i % WORDS.length], 'tag']);
  const ops = createCrewOps();
  await store.mutateCrew((crew) => {
    for (let i = 0; i < agents; i += 1) {
      const base = STARTER_AGENTS[i % STARTER_AGENTS.length];
      const agent = ops.create(crew, { ...base, name: `${base.name} ${i}`, persona: base.persona.repeat(4) });
      for (let r = 0; r < 6; r += 1) ops.addRoutine(crew, agent.id, { title: `Routine ${r}`, time: '08:00', prompt: sentence(r, 40) });
      crew.bindings[`session-${i}`] = agent.id;
    }
  });
  return store;
}

function a2uiComponents(n) {
  const list = [];
  for (let i = 0; i < n; i += 1) list.push({ id: `c${i}`, component: 'Text', text: { literalString: `Item ${i}` } });
  return list;
}

function bigModel(n) {
  const rows = [];
  for (let i = 0; i < n; i += 1) rows.push({ id: i, title: `Row ${i}`, done: i % 2 === 0, tags: ['a', 'b'] });
  return { rows, form: { name: '', email: '' } };
}

function sseBody(events) {
  const lines = [];
  for (let i = 0; i < events; i += 1) lines.push(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progress: i } })}\n`);
  lines.push(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 42, result: { content: [{ type: 'text', text: 'x'.repeat(2000) }] } })}\n`);
  return lines.join('\n');
}

/* ---------- suites ---------- */

async function suites(dir) {
  const store = await grokStore(dir);
  const ops = createCrewOps();
  const grokEnv = createContext();
  applyGrok(grokEnv.ctx, { stateFile: store.file });
  const stateRoute = grokEnv.routes.get(STATE_PATH).handler;
  const probe = makeRes();
  await stateRoute(makeReq('GET'), probe);
  const pollHeaders = probe.headers.etag ? { 'if-none-match': probe.headers.etag } : {};
  const a2ui = createA2UIStore();
  a2ui.applyMessage({ createSurface: { surfaceId: 'big', dataModel: bigModel(2000) } });
  const comps500 = a2uiComponents(500);
  const model = bigModel(2000);
  const sse = sseBody(200);
  let n = 0;

  return [
    ['grok: memory search, 200 memories, 3-word query', () => store.search('coffee lisbon deadl', 10)],
    ['grok: memory search, 200 memories, empty query', () => store.search('', 10)],
    ['grok: memories context text, 200 memories', () => memoryContextText(store.memories)],
    ['grok: snapshot (structuredClone state)', () => store.snapshot()],
    ['grok: commit lastMessage (24 agents, 200 memories)', () => store.mutateCrew((crew) => { ops.setLastMessage(crew, crew.agents[n++ % 24].id, 'Olá! Aqui está o resumo.'); })],
    ['grok: agentForSession lookup', () => ops.agentForSession(store.crew, `session-${n++ % 24}`)],
    ['grok: dueRoutines scan (144 routines)', () => ops.dueRoutines(store.crew, new Date(2026, 0, 5, 8, 0))],
    ['a2ui: updateComponents, 500 components', () => {
      a2ui.applyMessage({ createSurface: { surfaceId: 's1' } });
      a2ui.applyMessage({ updateComponents: { surfaceId: 's1', components: comps500 } });
    }],
    ['a2ui: updateDataModel one field, 2000-row model', () => setPointer(model, '/form/name', `n${n++}`)],
    ['a2ui: applyMessage updateDataModel, 2000-row model', () => a2ui.applyMessage({ updateDataModel: { surfaceId: 'big', path: '/form/name', value: `n${n++}` } })],
    ['grok: GET /state, first load (full body)', () => stateRoute(makeReq('GET'), makeRes())],
    ['grok: GET /state, 8 s poll with no change', async () => {
      const res = makeRes();
      await stateRoute(makeReq('GET', undefined, pollHeaders), res);
      return res.body.length;
    }],
    ['mcp: parseRpcBody SSE, 200 progress events', () => parseRpcBody(sse, 'text/event-stream', 42)],
  ];
}

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const filters = args.filter((a) => !a.startsWith('--'));
const dir = mkdtempSync(join(tmpdir(), 'dsh-bench-'));
try {
  const results = [];
  for (const [name, fn] of await suites(dir)) {
    if (filters.length > 0 && !filters.some((f) => name.includes(f))) continue;
    const ms = await measure(fn);
    results.push({ name, usPerOp: Math.round(ms * 1000 * 100) / 100 });
    if (!asJson) console.log(`${name.padEnd(56)} ${(ms * 1000).toFixed(2).padStart(10)} µs/op`);
  }
  if (asJson) console.log(JSON.stringify({ node: process.version, results }, null, 2));
} finally {
  if (!process.env.BENCH_KEEP) rmSync(dir, { recursive: true, force: true }); else console.log(dir);
}
