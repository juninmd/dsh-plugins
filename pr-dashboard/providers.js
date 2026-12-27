/**
 * Host-side provider adapters for the Pull request dashboard.
 *
 * Only this module talks to GitHub and GitLab. It never returns a token, and
 * provider failures become ProviderError values so the HTTP routes and the
 * agent tool can report the same outcome for both providers.
 */

import { fetchWithDeadline } from './host-kit.js';

export const SCOPE = 'pr-dashboard';
export const MAX_ITEMS_PER_LIST = 300;

export const PAGE_SIZE = 100;
export const MAX_PAGES = 3;
const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = 'dsh-pr-dashboard';

/** A failure with a stable code the Client can localize. */
export class ProviderError extends Error {
  constructor(code, message, { reason } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.reason = reason;
  }
}

function slug(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Validate a provider name. */
export function normalizeProvider(value) {
  const provider = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (provider === 'github' || provider === 'gitlab') return provider;
  throw new ProviderError('invalid_provider', 'Choose GitHub or GitLab.');
}

/** Validate and normalize the web address of one provider server. */
export function normalizeServerUrl(provider, value) {
  const fallback = provider === 'github' ? 'https://github.com' : 'https://gitlab.com';
  let raw = typeof value === 'string' ? value.trim() : '';
  if (raw === '') raw = fallback;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ProviderError('invalid_url', 'Enter a valid server URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ProviderError('invalid_url', 'The server URL must use http or https.');
  }
  if (url.username !== '' || url.password !== '') {
    throw new ProviderError('invalid_url', 'The server URL must not contain a username or password.');
  }
  url.search = '';
  url.hash = '';
  if (provider === 'github' && url.hostname.toLowerCase() === 'www.github.com') url.hostname = 'github.com';
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Whether a stored URL still looks like a normalized provider server URL. */
export function validStoredBaseUrl(value) {
  if (typeof value !== 'string' || value === '') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

/** A short default display name for a server. */
export function serverHostLabel(baseUrl) {
  const url = new URL(baseUrl);
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '');
  return `${url.host}${path}`;
}

/** Stable credential-record id for one provider + server pair. */
export function hostIdFor(provider, baseUrl) {
  const url = new URL(baseUrl);
  const host = slug(url.host);
  const path = url.pathname === '/' || url.pathname === '' ? '' : slug(url.pathname);
  let id = `${provider}-${host}${path === '' ? '' : `-${path}`}`
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (id.length > 64) id = id.slice(0, 64).replace(/-+$/g, '');
  return id;
}

export function profileFor(provider, baseUrl) {
  const url = new URL(baseUrl);
  if (provider === 'github') {
    const root = url.pathname === '' || url.pathname === '/';
    const dotCom = (url.hostname === 'github.com' || url.hostname === 'www.github.com') && root;
    // Enterprise Cloud with data residency serves its API from api.<subdomain>.ghe.com.
    if (root && url.hostname.endsWith('.ghe.com') && !url.hostname.startsWith('api.')) {
      const api = `${url.protocol}//api.${url.host}`;
      return { graphqlUrl: `${api}/graphql`, restBase: api };
    }
    return {
      graphqlUrl: dotCom ? 'https://api.github.com/graphql' : `${baseUrl}/api/graphql`,
      restBase: dotCom ? 'https://api.github.com' : `${baseUrl}/api/v3`,
    };
  }
  return { apiBase: `${baseUrl}/api/v4` };
}

export function githubHeaders(token) {
  return {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': USER_AGENT,
  };
}

export function gitlabHeaders(token) {
  return {
    'private-token': token,
    accept: 'application/json',
    'user-agent': USER_AGENT,
  };
}

export function statusError(response) {
  const status = response.status;
  if (status === 401) {
    return new ProviderError('unauthorized', 'The provider refused the token (401). Check the token and its scopes.');
  }
  if (status === 403) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (remaining === '0' || response.headers.get('retry-after') !== null) {
      return new ProviderError('rate_limit', 'The provider rate limit was reached. Try again later.');
    }
    return new ProviderError('forbidden', 'The provider denied access (403). Check the token permissions.');
  }
  if (status === 429) {
    return new ProviderError('rate_limit', 'The provider rate limit was reached. Try again later.');
  }
  if (status === 404) {
    return new ProviderError('not_found', 'The API endpoint was not found (404). Check the server URL.');
  }
  if (status >= 500) {
    return new ProviderError('server_error', `The provider returned a server error (${status}).`);
  }
  return new ProviderError('http_error', `The provider returned HTTP ${status}.`);
}

async function readJson(response, label) {
  let text;
  try {
    text = await response.text();
  } catch (error) {
    if (error && typeof error === 'object' && error.name === 'AbortError') throw error;
    throw new ProviderError('network', 'The response could not be read.');
  }
  if (text === '') throw new ProviderError('invalid_response', `${label} returned an empty response.`);
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError('invalid_response', `${label} returned an invalid JSON response.`);
  }
}

