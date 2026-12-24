import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ProviderError, fetchHostPullRequests, hostIdFor, mapGitHubReviewDecision, mapGitHubStatus,
  mapGitLabStatus, normalizeProvider, normalizeServerUrl, serverHostLabel, validateCredential,
} from '../providers.js';

function jsonResponse(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function mockFetch(handler) {
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    return handler(url, init);
  };
  fetchImpl.calls = calls;
  return fetchImpl;
}

const githubHost = {
  id: 'github-ghe-acme-com',
  provider: 'github',
  baseUrl: 'https://ghe.acme.com',
  label: 'ghe.acme.com',
  token: 'secret-token',
};

const gitlabHost = {
  id: 'gitlab-gitlab-acme-com',
  provider: 'gitlab',
  baseUrl: 'https://gitlab.acme.com',
  label: 'gitlab.acme.com',
  token: 'secret-token',
};

function githubFirstPage() {
  return {
    data: {
      viewer: { login: 'octo' },
      authored: {
        issueCount: 1,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          __typename: 'PullRequest',
          number: 12,
          title: 'Add the panel',
          url: 'https://ghe.acme.com/acme/widgets/pull/12',
          isDraft: false,
          reviewDecision: 'APPROVED',
          mergeStateStatus: 'CLEAN',
          updatedAt: '2026-12-17T10:00:00Z',
          createdAt: '2026-12-16T10:00:00Z',
          author: { login: 'octo' },
          repository: { nameWithOwner: 'acme/widgets' },
        }],
      },
      requested: {
        issueCount: 1,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [{
          __typename: 'PullRequest',
          number: 9,
          title: 'Fix the bug',
          url: 'https://ghe.acme.com/acme/widgets/pull/9',
          isDraft: false,
          reviewDecision: 'REVIEW_REQUIRED',
          mergeStateStatus: 'BLOCKED',
          updatedAt: '2026-12-17T11:00:00Z',
          createdAt: '2026-12-15T10:00:00Z',
          author: { login: 'alice' },
          repository: { nameWithOwner: 'acme/widgets' },
        }],
      },
    },
  };
}

test('server URLs normalize for custom domains, paths, and providers', () => {
  assert.equal(normalizeProvider(' GitHub '), 'github');
  assert.equal(normalizeProvider('gitlab'), 'gitlab');
  assert.throws(() => normalizeProvider('bitbucket'), error => error instanceof ProviderError && error.code === 'invalid_provider');
  assert.equal(normalizeServerUrl('github', ''), 'https://github.com');
  assert.equal(normalizeServerUrl('gitlab', ''), 'https://gitlab.com');
  assert.equal(normalizeServerUrl('github', 'ghe.acme.com'), 'https://ghe.acme.com');
  assert.equal(normalizeServerUrl('github', 'https://www.github.com/'), 'https://github.com');
  assert.equal(normalizeServerUrl('gitlab', 'https://gitlab.example.com/gitlab/'), 'https://gitlab.example.com/gitlab');
  assert.equal(normalizeServerUrl('github', 'https://github.com/acme?ignored=1#hash'), 'https://github.com/acme');
  assert.throws(() => normalizeServerUrl('github', 'ftp://example.com'), error => error.code === 'invalid_url');
  assert.throws(() => normalizeServerUrl('github', 'https://user:pass@example.com'), error => error.code === 'invalid_url');
  assert.throws(() => normalizeServerUrl('github', 'not a url'), error => error.code === 'invalid_url');
  assert.equal(serverHostLabel('https://example.com:8443/gitlab'), 'example.com:8443/gitlab');
  assert.equal(hostIdFor('github', 'https://github.com'), 'github-github-com');
  assert.equal(hostIdFor('github', 'https://ghe.acme.com'), 'github-ghe-acme-com');
  assert.equal(hostIdFor('gitlab', 'https://example.com:8443/gitlab'), 'gitlab-example-com-8443-gitlab');
});

