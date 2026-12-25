import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost } from '../../test/support/host.mjs';
import { apply } from '../index.js';
import { scanApps, settingsFiles } from '../sources.js';
import { parseToml } from '../toml.js';

const root = () => mkdtempSync(join(tmpdir(), 'mcp-codex-'));

const CODEX = `
# Codex CLI settings, with values that are not server entries
model = "gpt-5"
sandbox_mode = "workspace-write"

[mcp_servers.docs]
command = "npx"
args = [
  "-y",
  "@upstash/context7-mcp",
]
env = { "CONTEXT7_API_KEY" = "s3cret", "LOG_LEVEL" = "info" }

[mcp_servers.remote]
url = "https://mcp.example.dev/mcp"
http_headers = { "X-Api-Key" = "k3y" }
bearer_token_env_var = "REMOTE_TOKEN"

[mcp_servers."my server"]
command = "uvx"
args = ["mcp-server-git", "--repository", '/tmp/repo']
cwd = "/tmp"

[mcp_servers."my server".env]
GIT_TOKEN = "g1t"

[mcp_servers.envheaders]
url = "https://h.example.dev/mcp"
env_http_headers = { "X-Org" = "MY_ORG" }
`;

test('Codex CLI is looked up in $CODEX_HOME, or ~/.codex', () => {
  const codex = (options) => settingsFiles(options).find((item) => item.app === 'Codex CLI').file;
  assert.equal(codex({ home: '/home/ana', platform: 'linux', env: {} }), '/home/ana/.codex/config.toml');
  assert.equal(codex({ home: '/home/ana', platform: 'linux', env: { CODEX_HOME: '/cfg/codex' } }), '/cfg/codex/config.toml');
});

test('Codex tables become local and remote entries without reading unrelated settings', async () => {
  const home = root();
  mkdirSync(join(home, '.codex'));
  writeFileSync(join(home, '.codex', 'config.toml'), CODEX);
  const entries = await scanApps({ home, platform: 'linux', env: {} });
  assert.deepEqual(entries.map((item) => item.app), ['Codex CLI']);
  const byName = Object.fromEntries(entries[0].entries.map((entry) => [entry.name, entry]));
  assert.deepEqual(byName.docs, {
    name: 'docs',
    command: 'npx',
    args: ['-y', '@upstash/context7-mcp'],
    env: { CONTEXT7_API_KEY: 's3cret', LOG_LEVEL: 'info' },
    cwd: '',
    plainInputs: [],
  });
  assert.deepEqual(byName.remote, {
    name: 'remote',
    url: 'https://mcp.example.dev/mcp',
    headers: { 'X-Api-Key': 'k3y', Authorization: 'Bearer ${REMOTE_TOKEN}' },
    plainInputs: [],
  });
  assert.deepEqual(byName['my server'], {
    name: 'my server',
    command: 'uvx',
    args: ['mcp-server-git', '--repository', '/tmp/repo'],
    env: { GIT_TOKEN: 'g1t' },
    cwd: '/tmp',
    plainInputs: [],
  });
  assert.deepEqual(byName.envheaders, {
    name: 'envheaders',
    url: 'https://h.example.dev/mcp',
    headers: { 'X-Org': '${MY_ORG}' },
    plainInputs: [],
  });
  assert.equal(byName.model, undefined);
});

test('a Codex file that does not parse is reported as unreadable, not as a crash', async () => {
  const home = root();
  mkdirSync(join(home, '.codex'));
  const file = join(home, '.codex', 'config.toml');
  writeFileSync(file, '[mcp_servers.bad]\ncommand = npx\n');
  assert.deepEqual(await scanApps({ home, platform: 'linux', env: {} }), [{ app: 'Codex CLI', file, unreadable: true }]);
});

test('scanning Codex through the route hides secret values until the review form', async () => {
  const home = root();
  mkdirSync(join(home, '.codex'));
  writeFileSync(join(home, '.codex', 'config.toml'), CODEX);
  const host = createHost();
  apply(host.ctx, {
    stateFile: join(root(), 'servers.json'),
    scan: { home, platform: 'linux', env: {} },
  });
  const { apps } = (await host.call('POST', '/api/mcp-connect/drafts', { action: 'scan' })).json();
  assert.deepEqual(apps.map((item) => item.app), ['Codex CLI']);
  assert.equal(apps[0].drafts.length, 4);
  assert.doesNotMatch(JSON.stringify(apps), /s3cret|k3y|g1t/);
  const docs = apps[0].drafts.find((draft) => draft.name === 'docs');
  assert.equal(docs.target, 'CONTEXT7_API_KEY=•••• LOG_LEVEL=info npx -y @upstash/context7-mcp');
  assert.ok(docs.fields.some((field) => field.key === 'CONTEXT7_API_KEY' && field.secret && field.hasValue));
});

test('TOML strings, escapes, arrays, inline tables, and nested names are read safely', () => {
  const parsed = parseToml([
    'title = "a\\tb\\u00e9\\""',
    "literal = 'C:\\temp'",
    'multiline = """',
    'line one \\',
    '   line two"""',
    "quoted = '''two '' quotes inside'''",
    'numbers = [1_000, -2.5e3, 42]',
    'flags = { on = true, off = false }',
    'date = 2026-12-24',
    '[outer.inner]',
    '"dotted.key" = "ok"',
  ].join('\n'));
  assert.equal(parsed.title, 'a\tbé"');
  assert.equal(parsed.literal, 'C:\\temp');
  assert.equal(parsed.multiline, 'line one line two');
  assert.equal(parsed.quoted, "two '' quotes inside");
  assert.deepEqual([...parsed.numbers], [1000, -2500, 42]);
  assert.deepEqual({ ...parsed.flags }, { on: true, off: false });
  assert.equal(parsed.date, '2026-12-24');
  assert.equal(parsed.outer.inner['dotted.key'], 'ok');
});

test('TOML refuses malformed input and keeps __proto__ as an ordinary key', () => {
  for (const text of [
    'a = npx',
    'a = "open',
    'a = [1 2]',
    'a = { x = 1, }',
    'a = 1\na = 2',
    '[[mcp_servers]]\ncommand = "x"',
  ]) assert.throws(() => parseToml(text), /Invalid TOML/);
  const parsed = parseToml('[mcp_servers."__proto__"]\ncommand = "x"\n');
  assert.equal(Object.getPrototypeOf(parsed), null);
  assert.equal(Object.getPrototypeOf(parsed.mcp_servers), null);
  assert.equal(Object.hasOwn(parsed.mcp_servers, '__proto__'), true);
  assert.equal(parsed.mcp_servers['__proto__'].command, 'x');
  assert.equal({}.command, undefined);
});