export function exchange(url, init, fetchImpl, signal, consume) {
  return fetchWithDeadline(url, init, { ErrorClass: ProviderError, timeoutMs: REQUEST_TIMEOUT_MS, signal, fetchImpl }, consume);
}

export async function requestJson(url, init, fetchImpl, signal, label) {
  return exchange(url, init, fetchImpl, signal, async (response) => {
    if (!response.ok) throw statusError(response);
    return readJson(response, label);
  });
}

async function githubViewer(providerHost, token, fetchImpl, signal) {
  const { restBase } = profileFor('github', providerHost.baseUrl);
  const json = await requestJson(`${restBase}/user`, { headers: githubHeaders(token) }, fetchImpl, signal, 'GitHub');
  const login = json && typeof json.login === 'string' ? json.login : undefined;
  if (login === undefined || login === '') {
    throw new ProviderError('invalid_response', 'GitHub returned an unexpected user response.');
  }
  return login;
}

async function gitlabUser(providerHost, token, fetchImpl, signal) {
  const { apiBase } = profileFor('gitlab', providerHost.baseUrl);
  const json = await requestJson(`${apiBase}/user`, { headers: gitlabHeaders(token) }, fetchImpl, signal, 'GitLab');
  const username = json && typeof json.username === 'string' ? json.username : undefined;
  if (username === undefined || username === '') {
    throw new ProviderError('invalid_response', 'GitLab returned an unexpected user response.');
  }
  return username;
}

/** Validate one provider token and return the account it belongs to. */
export async function validateCredential(host, fetchImpl = globalThis.fetch, signal) {
  if (typeof fetchImpl !== 'function') throw new ProviderError('unknown', 'Fetch is unavailable in this Host.');
  const providerHost = { provider: host.provider, baseUrl: host.baseUrl };
  if (host.provider === 'github') return { account: await githubViewer(providerHost, host.token, fetchImpl, signal) };
  if (host.provider === 'gitlab') return { account: await gitlabUser(providerHost, host.token, fetchImpl, signal) };
  throw new ProviderError('invalid_provider', 'Choose GitHub or GitLab.');
}

export function mapGitHubReviewDecision(raw) {
  if (raw === 'APPROVED') return 'approved';
  if (raw === 'CHANGES_REQUESTED') return 'changes_requested';
  if (raw === 'REVIEW_REQUIRED') return 'review_required';
  return null;
}

export function mapGitHubStatus(isDraft, mergeStateStatus, reviewDecision, checks = null) {
  if (isDraft) return 'draft';
  switch (mergeStateStatus) {
    case 'CLEAN': return 'ready';
    case 'BEHIND': return 'behind';
    case 'DIRTY': return 'conflict';
    // Also what GitHub says while the checks still run.
    case 'UNSTABLE': return checks === 'running' ? 'checks_running' : 'checks_failing';
    case 'BLOCKED': return reviewDecision === 'REVIEW_REQUIRED' ? 'awaiting_approval' : 'blocked';
    case 'HAS_HOOKS': return 'checks_required';
    case 'DRAFT': return 'draft';
    case null:
    case undefined:
    case 'UNKNOWN':
      if (reviewDecision === 'REVIEW_REQUIRED') return 'awaiting_approval';
      // Mergeability has not been computed yet; never report a false "ready".
      return 'unknown';
    default:
      return 'unknown';
  }
}

export function mapGitLabStatus(draft, raw) {
  if (draft === true) return 'draft';
  switch (raw) {
    case 'mergeable': return 'ready';
    case 'not_approved': return 'awaiting_approval';
    case 'draft_status': return 'draft';
    case 'discussions_not_resolved': return 'discussions';
    case 'ci_must_pass': return 'checks_required';
    case 'ci_still_running': return 'checks_running';
    case 'checking':
    case 'preparing':
    case 'approvals_syncing': return 'checking';
    case 'conflict': return 'conflict';
    case 'merge_request_blocked':
    case 'blocked_status':
    case 'external_status_checks':
    case 'jira_association_missing':
    case 'merge_time': return 'blocked';
    case 'not_open': return null;
    default: return raw === null || raw === undefined || raw === '' ? null : 'unknown';
  }
}

