import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPullRequest, logExcerpt } from '../detail.js';

const github = { id: 'gh', provider: 'github', baseUrl: 'https://ghe.example.com', label: 'GHE', token: 'gh-secret' };
const gitlab = { id: 'gl', provider: 'gitlab', baseUrl: 'https://git.example.com/gitlab', label: 'GL', token: 'gl-secret' };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

/** `routes`: [part of the address, answer]; keeps every call. */
function server(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const found = routes.find(([part]) => url.includes(part));
    if (!found) return json({ message: 'Not Found' }, 404);
    return found[1](url, init);
  };
  return { calls, fetchImpl };
}

const pull = (fields = {}) => ({
  title: 'Add it', body: 'Why', url: 'https://ghe.example.com/a/b/pull/7', state: 'OPEN', isDraft: false, baseRefName: 'main', headRefName: 'topic',
  changedFiles: 1, mergeStateStatus: 'UNSTABLE', reviewDecision: 'CHANGES_REQUESTED', author: { login: 'ana' },
  comments: { nodes: [] }, reviews: { nodes: [] }, reviewThreads: { nodes: [] }, commits: { nodes: [] }, ...fields,
});
const detail = (fields) => ['/graphql', () => json({ data: { repository: { pullRequest: pull(fields) } } })];
const files = (list) => ['/files?', () => json(list)];
const file = (filename, patch = '@@ -1 +1 @@\n-a\n+b') => ({ filename, status: 'modified', additions: 1, deletions: 1, patch });
const checks = (nodes) => ({ nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes } } } }] });
const job = (id) => ({ __typename: 'CheckRun', databaseId: id, name: `job ${id}`, conclusion: 'FAILURE', detailsUrl: null, title: null, summary: null, checkSuite: { app: { slug: 'github-actions' } } });

test('GitHub: the storage server of a job log never gets the token', async () => {
  const { calls, fetchImpl } = server([
    detail({ commits: checks([job(11), { ...job(12), conclusion: 'SUCCESS' }, { __typename: 'StatusContext', context: 'sonar', state: 'ERROR', targetUrl: 'https://sonar', description: 'Gate failed' }]) }),
    files([file('src/a.js')]),
    ['/actions/jobs/11/logs', () => new Response(null, { status: 302, headers: { location: 'https://storage.example.net/log?sig=1' } })],
    ['storage.example.net', () => new Response('2026-12-27T10:00:00.0000000Z expected 1, got 2\n2026-12-27T10:00:00.1Z ##[error]Process completed with exit code 1.\n2026-12-27T10:00:01Z Post job cleanup.')],
  ]);
  const result = await fetchPullRequest(github, 'a/b', 7, { fetchImpl });
  assert.deepEqual(result.checks, {
    state: 'failing',
    failing: [
      { name: 'job 11', url: null, summary: '', log: 'expected 1, got 2\n##[error]Process completed with exit code 1.' },
      { name: 'sonar', url: 'https://sonar', summary: 'Gate failed' },
    ],
  });
  const storage = calls.find(({ url }) => url.includes('storage.example.net'));
  assert.equal(JSON.stringify(storage.init.headers ?? {}).includes('gh-secret'), false);
  assert.equal(JSON.stringify(result).includes('gh-secret'), false);
});

test('GitHub: what the token cannot read is named, and the rest still arrives', async () => {
  const { fetchImpl } = server([
    detail({ commits: checks([job(11)]) }),
    files([file('src/a.js')]),
    ['/logs', () => json({}, 403)],
  ]);
  const result = await fetchPullRequest(github, 'a/b', 7, { fetchImpl });
  assert.equal(result.files[0].path, 'src/a.js');
  assert.deepEqual(result.checks.failing.map(({ name, log }) => [name, log]), [['job 11', undefined]]);
  assert.deepEqual(result.unavailable.map(({ part, code }) => [part, code]), [['log of job 11', 'forbidden']]);
});

test('GitHub: only what is still open in the conversation, oldest first', async () => {
  const note = (body, createdAt) => ({ author: { login: 'bia' }, body, createdAt });
  const { fetchImpl } = server([files([]), detail({
    comments: { nodes: [note('second', '2026-12-02T00:00:00Z')] },
    reviews: { nodes: [{ author: null, state: 'APPROVED', body: '', submittedAt: '2026-12-01T00:00:00Z' }] },
    reviewThreads: { nodes: [
      { isResolved: true, path: 'a.js', line: 1, comments: { nodes: [note('settled', '2026-12-01T00:00:00Z')] } },
      { isResolved: false, path: 'a.js', line: 9, comments: { nodes: [note('first', '2026-12-01T00:00:00Z')] } },
    ] },
  })]);
  const { conversation } = await fetchPullRequest(github, 'a/b', 7, { fetchImpl });
  assert.deepEqual(conversation.map(({ kind, text, line }) => [kind, text, line]), [['open thread', 'first', 9], ['comment', 'second', undefined]]);
});