test('status and review mappings cover both providers', () => {
  assert.equal(mapGitHubReviewDecision('APPROVED'), 'approved');
  assert.equal(mapGitHubReviewDecision('CHANGES_REQUESTED'), 'changes_requested');
  assert.equal(mapGitHubReviewDecision('REVIEW_REQUIRED'), 'review_required');
  assert.equal(mapGitHubReviewDecision(null), null);
  assert.equal(mapGitHubStatus(false, 'CLEAN', null), 'ready');
  assert.equal(mapGitHubStatus(false, 'BLOCKED', 'REVIEW_REQUIRED'), 'awaiting_approval');
  assert.equal(mapGitHubStatus(false, 'BLOCKED', 'APPROVED'), 'blocked');
  assert.equal(mapGitHubStatus(true, 'CLEAN', null), 'draft');
  assert.equal(mapGitHubStatus(false, 'DIRTY', null), 'conflict');
  assert.equal(mapGitHubStatus(false, 'UNSTABLE', null, 'failing'), 'checks_failing');
  assert.equal(mapGitHubStatus(false, 'UNSTABLE', null, 'running'), 'checks_running', 'checks that still run did not fail');
  assert.equal(mapGitHubStatus(false, null, 'APPROVED'), 'unknown');
  assert.equal(mapGitLabStatus(false, 'mergeable'), 'ready');
  assert.equal(mapGitLabStatus(false, 'not_approved'), 'awaiting_approval');
  assert.equal(mapGitLabStatus(true, 'mergeable'), 'draft');
  assert.equal(mapGitLabStatus(false, 'conflict'), 'conflict');
  assert.equal(mapGitLabStatus(false, 'ci_must_pass'), 'checks_required');
  assert.equal(mapGitLabStatus(false, 'something-new'), 'unknown');
});

test('GitHub GraphQL on a custom domain returns normalized items without the token', async () => {
  const fetchImpl = mockFetch((url, init) => {
    assert.equal(url.href, 'https://ghe.acme.com/api/graphql');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.authorization, 'Bearer secret-token');
    const body = JSON.parse(init.body);
    assert.match(body.query, /PullRequests/);
    assert.equal(body.variables.authoredQuery, 'is:pr is:open author:@me');
    assert.equal(body.variables.reviewQuery, 'is:pr is:open review-requested:@me');
    return jsonResponse(githubFirstPage());
  });
  const result = await fetchHostPullRequests(githubHost, { fetchImpl });
  assert.equal(result.account, 'octo');
  assert.equal(result.authored.length, 1);
  assert.equal(result.reviewRequested.length, 1);
  const authored = result.authored[0];
  assert.equal(authored.repo, 'acme/widgets');
  assert.equal(authored.number, 12);
  assert.equal(authored.status, 'ready');
  assert.equal(authored.reviewDecision, 'approved');
  assert.equal(authored.hostLabel, 'ghe.acme.com');
  assert.equal(authored.author, 'octo');
  const requested = result.reviewRequested[0];
  assert.equal(requested.status, 'awaiting_approval');
  assert.equal(requested.reviewDecision, 'review_required');
  assert.equal(requested.author, 'alice');
  assert.deepEqual(result.truncated, { authored: false, reviewRequested: false });
  assert.equal(JSON.stringify(result).includes('secret-token'), false);
});

test('GitHub paginates authored results up to the bound and reports truncation', async () => {
  let searchPages = 0;
  const fetchImpl = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (body.variables.authoredQuery !== undefined) return jsonResponse({
      data: {
        viewer: { login: 'octo' },
        authored: {
          issueCount: 2,
          pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
          nodes: [{
            __typename: 'PullRequest', number: 1, title: 'First', url: 'https://ghe.acme.com/a/b/pull/1',
            isDraft: false, reviewDecision: 'REVIEW_REQUIRED', mergeStateStatus: 'BLOCKED',
            updatedAt: '2026-12-17T10:00:00Z', createdAt: '2026-12-17T09:00:00Z',
            author: { login: 'octo' }, repository: { nameWithOwner: 'a/b' },
          }],
        },
        requested: { issueCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
      },
    });
    searchPages += 1;
    assert.equal(body.variables.after, 'cursor-1');
    assert.equal(body.variables.query, 'is:pr is:open author:@me');
    return jsonResponse({
      data: {
        search: {
          issueCount: 2,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{
            __typename: 'PullRequest', number: 2, title: 'Second', url: 'https://ghe.acme.com/a/b/pull/2',
            isDraft: false, reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN',
            updatedAt: '2026-12-17T11:00:00Z', createdAt: '2026-12-17T09:30:00Z',
            author: { login: 'octo' }, repository: { nameWithOwner: 'a/b' },
          }],
        },
      },
    });
  });
  const result = await fetchHostPullRequests(githubHost, { fetchImpl });
  assert.equal(searchPages, 1);
  assert.equal(result.authored.length, 2);
  assert.deepEqual(result.truncated, { authored: false, reviewRequested: false });
});

