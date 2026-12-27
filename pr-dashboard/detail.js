/**
 * One pull request in depth: its diff, why CI failed, and the conversation that is still open.
 *
 * Read-only, and sized for a model: every part has a limit, and the answer says what it left out.
 * A part the token cannot read goes to `unavailable` instead of failing the others.
 */

import {
  GITHUB_CHECKS, GITLAB_CHECKS, MAX_PAGES, PAGE_SIZE, ProviderError, checksOf, exchange, githubGraphql, githubHeaders,
  gitlabHeaders, mapGitHubReviewDecision, profileFor, requestJson, statusError,
} from './providers.js';

const MAX_DESCRIPTION = 4_000;
const MAX_PATCH = 6_000;
const MAX_DIFF = 32_000;
const MAX_LOG = 4_000;
const MAX_LOGS = 3;
const MAX_COMMENTS = 20;
const MAX_COMMENT = 800;
/** How much of the end of a job log is kept while it downloads; the reason of a failure is there. */
const LOG_WINDOW = 256 * 1024;

const FAILED_RUN = new Set(['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED']);
/** Written by a tool, long, and rarely what a reviewer needs; listed without their diff. */
const GENERATED_FILE = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|go\.sum|[^/]+\.(?:lock|snap|map|min\.js|min\.css))$/;

const cut = (value, max) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > max ? `${text.slice(0, max)}\n[cut: ${text.length - max} more characters]` : text;
};

/** `owner/name` as path segments that cannot leave the repository's own address. */
function repoSegments(repo) {
  const segments = typeof repo === 'string' ? repo.split('/') : [];
  const isValid = segments.length >= 2 && segments.every((part) => /^[\w.-]+$/.test(part) && !/^\.+$/.test(part));
  if (!isValid) throw new ProviderError('bad_request', 'repo must be the full name, such as owner/name.');
  return segments;
}

/** The name of a project whose path the GitLab server does not give, as the lists show it. */
const GITLAB_PROJECT = /^project (\d+)$/;

export function checkRepo(repo) {
  if (!GITLAB_PROJECT.test(repo)) repoSegments(repo);
  return repo;
}

export function pullNumber(value) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new ProviderError('bad_request', 'number must be a positive integer.');
  return value;
}

/** Collects parts that may fail on their own. */
function createParts() {
  const unavailable = [];
  return {
    unavailable,
    async read(part, load, fallback) {
      try {
        return await load();
      } catch (error) {
        if (!(error instanceof ProviderError) || error.code === 'aborted') throw error;
        unavailable.push({ part, code: error.code, message: error.message });
        return fallback;
      }
    },
  };
}

/** The end of a response body, without holding a long log in memory. */
async function readEnd(response) {
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk, { stream: true });
    if (text.length > LOG_WINDOW * 2) text = text.slice(-LOG_WINDOW);
  }
  return text + decoder.decode();
}

/**
 * Download a job log. Forges answer with a redirect to a storage server, which must not get the token,
 * and `fetch` would only drop an `authorization` header, not GitLab's.
 */
async function readLog(url, headers, fetchImpl, signal) {
  const first = await exchange(url, { headers, redirect: 'manual' }, fetchImpl, signal, async (response) => {
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location) return { location: new URL(location, url).href };
    if (!response.ok) throw statusError(response);
    return { text: await readEnd(response) };
  });
  const text = first.text ?? await exchange(first.location, {}, fetchImpl, signal, async (response) => {
    if (!response.ok) throw statusError(response);
    return readEnd(response);
  });
  return logExcerpt(text);
}