export const GITHUB_CHECKS = { SUCCESS: 'passing', FAILURE: 'failing', ERROR: 'failing', PENDING: 'running', EXPECTED: 'running' };
export const GITLAB_CHECKS = {
  SUCCESS: 'passing', FAILED: 'failing', RUNNING: 'running', PENDING: 'running', CREATED: 'running', PREPARING: 'running',
  WAITING_FOR_RESOURCE: 'running', WAITING_FOR_CALLBACK: 'running',
};
/** The result of CI, or null without one; a cancelled or manual pipeline says nothing about the code. */
export const checksOf = (table, raw) => (typeof raw === 'string' && Object.hasOwn(table, raw) ? table[raw] : null);

function gitlabRepo(mr) {
  const references = mr && typeof mr === 'object' && mr.references && typeof mr.references === 'object'
    ? mr.references : undefined;
  const full = references && typeof references.full === 'string' ? references.full : '';
  if (full !== '') return full.replace(/!\d+$/, '');
  const relative = references && typeof references.relative === 'string' ? references.relative : '';
  if (relative !== '') return relative.replace(/!\d+$/, '');
  return `project ${mr && mr.project_id !== undefined ? mr.project_id : 'unknown'}`;
}

function toGitHubItem(node, host, kind, viewerLogin) {
  const repository = node.repository && typeof node.repository.nameWithOwner === 'string'
    ? node.repository.nameWithOwner : '';
  const number = typeof node.number === 'number' ? node.number : null;
  if (repository === '' || number === null) return null;
  const isDraft = node.isDraft === true;
  const rawMerge = typeof node.mergeStateStatus === 'string' ? node.mergeStateStatus : null;
  const rawReview = typeof node.reviewDecision === 'string' ? node.reviewDecision : null;
  const checks = checksOf(GITHUB_CHECKS, node.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state);
  return {
    id: `github:${host.id}:${repository}#${number}`,
    provider: 'github',
    hostId: host.id,
    hostLabel: host.label,
    hostBaseUrl: host.baseUrl,
    repo: repository,
    number,
    title: typeof node.title === 'string' ? node.title : `#${number}`,
    url: typeof node.url === 'string' ? node.url : `${host.baseUrl}/${repository}/pull/${number}`,
    author: node.author && typeof node.author.login === 'string'
      ? node.author.login : kind === 'authored' ? viewerLogin : null,
    isDraft,
    reviewDecision: mapGitHubReviewDecision(rawReview),
    status: mapGitHubStatus(isDraft, rawMerge, rawReview, checks),
    statusRaw: rawMerge,
    checks,
    updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : null,
    createdAt: typeof node.createdAt === 'string' ? node.createdAt : null,
  };
}

function toGitLabItem(mr, host, pipelines) {
  if (!mr || typeof mr !== 'object') return null;
  const iid = typeof mr.iid === 'number' ? mr.iid : null;
  if (iid === null) return null;
  const repo = gitlabRepo(mr);
  const isDraft = mr.draft === true || mr.work_in_progress === true;
  const raw = typeof mr.detailed_merge_status === 'string'
    ? mr.detailed_merge_status
    : typeof mr.merge_status === 'string' ? mr.merge_status : null;
  return {
    id: `gitlab:${host.id}:${mr.project_id !== undefined ? mr.project_id : repo}#${iid}`,
    provider: 'gitlab',
    hostId: host.id,
    hostLabel: host.label,
    hostBaseUrl: host.baseUrl,
    repo,
    number: iid,
    title: typeof mr.title === 'string' ? mr.title : `!${iid}`,
    url: typeof mr.web_url === 'string' ? mr.web_url : `${host.baseUrl}/${repo}/-/merge_requests/${iid}`,
    author: mr.author && typeof mr.author.username === 'string' ? mr.author.username : null,
    isDraft,
    reviewDecision: null,
    status: mapGitLabStatus(isDraft, raw),
    statusRaw: raw,
    checks: checksOf(GITLAB_CHECKS, pipelines.get(String(mr.id))),
    updatedAt: typeof mr.updated_at === 'string' ? mr.updated_at : null,
    createdAt: typeof mr.created_at === 'string' ? mr.created_at : null,
  };
}

const GITHUB_SEARCH_FIELDS = `
  issueCount
  pageInfo { hasNextPage endCursor }
  nodes {
    __typename
    ... on PullRequest {
      number
      title
      url
      isDraft
      reviewDecision
      mergeStateStatus
      updatedAt
      createdAt
      author { login }
      repository { nameWithOwner }
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    }
  }
`;

