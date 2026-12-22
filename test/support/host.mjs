/** Fake harness Host shared by every plugin's tests and by `bench/run.mjs`. */

/** Context with in-memory services. `sessions` mounts a session controller; `rejection` emulates harnesses before 0.2.2. */
export function createHost({ sessions, rejection } = {}) {
  const env = {
    records: new Map(), routes: new Map(), tools: new Map(), sections: new Map(),
    contexts: new Map(), commands: new Map(), listeners: new Map(), warnings: [],
  };
  const registry = (map, key = 'name') => (entry) => {
    map.set(entry[key], entry);
    return () => map.delete(entry[key]);
  };
  const commands = { register: registry(env.commands) };
  env.ctx = {
    connection: rejection ? { requestRejection: rejection } : {},
    credentials: {
      async listRecords() { return [...env.records].map(([key, record]) => ({ key, kind: record.kind })); },
      async readRecord(key) { return env.records.get(key); },
      async modifyRecord(key, mutate) {
        const next = await mutate(env.records.get(key));
        if (next !== undefined) env.records.set(key, next);
        return env.records.get(key);
      },
      async deleteRecord(key) { env.records.delete(key); },
    },
    logger: { warn: (...args) => env.warnings.push(args) },
    webServer: { register: registry(env.routes, 'path') },
    tools: { register: registry(env.tools) },
    systemPrompt: { section: registry(env.sections), context: registry(env.contexts) },
    effect(callback) { callback(); },
    on(name, listener) {
      env.listeners.set(name, listener);
      return () => env.listeners.delete(name);
    },
    plugin(definition) {
      const services = { commands, sessionController: sessions };
      const sub = { effect(callback) { callback(); } };
      for (const service of definition.inject ?? []) {
        if (service === 'sessionController' && !sessions) return;
        sub[service] = services[service];
      }
      definition.apply(sub);
    },
  };
  /** Send one request through a registered route; `body` is sent as JSON unless it is a string. */
  env.call = async (method, url, body, headers = {}) => {
    const res = makeRes();
    await env.routes.get(url.split('?')[0]).handler(makeReq(method, body, headers, url), res);
    return res;
  };
  return env;
}

export function makeReq(method, body, headers = {}, url = '/') {
  const req = { method, url, headers: { 'content-type': 'application/json', ...headers } };
  req[Symbol.asyncIterator] = async function* () {
    if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  };
  return req;
}

export function makeRes() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    end(body) { this.body = body === undefined ? '' : String(body); },
    json() { return JSON.parse(this.body); },
  };
}
