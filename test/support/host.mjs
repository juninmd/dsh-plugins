/** Fake harness Host shared by every plugin's tests and by `bench/run.mjs`. */

/** Context with in-memory services. `sessions` mounts a session controller; `rejection` emulates harnesses before 0.2.2. */
export function createHost({ sessions, rejection } = {}) {
  const env = {
    records: new Map(), routes: new Map(), tools: new Map(), sections: new Map(),
    contexts: new Map(), commands: new Map(), listeners: new Map(), warnings: [],
    refs: new Map(), mcpServers: new Map(),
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
      async set(ref, value) { env.refs.set(ref, value); },
      async unset(ref) { env.refs.delete(ref); },
    },
    mcpManager: createMcpManager(env.mcpServers),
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

/** The harness's MCP manager without connections: tests set each `server.status` themselves. */
function createMcpManager(servers) {
  const known = (name) => {
    if (!servers.has(name)) throw new Error(`mcp-manager: unknown server "${name}"`);
    return servers.get(name);
  };
  return {
    register(name, entry) {
      if (servers.has(name)) throw new Error(`mcp-manager: server "${name}" is already configured or registered`);
      const server = { entry, status: { state: 'connecting', attempt: 0 }, restarts: 0 };
      servers.set(name, server);
      return () => { if (servers.get(name) === server) servers.delete(name); };
    },
    list: () => [...servers].map(([name, { status, authorization }]) => ({ name, configured: true, status, authorization })),
    async restart(name) { known(name).restarts += 1; },
    async startAuthorization(name) {
      known(name).authorization = { id: '1', phase: 'waiting-browser', authorizationUrl: 'https://login.example/authorize' };
    },
    async signOut(name) { known(name).signedOut = true; },
  };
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