test('GitHub reports unauthorized and rate-limited responses as stable codes', async () => {
  const unauthorized = mockFetch(() => new Response('', { status: 401 }));
  await assert.rejects(
    fetchHostPullRequests(githubHost, { fetchImpl: unauthorized }),
    error => error instanceof ProviderError && error.code === 'unauthorized',
  );
  const limited = mockFetch(() => new Response('', {
    status: 403,
    headers: { 'x-ratelimit-remaining': '0' },
  }));
  await assert.rejects(
    fetchHostPullRequests(githubHost, { fetchImpl: limited }),
    error => error instanceof ProviderError && error.code === 'rate_limit',
  );
});

test('GitLab uses created_by_me and reviewer_username scopes on a path-prefixed server', async () => {
  const observed = [];
  const fetchImpl = mockFetch((url) => {
    observed.push(url);
    if (url.pathname.endsWith('/api/v4/user')) return jsonResponse({ username: 'me', name: 'Me' });
    if (url.pathname.endsWith('/api/v4/merge_requests')) {
      if (url.searchParams.get('scope') === 'created_by_me') {
        assert.equal(url.searchParams.get('state'), 'opened');
        assert.equal(url.searchParams.get('page'), '1');
        return jsonResponse([{
          iid: 5,
          project_id: 42,
          title: 'Add thing',
          web_url: 'https://gitlab.acme.com/gitlab/team/app/-/merge_requests/5',
          draft: false,
          detailed_merge_status: 'mergeable',
          updated_at: '2026-12-17T10:00:00Z',
          created_at: '2026-12-16T10:00:00Z',
          author: { username: 'alice' },
          references: { full: 'team/app!5', relative: 'app!5' },
        }], 200, { 'x-next-page': '' });
      }
      assert.equal(url.searchParams.get('scope'), 'all');
      assert.equal(url.searchParams.get('reviewer_username'), 'me');
      return jsonResponse([{
        iid: 8,
        project_id: 43,
        title: 'Draft change',
        web_url: 'https://gitlab.acme.com/gitlab/team/app/-/merge_requests/8',
        draft: true,
        detailed_merge_status: 'mergeable',
        updated_at: '2026-12-17T11:00:00Z',
        created_at: '2026-12-16T11:00:00Z',
        author: { username: 'bob' },
        references: { full: 'team/app!8' },
      }], 200, { 'x-next-page': '' });
    }
    throw new Error('unexpected URL ' + url.href);
  });
  const host = { ...gitlabHost, baseUrl: 'https://gitlab.acme.com/gitlab' };
  const result = await fetchHostPullRequests(host, { fetchImpl });
  assert.equal(result.account, 'me');
  assert.equal(result.authored.length, 1);
  assert.equal(result.reviewRequested.length, 1);
  assert.equal(result.authored[0].repo, 'team/app');
  assert.equal(result.authored[0].status, 'ready');
  assert.equal(result.authored[0].id, 'gitlab:gitlab-gitlab-acme-com:42#5');
  assert.equal(result.reviewRequested[0].isDraft, true);
  assert.equal(result.reviewRequested[0].status, 'draft');
  assert.equal(result.reviewRequested[0].author, 'bob');
  assert.equal(observed.some(url => url.pathname === '/gitlab/api/v4/user'), true);
  assert.equal(JSON.stringify(result).includes('secret-token'), false);
});

test('GitLab pagination follows x-next-page and reports truncation', async () => {
  let authoredPages = 0;
  const fetchImpl = mockFetch((url) => {
    if (url.pathname.endsWith('/api/v4/user')) return jsonResponse({ username: 'me' });
    assert.equal(url.pathname.endsWith('/api/v4/merge_requests'), true);
    if (url.searchParams.get('scope') === 'created_by_me') {
      authoredPages += 1;
      if (url.searchParams.get('page') === '1') {
        return jsonResponse([{
          iid: 1, project_id: 7, title: 'One', web_url: 'https://gitlab.acme.com/a/b/-/merge_requests/1',
          draft: false, detailed_merge_status: 'mergeable', updated_at: '2026-12-17T10:00:00Z',
          references: { full: 'a/b!1' },
        }], 200, { 'x-next-page': '2' });
      }
      return jsonResponse([{
        iid: 2, project_id: 7, title: 'Two', web_url: 'https://gitlab.acme.com/a/b/-/merge_requests/2',
        draft: false, detailed_merge_status: 'conflict', updated_at: '2026-12-17T11:00:00Z',
        references: { full: 'a/b!2' },
      }], 200, { 'x-next-page': '' });
    }
    return jsonResponse([], 200, { 'x-next-page': '' });
  });
  const result = await fetchHostPullRequests(gitlabHost, { fetchImpl });
  assert.equal(authoredPages, 2);
  assert.equal(result.authored.length, 2);
  assert.equal(result.authored[1].status, 'conflict');
  assert.deepEqual(result.truncated, { authored: false, reviewRequested: false });
});