/** The lines before the last error of a log: what follows it is the cleanup of the runner. */
export function logExcerpt(text) {
  const lines = text
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .replace(/section_(?:start|end):\d+:\S*/g, '')
    .split(/\r?\n|\r/)
    .map((line) => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?(?:\d\d[EO]\+? ?)?/, '').trimEnd())
    .filter((line) => line !== '');
  const last = lines.findLastIndex((line) => /^##\[error\]|^ERROR: Job failed/.test(line));
  const excerpt = lines.slice(0, last === -1 ? undefined : last + 1).join('\n');
  return excerpt.length > MAX_LOG ? `[the start was cut]\n${excerpt.slice(-MAX_LOG)}` : excerpt;
}

/** Logs of the first failed jobs; the others keep their name and link. */
async function withLogs(failing, parts, logOf) {
  return Promise.all(failing.map(async ({ logId, ...check }, index) => {
    if (logId === undefined || index >= MAX_LOGS) return check;
    const log = await parts.read(`log of ${check.name}`, () => logOf(logId), '');
    return log === '' ? check : { ...check, log };
  }));
}

/** Give the files their share of the diff, in order; what does not fit can be asked for by path. */
function fitFiles(files) {
  let left = MAX_DIFF;
  return files.map(({ patch, ...file }) => {
    if (typeof patch !== 'string' || patch === '') return { ...file, omitted: 'no text diff from the server' };
    if (GENERATED_FILE.test(file.path)) return { ...file, omitted: 'generated file' };
    if (left <= 0) return { ...file, omitted: 'no room' };
    const shown = cut(patch, Math.min(MAX_PATCH, left));
    left -= shown.length;
    return { ...file, patch: shown };
  });
}

/** The newest entries last, as a reader expects a conversation. */
function conversationOf(entries) {
  return entries
    .filter(({ text }) => typeof text === 'string' && text.trim() !== '')
    .sort((left, right) => String(left.at).localeCompare(String(right.at)))
    .slice(-MAX_COMMENTS)
    .map((entry) => ({ ...entry, text: cut(entry.text, MAX_COMMENT) }));
}

const GITHUB_DETAIL_QUERY = `
  query PullRequest($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        title body url state isDraft baseRefName headRefName additions deletions changedFiles
        mergeStateStatus reviewDecision
        author { login }
        comments(last: 20) { nodes { author { login } body createdAt } }
        reviews(last: 20) { nodes { author { login } state body submittedAt } }
        reviewThreads(last: 50) {
          nodes { isResolved path line comments(first: 5) { nodes { author { login } body createdAt } } }
        }
        commits(last: 1) { nodes { commit { statusCheckRollup {
          state
          contexts(first: 100) { nodes {
            __typename
            ... on CheckRun { databaseId name conclusion detailsUrl title summary checkSuite { app { slug } } }
            ... on StatusContext { context state targetUrl description }
          } }
        } } } }
      }
    }
  }
`;

function githubFailure(node) {
  if (node?.__typename === 'CheckRun' && FAILED_RUN.has(node.conclusion)) {
    return {
      name: node.name,
      url: node.detailsUrl ?? null,
      summary: cut([node.title, node.summary].filter(Boolean).join('\n'), MAX_COMMENT),
      // The id of a check run made by GitHub Actions is the id of its job.
      logId: node.checkSuite?.app?.slug === 'github-actions' ? node.databaseId ?? undefined : undefined,
    };
  }
  if (node?.__typename === 'StatusContext' && (node.state === 'FAILURE' || node.state === 'ERROR')) {
    return { name: node.context, url: node.targetUrl ?? null, summary: cut(node.description, MAX_COMMENT) };
  }
  return null;
}

/** Every page of a REST list, up to the same bound as the lists of pull requests. */
async function readPages(urlOf, headers, label, fetchImpl, signal) {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await requestJson(urlOf(page), { headers }, fetchImpl, signal, label);
    if (!Array.isArray(batch)) throw new ProviderError('invalid_response', `${label} returned an unexpected list.`);
    items.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return items;
}