const GITHUB_FIRST_QUERY = `
  query PullRequests($authoredQuery: String!, $reviewQuery: String!) {
    viewer { login }
    authored: search(query: $authoredQuery, type: ISSUE, first: 100) {${GITHUB_SEARCH_FIELDS}}
    requested: search(query: $reviewQuery, type: ISSUE, first: 100) {${GITHUB_SEARCH_FIELDS}}
  }
`;

const GITHUB_MORE_QUERY = `
  query MorePullRequests($query: String!, $after: String!) {
    search(query: $query, type: ISSUE, first: 100, after: $after) {${GITHUB_SEARCH_FIELDS}}
  }
`;

export async function githubGraphql(host, token, query, variables, fetchImpl, signal) {
  const { graphqlUrl } = profileFor('github', host.baseUrl);
  const body = await exchange(graphqlUrl, {
    method: 'POST',
    headers: { ...githubHeaders(token), 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  }, fetchImpl, signal, async (response) => {
    if (!response.ok) throw statusError(response);
    return readJson(response, 'GitHub');
  });
  const errors = body && Array.isArray(body.errors) ? body.errors : [];
  if (errors.length > 0) {
    const first = errors.find(entry => entry && typeof entry === 'object');
    const type = first && typeof first.type === 'string' ? first.type : '';
    const message = first && typeof first.message === 'string' ? first.message : 'unknown GraphQL error';
    if (type === 'RATE_LIMITED' || /rate limit/i.test(message)) {
      throw new ProviderError('rate_limit', 'The provider rate limit was reached. Try again later.');
    }
    if (!body || !body.data) {
      throw new ProviderError('invalid_response', `GitHub GraphQL error: ${message}`);
    }
  }
  if (!body || typeof body.data !== 'object' || body.data === null) {
    throw new ProviderError('invalid_response', 'GitHub returned an unexpected GraphQL response.');
  }
  return body.data;
}

function githubSearchNodes(nodes, host, kind, viewerLogin) {
  if (!Array.isArray(nodes)) return [];
  const items = [];
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (node.__typename !== undefined && node.__typename !== 'PullRequest') continue;
    const item = toGitHubItem(node, host, kind, viewerLogin);
    if (item !== null) items.push(item);
  }
  return items;
}

async function collectGitHubSearch(first, query, host, token, kind, viewerLogin, fetchImpl, signal) {
  if (!first || !Array.isArray(first.nodes)) {
    throw new ProviderError('invalid_response', 'GitHub returned an unexpected search response.');
  }
  const items = githubSearchNodes(first.nodes, host, kind, viewerLogin);
  let connection = first;
  let pages = 1;
  while (connection.pageInfo && connection.pageInfo.hasNextPage === true && pages < MAX_PAGES) {
    const after = connection.pageInfo.endCursor;
    if (typeof after !== 'string' || after === '') break;
    const data = await githubGraphql(host, token, GITHUB_MORE_QUERY, { query, after }, fetchImpl, signal);
    const next = data.search;
    if (!next || !Array.isArray(next.nodes)) {
      throw new ProviderError('invalid_response', 'GitHub returned an unexpected search response.');
    }
    items.push(...githubSearchNodes(next.nodes, host, kind, viewerLogin));
    connection = next;
    pages += 1;
  }
  const truncated = (connection.pageInfo && connection.pageInfo.hasNextPage === true)
    || (typeof first.issueCount === 'number' && items.length < first.issueCount);
  return { items, truncated: truncated === true };
}

async function fetchGitHubHost(host, fetchImpl, signal) {
  const data = await githubGraphql(host, host.token, GITHUB_FIRST_QUERY, {
    authoredQuery: 'is:pr is:open author:@me',
    reviewQuery: 'is:pr is:open review-requested:@me',
  }, fetchImpl, signal);
  const viewerLogin = data.viewer && typeof data.viewer.login === 'string' ? data.viewer.login : undefined;
  if (viewerLogin === undefined || viewerLogin === '') {
    throw new ProviderError('invalid_response', 'GitHub did not return the signed-in account.');
  }
  const [authored, requested] = await Promise.all([
    collectGitHubSearch(
      data.authored, 'is:pr is:open author:@me', host, host.token, 'authored', viewerLogin, fetchImpl, signal,
    ),
    collectGitHubSearch(
      data.requested, 'is:pr is:open review-requested:@me', host, host.token, 'reviewRequested', viewerLogin, fetchImpl, signal,
    ),
  ]);
  return {
    account: viewerLogin,
    authored: authored.items,
    reviewRequested: requested.items,
    truncated: { authored: authored.truncated, reviewRequested: requested.truncated },
  };
}