test('credential validation reads the provider account with the configured token', async () => {
  const githubFetch = mockFetch((url, init) => {
    assert.equal(url.href, 'https://api.github.com/user');
    assert.equal(init.headers.authorization, 'Bearer secret-token');
    return jsonResponse({ login: 'octo' });
  });
  assert.deepEqual(await validateCredential({ provider: 'github', baseUrl: 'https://github.com', token: 'secret-token' }, githubFetch), { account: 'octo' });
  const gitlabFetch = mockFetch((url, init) => {
    assert.equal(url.href, 'https://gitlab.acme.com/api/v4/user');
    assert.equal(init.headers['private-token'], 'secret-token');
    return jsonResponse({ username: 'me' });
  });
  assert.deepEqual(await validateCredential({ provider: 'gitlab', baseUrl: 'https://gitlab.acme.com', token: 'secret-token' }, gitlabFetch), { account: 'me' });
});

test('request timeout and cancellation cover reading the response body', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let abortSeen = false;
  const hangingFetch = async (url, init) => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    text: () => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        abortSeen = true;
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    }),
  });
  const pending = fetchHostPullRequests(githubHost, { fetchImpl: hangingFetch });
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(15_000);
  await assert.rejects(
    pending,
    error => error instanceof ProviderError && error.code === 'timeout',
  );
  assert.equal(abortSeen, true);
  t.mock.timers.reset();

  const controller = new AbortController();
  const pendingAbort = fetchHostPullRequests(githubHost, { fetchImpl: hangingFetch, signal: controller.signal });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(
    pendingAbort,
    error => error instanceof ProviderError && error.code === 'aborted',
  );
});

test('GitLab authored and review lists are fetched in parallel', async () => {
  const started = [];
  let releaseBoth;
  const gate = new Promise(resolve => { releaseBoth = resolve; });
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; releaseBoth(); }, 500);
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/api/v4/user')) return jsonResponse({ username: 'me' });
    if (url.pathname.endsWith('/graphql')) return jsonResponse({ data: { currentUser: null } });
    started.push(url.searchParams.get('scope'));
    if (started.length === 2) releaseBoth();
    await gate;
    return jsonResponse([], 200, { 'x-next-page': '' });
  };
  try {
    const result = await fetchHostPullRequests(gitlabHost, { fetchImpl });
    assert.equal(timedOut, false, 'both GitLab lists should start before either completes');
    assert.deepEqual(started.sort(), ['all', 'created_by_me']);
    assert.deepEqual(result.authored, []);
    assert.deepEqual(result.reviewRequested, []);
  } finally {
    clearTimeout(timeout);
  }
});