function githubFiles(host, segments, number, fetchImpl, signal) {
  const base = `${profileFor('github', host.baseUrl).restBase}/repos/${segments.map(encodeURIComponent).join('/')}/pulls/${number}/files`;
  return readPages((page) => `${base}?per_page=${PAGE_SIZE}&page=${page}`, githubHeaders(host.token), 'GitHub', fetchImpl, signal)
    .then((files) => files.map((file) => ({
      path: String(file.filename),
      ...(file.previous_filename ? { previousPath: file.previous_filename } : {}),
      change: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch,
    })));
}

async function readGitHub(host, repo, number, fetchImpl, signal) {
  const segments = repoSegments(repo);
  if (segments.length !== 2) throw new ProviderError('bad_request', 'repo must be owner/name.');
  const parts = createParts();
  const [data, files] = await Promise.all([
    githubGraphql(host, host.token, GITHUB_DETAIL_QUERY, { owner: segments[0], name: segments[1], number }, fetchImpl, signal),
    parts.read('files', () => githubFiles(host, segments, number, fetchImpl, signal), []),
  ]);
  const pull = data.repository?.pullRequest;
  if (!pull) throw new ProviderError('not_found', 'No such pull request, or the token cannot read this repository.');
  const rollup = pull.commits?.nodes?.[0]?.commit?.statusCheckRollup;
  const failing = (rollup?.contexts?.nodes ?? []).map(githubFailure).filter((check) => check !== null);
  const api = `${profileFor('github', host.baseUrl).restBase}/repos/${segments.join('/')}`;
  const threads = (pull.reviewThreads?.nodes ?? []).filter((thread) => thread && !thread.isResolved);
  return {
    title: pull.title,
    url: pull.url,
    author: pull.author?.login ?? null,
    state: String(pull.state).toLowerCase(),
    isDraft: pull.isDraft === true,
    base: pull.baseRefName,
    head: pull.headRefName,
    mergeStatus: pull.mergeStateStatus ?? null,
    reviewDecision: mapGitHubReviewDecision(pull.reviewDecision),
    description: pull.body,
    changedFiles: pull.changedFiles,
    files,
    checks: {
      state: checksOf(GITHUB_CHECKS, rollup?.state),
      failing: await withLogs(failing, parts, (id) => readLog(`${api}/actions/jobs/${id}/logs`, githubHeaders(host.token), fetchImpl, signal)),
    },
    conversation: [
      ...(pull.comments?.nodes ?? []).map((note) => ({ kind: 'comment', author: note.author?.login ?? null, at: note.createdAt, text: note.body })),
      ...(pull.reviews?.nodes ?? []).map((note) => ({ kind: 'review', verdict: String(note.state).toLowerCase(), author: note.author?.login ?? null, at: note.submittedAt, text: note.body })),
      ...threads.flatMap((thread) => (thread.comments?.nodes ?? []).map((note) => ({
        kind: 'open thread', path: thread.path, line: thread.line, author: note.author?.login ?? null, at: note.createdAt, text: note.body,
      }))),
    ],
    unavailable: parts.unavailable,
  };
}

const countLines = (diff, sign) => String(diff ?? '').split('\n').filter((line) => line.startsWith(sign)).length;

function gitlabFiles(project, headers, number, fetchImpl, signal) {
  return readPages((page) => `${project}/merge_requests/${number}/diffs?per_page=${PAGE_SIZE}&page=${page}`, headers, 'GitLab', fetchImpl, signal)
    .then((files) => files.map((file) => ({
      path: String(file.new_path),
      ...(file.renamed_file ? { previousPath: file.old_path } : {}),
      change: file.new_file ? 'added' : file.deleted_file ? 'removed' : file.renamed_file ? 'renamed' : 'modified',
      additions: countLines(file.diff, '+'),
      deletions: countLines(file.diff, '-'),
      patch: file.diff,
    })));
}

function gitlabProject(host, repo) {
  const id = GITLAB_PROJECT.exec(repo)?.[1] ?? encodeURIComponent(repoSegments(repo).join('/'));
  return `${profileFor('gitlab', host.baseUrl).apiBase}/projects/${id}`;
}

