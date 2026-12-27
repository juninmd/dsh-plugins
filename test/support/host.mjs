/** Fake harness Host shared by every plugin's tests and by `bench/run.mjs`. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** Context with in-memory services. `sessions` mounts a session controller, `workspaces` a list of `{ id, title, sessionIds }`, `llm` a model catalog; `rejection` emulates harnesses before 0.2.2. */
export function createHost({ sessions, workspaces, llm, rejection } = {}) {
  const env = {
    records: new Map(), routes: new Map(), tools: new Map(), sections: new Map(),
    contexts: new Map(), commands: new Map(), listeners: new Map(), warnings: [],
    refs: new Map(), mcpServers: new Map(), skillProviders: [], skillChanges: 0, agents: new Map(),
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
    llm,
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-v4-pro' }) },
    skills: {
      registerProvider(create) { env.skillProviders.push(create({ invalidate() { env.skillChanges += 1; } })); },
    },
    agents: { get: (id) => env.agents.get(id) },
    get: () => undefined,
    subprocess,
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
      const services = { commands, sessionController: sessions, workspaceRegistry: workspaces && { list: () => workspaces }, llm };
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

/** The harness's process service over real processes, without its sandbox and output files. */
const subprocess = {
  async resolveExecutable(command) {
    const found = process.env.PATH.split(delimiter).map((folder) => join(folder, command)).find((path) => existsSync(path));
    if (!found) throw new Error(`Executable not found: ${command}`);
    return found;
  },
  spawn({ argv, cwd, stdio, signal, env }) {
    // Like the harness, only what the caller names itself may look like a credential.
    const inherited = Object.entries(process.env).filter(([key]) => !/KEY|TOKEN|SECRET|PASSWORD/i.test(key));
    const child = spawn(argv[0], argv.slice(1), { cwd, signal, env: { ...Object.fromEntries(inherited), ...env } });
    const collect = (stream, { maxBytes }) => {
      let text = '';
      stream.setEncoding('utf8').on('data', (chunk) => { text += chunk; });
      return { readFrom: () => ({ text: text.slice(0, maxBytes), lossy: text.length > maxBytes }) };
    };
    const collected = { stdout: collect(child.stdout, stdio.stdout), stderr: collect(child.stderr, stdio.stderr) };
    child.stdin.on('error', () => {}); // a hook may exit without reading its input
    child.stdin.end(stdio.stdin?.data);
    const done = new Promise((resolve, reject) => {
      child.on('error', (error) => { if (error.name !== 'AbortError') reject(error); });
      child.on('close', (exitCode, killedBy) => resolve({ exitCode, signal: killedBy }));
    });
    return { done, collected };
  },
};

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
      // Without a stored grant, the harness replaces the server in the background and then waits for the user.
      if (entry.oauth) setTimeout(() => { server.status = { state: 'waiting-authorization' }; }, 5);
      servers.set(name, server);
      return () => { if (servers.get(name) === server) servers.delete(name); };
    },
    list: () => [...servers].map(([name, { status, authorization }]) => ({ name, configured: true, status, authorization })),
    async restart(name) { known(name).restarts += 1; },
    async startAuthorization(name) {
      if (known(name).status.state === 'connecting') throw new Error(`mcp-manager: unknown server "${name}"`);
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