test('GitHub second pages for authored and review lists are fetched in parallel', async () => {
  const started = [];
  let releaseBoth;
  const gate = new Promise(resolve => { releaseBoth = resolve; });
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; releaseBoth(); }, 500);
  const fetchImpl = async (input, init) => {
    const body = JSON.parse(init.body);
    if (body.query.includes('query PullRequests(')) {
      return jsonResponse({
        data: {
          viewer: { login: 'octo' },
          authored: { issueCount: 2, pageInfo: { hasNextPage: true, endCursor: 'a1' }, nodes: [] },
          requested: { issueCount: 2, pageInfo: { hasNextPage: true, endCursor: 'r1' }, nodes: [] },
        },
      });
    }
    assert.match(body.query, /MorePullRequests/);
    started.push(body.variables.after);
    if (started.length === 2) releaseBoth();
    await gate;
    return jsonResponse({
      data: {
        search: {
          issueCount: 2,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: [{
            __typename: 'PullRequest',
            number: body.variables.after === 'a1' ? 1 : 2,
            title: 'PR ' + body.variables.after,
            url: 'https://ghe.acme.com/a/b/pull/' + (body.variables.after === 'a1' ? 1 : 2),
            isDraft: false,
            reviewDecision: 'REVIEW_REQUIRED',
            mergeStateStatus: 'BLOCKED',
            updatedAt: '2026-12-17T10:00:00Z',
            createdAt: '2026-12-17T09:00:00Z',
            author: { login: 'octo' },
            repository: { nameWithOwner: 'a/b' },
          }],
        },
      },
    });
  };
  try {
    const result = await fetchHostPullRequests(githubHost, { fetchImpl });
    assert.equal(timedOut, false, 'both GitHub second pages should start before either completes');
    assert.deepEqual(started.sort(), ['a1', 'r1']);
    assert.equal(result.authored.length, 1);
    assert.equal(result.reviewRequested.length, 1);
    assert.deepEqual(result.truncated, { authored: true, reviewRequested: true });
  } finally {
    clearTimeout(timeout);
  }
});

test('GitHub Enterprise Cloud with data residency (*.ghe.com) is called on its api. host', async () => {
  const seen = [];
  const fetchImpl = async (url) => { seen.push(String(url)); return new Response(JSON.stringify({ login: 'octo' }), { status: 200 }); };
  assert.deepEqual(await validateCredential({ provider: 'github', baseUrl: 'https://octocorp.ghe.com', token: 't' }, fetchImpl), { account: 'octo' });
  await validateCredential({ provider: 'github', baseUrl: 'https://ghe.acme.com', token: 't' }, fetchImpl);
  assert.deepEqual(seen, ['https://api.octocorp.ghe.com/user', 'https://ghe.acme.com/api/v3/user']);
});

test('GitHub reports the result of CI, and nothing when there is none', async () => {
  const states = ['SUCCESS', 'FAILURE', 'ERROR', 'PENDING', undefined, null];
  const page = githubFirstPage();
  const [node] = page.data.authored.nodes;
  page.data.authored.nodes = states.map((state, index) => ({
    ...node,
    number: index + 1,
    ...(state === undefined ? {} : { commits: { nodes: [{ commit: { statusCheckRollup: state && { state } } }] } }),
  }));
  // A token without access to CI gets the lists with an error beside them.
  page.errors = [{ type: 'FORBIDDEN', message: 'Resource not accessible by personal access token' }];
  const { authored } = await fetchHostPullRequests(githubHost, { fetchImpl: mockFetch(() => jsonResponse(page)) });
  assert.deepEqual(authored.map(({ checks }) => checks), ['passing', 'failing', 'failing', 'running', null, null]);
});

test('GitLab reads the pipelines in one call, and the lists survive without them', async () => {
  const mr = (id, iid) => ({ id, iid, project_id: 1, title: 't', web_url: 'https://gitlab.acme.com/a', references: { full: 'a/b!1' } });
  const lists = (graphql) => mockFetch((url, init) => {
    if (url.pathname === '/api/graphql') {
      assert.equal(init.headers['private-token'], 'secret-token');
      return graphql();
    }
    if (url.pathname.endsWith('/user')) return jsonResponse({ username: 'me' });
    return jsonResponse(url.searchParams.get('scope') === 'all' ? [mr(30, 3)] : [mr(10, 1), mr(20, 2)]);
  });
  const pipeline = (id, status) => ({ id: `gid://gitlab/MergeRequest/${id}`, headPipeline: status && { status } });
  const fetchImpl = lists(() => jsonResponse({ data: { currentUser: {
    authoredMergeRequests: { nodes: [pipeline(10, 'FAILED'), pipeline(20, 'CANCELED')] },
    reviewRequestedMergeRequests: { nodes: [pipeline(30, 'RUNNING')] },
  } } }));
  const result = await fetchHostPullRequests(gitlabHost, { fetchImpl });
  assert.deepEqual([...result.authored, ...result.reviewRequested].map(({ checks }) => checks), ['failing', null, 'running']);
  assert.equal(fetchImpl.calls.filter(({ url }) => url.pathname === '/api/graphql').length, 1);
  const without = await fetchHostPullRequests(gitlabHost, { fetchImpl: lists(() => jsonResponse({}, 403)) });
  assert.deepEqual(without.authored.map(({ checks }) => checks), [null, null]);
});