test('a large diff is cut with a way to read the rest', async () => {
  const long = `@@ -1 +1 @@\n${'+x\n'.repeat(8000)}`;
  const { fetchImpl } = server([detail(), files([file('package-lock.json'), ...Array.from({ length: 9 }, (_item, index) => file(`src/${index}.js`, long)), file('logo.png', undefined)].map((entry) => (entry.filename === 'logo.png' ? { ...entry, patch: undefined } : entry)))]);
  const result = await fetchPullRequest(github, 'a/b', 7, { fetchImpl });
  const by = (path) => result.files.find((entry) => entry.path === path);
  assert.equal(by('package-lock.json').omitted, 'generated file');
  assert.match(by('src/0.js').patch, /\[cut: \d+ more characters\]$/);
  assert.equal(by('src/8.js').omitted, 'no room');
  assert.equal(by('logo.png').omitted, 'no text diff from the server');
  assert.ok(JSON.stringify(result.files).length < 45_000);
  const whole = await fetchPullRequest(github, 'a/b', 7, { fetchImpl, file: 'src/8.js' });
  assert.equal(whole.file.patch, long.trim());
  await assert.rejects(fetchPullRequest(github, 'a/b', 7, { fetchImpl, file: 'none.js' }), { code: 'not_found' });
});

test('a repository name cannot change the address that is called', async () => {
  const { calls, fetchImpl } = server([]);
  for (const repo of ['a/../b', '../user', 'a', 'a/b?x=1', 'a/b/c', undefined]) {
    await assert.rejects(fetchPullRequest(github, repo, 7, { fetchImpl }), { code: 'bad_request' }, String(repo));
  }
  for (const number of [0, -1, 1.5, '7']) await assert.rejects(fetchPullRequest(github, 'a/b', number, { fetchImpl }), { code: 'bad_request' });
  assert.equal(calls.length, 0);
});

test('a pull request that does not exist is not an empty one', async () => {
  const { fetchImpl } = server([['/graphql', () => json({ data: { repository: null }, errors: [{ type: 'NOT_FOUND', message: 'x' }] })], files([])]);
  await assert.rejects(fetchPullRequest(github, 'a/b', 7, { fetchImpl }), { code: 'not_found' });
});

test('GitLab: a fork pipeline is read in the fork, and its log without the token elsewhere', async () => {
  const { calls, fetchImpl } = server([
    ['/projects/99/pipelines/5/jobs', () => json([
      { id: 31, name: 'unit', web_url: 'https://git/j/31', failure_reason: 'script_failure', allow_failure: false },
      { id: 32, name: 'optional', allow_failure: true },
    ])],
    ['/projects/99/jobs/31/trace', () => new Response(null, { status: 302, headers: { location: 'https://bucket.example.net/trace' } })],
    ['bucket.example.net', () => new Response('section_start:1:step\r\u001b[0K\u001b[31;1massert failed\u001b[0m\nERROR: Job failed: exit code 1\n')],
    ['/merge_requests/3/diffs', () => json([{ old_path: 'a.rb', new_path: 'b.rb', diff: '@@ -1,2 +1 @@\n-a\n-b\n+c\n', renamed_file: true }])],
    ['/merge_requests/3/discussions', () => json([
      { notes: [{ body: 'fix this', resolvable: true, resolved: false, author: { username: 'bia' }, created_at: '2026-12-01', position: { new_path: 'b.rb', new_line: null, old_line: 2 } }] },
      { notes: [{ body: 'done', resolvable: true, resolved: true, author: {}, created_at: '2026-12-01' }] },
      { notes: [{ body: 'assigned to @x', system: true, author: {}, created_at: '2026-12-01' }] },
    ])],
    ['/merge_requests/3', () => json({
      title: 'MR', state: 'opened', draft: false, web_url: 'https://git/mr/3', project_id: 1, changes_count: '1', target_branch: 'main', source_branch: 'x',
      description: null, author: { username: 'ana' }, detailed_merge_status: 'ci_must_pass', head_pipeline: { id: 5, project_id: 99, status: 'failed' },
    })],
  ]);
  const result = await fetchPullRequest(gitlab, 'group/sub/app', 3, { fetchImpl });
  assert.ok(calls[0].url.startsWith('https://git.example.com/gitlab/api/v4/projects/group%2Fsub%2Fapp/'));
  assert.deepEqual(result.checks, { state: 'failing', failing: [{ name: 'unit', url: 'https://git/j/31', summary: 'script_failure', log: 'assert failed\nERROR: Job failed: exit code 1' }] });
  assert.deepEqual(result.files, [{ path: 'b.rb', previousPath: 'a.rb', change: 'renamed', additions: 1, deletions: 2, patch: '@@ -1,2 +1 @@\n-a\n-b\n+c' }]);
  assert.deepEqual(result.conversation, [{ kind: 'open thread', path: 'b.rb', line: 2, author: 'bia', at: '2026-12-01', text: 'fix this' }]);
  assert.equal(JSON.stringify(calls.find(({ url }) => url.includes('bucket')).init.headers ?? {}).includes('gl-secret'), false);
});

test('a log keeps its end, and is whole when it is short', () => {
  assert.equal(logExcerpt('one\n\ntwo'), 'one\ntwo');
  const excerpt = logExcerpt(`${'noise\n'.repeat(5000)}the cause\n##[error]failed\nPost job cleanup`);
  assert.ok(excerpt.length < 4_100);
  assert.match(excerpt, /^\[the start was cut\]/);
  assert.match(excerpt, /the cause\n##\[error\]failed$/);
});
