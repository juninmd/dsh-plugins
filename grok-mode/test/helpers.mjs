import { STATE_PATH } from '../index.js';

export function createContext({ sessions } = {}) {
  const listeners = new Map();
  const routes = new Map();
  const tools = new Map();
  const sections = new Map();
  const contexts = new Map();
  const commands = new Map();
  const ctx = {
    connection: { requestRejection: ({ headers }) => (headers.authorization === 'bad' ? 401 : undefined) },
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    systemPrompt: {
      section(def) { sections.set(def.name, def); return () => sections.delete(def.name); },
      context(def) { contexts.set(def.name, def); return () => contexts.delete(def.name); },
    },
    effect(cb) { cb(); },
    on(name, listener) { listeners.set(name, listener); return () => listeners.delete(name); },
    plugin(def) {
      const sub = { effect(cb) { cb(); } };
      for (const service of def.inject ?? []) {
        if (service === 'commands') sub.commands = { register(cmd) { commands.set(cmd.name, cmd); return () => commands.delete(cmd.name); } };
        else if (service === 'sessionController') { if (!sessions) return; sub.sessionController = sessions; }
      }
      def.apply(sub);
    },
  };
  return { ctx, routes, tools, sections, contexts, commands, listeners };
}

export function makeReq(method, body, headers = {}) {
  const req = { method, url: STATE_PATH, headers: { 'content-type': 'application/json', ...headers } };
  req[Symbol.asyncIterator] = async function* () {
    if (body !== undefined) yield Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  };
  return req;
}

export function makeRes() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b === undefined ? '' : String(b); },
    json() { return JSON.parse(this.body); },
  };
}