async function gitlabList(apiBase, token, params, fetchImpl, signal) {
  const url = new URL(`${apiBase}/merge_requests`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return exchange(url.toString(), { headers: gitlabHeaders(token) }, fetchImpl, signal, async (response) => {
    if (!response.ok) throw statusError(response);
    const json = await readJson(response, 'GitLab');
    if (!Array.isArray(json)) {
      throw new ProviderError('invalid_response', 'GitLab returned an unexpected merge request list.');
    }
    const next = response.headers.get('x-next-page') || '';
    return { items: json, next };
  });
}

async function collectGitLab(host, token, baseParams, fetchImpl, signal) {
  const { apiBase } = profileFor('gitlab', host.baseUrl);
  const items = [];
  let page = 1;
  let truncated = false;
  for (let index = 0; index < MAX_PAGES; index += 1) {
    const batch = await gitlabList(apiBase, token, {
      ...baseParams, per_page: PAGE_SIZE, page,
    }, fetchImpl, signal);
    items.push(...batch.items);
    // GitLab reports the next page in X-Next-Page; an empty header is the last page.
    // Older servers may omit the header, in which case a short page also means the end.
    if (batch.next === '') {
      if (batch.items.length < PAGE_SIZE) break;
      if (index === MAX_PAGES - 1) {
        truncated = true;
        break;
      }
      page += 1;
      continue;
    }
    if (index === MAX_PAGES - 1) {
      truncated = true;
      break;
    }
    const parsed = Number.parseInt(batch.next, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) break;
    page = parsed;
  }
  return { items, truncated };
}

const GITLAB_PIPELINES_FIELDS = '(state: opened, first: 100, sort: UPDATED_DESC) { nodes { id headPipeline { status } } }';
const GITLAB_PIPELINES_QUERY = `query { currentUser {
  authoredMergeRequests${GITLAB_PIPELINES_FIELDS}
  reviewRequestedMergeRequests${GITLAB_PIPELINES_FIELDS}
} }`;

/**
 * Merge request id -> status of its pipeline. The REST lists do not have it, and asking
 * once per merge request would cost hundreds of calls. The lists work without it.
 */
async function gitlabPipelines(host, fetchImpl, signal) {
  try {
    const body = await requestJson(`${host.baseUrl}/api/graphql`, {
      method: 'POST',
      headers: { ...gitlabHeaders(host.token), 'content-type': 'application/json' },
      body: JSON.stringify({ query: GITLAB_PIPELINES_QUERY }),
    }, fetchImpl, signal, 'GitLab');
    const { authoredMergeRequests, reviewRequestedMergeRequests } = body?.data?.currentUser ?? {};
    return new Map([authoredMergeRequests, reviewRequestedMergeRequests].flatMap((list) => list?.nodes ?? [])
      .filter((node) => typeof node?.id === 'string')
      .map((node) => [node.id.split('/').at(-1), node.headPipeline?.status]));
  } catch (error) {
    if (error.code === 'aborted') throw error;
    return new Map();
  }
}

async function fetchGitLabHost(host, fetchImpl, signal) {
  const username = await gitlabUser(host, host.token, fetchImpl, signal);
  const [authored, requested, pipelines] = await Promise.all([
    collectGitLab(host, host.token, {
      scope: 'created_by_me',
      state: 'opened',
      order_by: 'updated_at',
      sort: 'desc',
    }, fetchImpl, signal),
    collectGitLab(host, host.token, {
      scope: 'all',
      state: 'opened',
      reviewer_username: username,
      order_by: 'updated_at',
      sort: 'desc',
    }, fetchImpl, signal),
    gitlabPipelines(host, fetchImpl, signal),
  ]);
  const authoredItems = authored.items.map(mr => toGitLabItem(mr, host, pipelines)).filter(item => item !== null);
  const requestedItems = requested.items.map(mr => toGitLabItem(mr, host, pipelines)).filter(item => item !== null);
  return {
    account: username,
    authored: authoredItems,
    reviewRequested: requestedItems,
    truncated: { authored: authored.truncated, reviewRequested: requested.truncated },
  };
}

/**
 * Fetch both lists for one host.
 * @param host - id, provider, baseUrl, label, token.
 * @param options - fetch override and caller cancellation signal.
 */
export async function fetchHostPullRequests(host, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new ProviderError('unknown', 'Fetch is unavailable in this Host.');
  if (host.provider === 'github') return fetchGitHubHost(host, fetchImpl, options.signal);
  if (host.provider === 'gitlab') return fetchGitLabHost(host, fetchImpl, options.signal);
  throw new ProviderError('invalid_provider', 'Choose GitHub or GitLab.');
}