async function readGitLab(host, repo, number, fetchImpl, signal) {
  const { apiBase } = profileFor('gitlab', host.baseUrl);
  const headers = gitlabHeaders(host.token);
  const project = gitlabProject(host, repo);
  const parts = createParts();
  const pages = (url) => readPages((page) => `${url}per_page=${PAGE_SIZE}&page=${page}`, headers, 'GitLab', fetchImpl, signal);
  const [mr, files, discussions] = await Promise.all([
    requestJson(`${project}/merge_requests/${number}`, { headers }, fetchImpl, signal, 'GitLab'),
    parts.read('files', () => gitlabFiles(project, headers, number, fetchImpl, signal), []),
    parts.read('conversation', () => pages(`${project}/merge_requests/${number}/discussions?`), []),
  ]);
  const pipeline = mr.head_pipeline;
  const state = checksOf(GITLAB_CHECKS, pipeline?.status?.toUpperCase());
  let failing = [];
  if (state === 'failing') {
    // The pipeline of a fork runs in the fork's project.
    const jobsProject = `${apiBase}/projects/${Number(pipeline.project_id ?? mr.project_id)}`;
    const jobs = await parts.read('checks', () => pages(`${jobsProject}/pipelines/${Number(pipeline.id)}/jobs?scope[]=failed&`), []);
    failing = await withLogs(
      jobs.filter((job) => job.allow_failure !== true)
        .map((job) => ({ name: job.name, url: job.web_url ?? null, summary: cut(job.failure_reason, MAX_COMMENT), logId: Number(job.id) })),
      parts,
      (job) => readLog(`${jobsProject}/jobs/${job}/trace`, headers, fetchImpl, signal),
    );
  }
  const notes = discussions.flatMap((discussion) => discussion.notes ?? []).filter((note) => !note.system && !(note.resolvable && note.resolved));
  return {
    title: mr.title,
    url: mr.web_url,
    author: mr.author?.username ?? null,
    state: mr.state === 'opened' ? 'open' : mr.state,
    isDraft: mr.draft === true,
    base: mr.target_branch,
    head: mr.source_branch,
    mergeStatus: mr.detailed_merge_status ?? null,
    reviewDecision: null,
    description: mr.description,
    // GitLab answers a string, "1000+" when there are more.
    changedFiles: Number.parseInt(mr.changes_count, 10) || files.length,
    files,
    checks: { state, failing },
    conversation: notes.map((note) => ({
      kind: note.resolvable ? 'open thread' : 'comment',
      ...(note.position ? { path: note.position.new_path, line: note.position.new_line ?? note.position.old_line } : {}),
      author: note.author?.username ?? null,
      at: note.created_at,
      text: note.body,
    })),
    unavailable: parts.unavailable,
  };
}

/**
 * @param host - a configured server, with its token.
 * @param options.file - answer only the diff of this path, whole.
 */
export async function fetchPullRequest(host, repo, number, { file, fetchImpl = globalThis.fetch, signal } = {}) {
  pullNumber(number);
  if (file !== undefined) {
    const files = host.provider === 'github'
      ? await githubFiles(host, repoSegments(repo), number, fetchImpl, signal)
      : await gitlabFiles(gitlabProject(host, repo), gitlabHeaders(host.token), number, fetchImpl, signal);
    const found = files.find(({ path }) => path === file);
    if (!found) throw new ProviderError('not_found', `This pull request does not change ${file}.`);
    return { repo, number, file: { ...found, patch: cut(found.patch, MAX_DIFF) } };
  }
  const read = host.provider === 'github' ? readGitHub : readGitLab;
  const { files, description, conversation, ...detail } = await read(host, repo, number, fetchImpl, signal);
  return {
    repo,
    number,
    ...detail,
    description: cut(description, MAX_DESCRIPTION),
    files: fitFiles(files),
    conversation: conversationOf(conversation),
  };
}
