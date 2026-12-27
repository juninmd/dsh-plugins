/**
 * A local stand-in for the API of a GitHub Enterprise server, for pr-dashboard.
 * It serves a long list of open pull requests, and each of them in depth: a
 * small diff, an open review thread, and the log of a failed job.
 *
 *   node homolog/fake-github.mjs   # port 4960, or FAKE_GITHUB_PORT
 *
 * In the panel, add the server http://127.0.0.1:4960 with any token.
 * `curl -X POST localhost:4960/fail/12` makes the CI of number 12 fail.
 */

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const REPOS = ['loja/checkout', 'loja/catalogo', 'infra/terraform', 'infra/helm-charts', 'apps/portal', 'apps/painel', 'libs/design-system'];
const TITLES = [
  'Corrige arredondamento do frete', 'Atualiza dependências de segurança', 'Botão de copiar no código PIX', 'Reduz o tamanho da imagem Docker',
  'Alerta quando a fila passa de 1000', 'Migra os testes para o runner nativo', 'Mostra o motivo da recusa do cartão', 'Remove a rota antiga de login',
  'Cache das buscas por 60 segundos', 'Modo escuro na tela de pedidos', 'Documenta o rollback', 'Limite de memória do worker',
];
/** [merge state, review, CI, is a draft], in turns. */
const STATES = [
  ['CLEAN', 'APPROVED', 'SUCCESS'], ['UNSTABLE', null, 'PENDING'], ['DIRTY', null, 'SUCCESS'], ['UNSTABLE', null, 'FAILURE'], ['BLOCKED', 'REVIEW_REQUIRED', 'SUCCESS'],
  ['DRAFT', null, 'SUCCESS', true], ['CLEAN', null, 'SUCCESS'], ['BLOCKED', 'CHANGES_REQUESTED', 'SUCCESS'], ['BEHIND', 'APPROVED', 'SUCCESS'],
];

const PATCH = `@@ -10,7 +10,7 @@ export function freight(items) {
   const total = items.reduce((sum, item) => sum + item.weight, 0);
-  return Math.round(total * RATE * 100) / 100;
+  return Math.floor(total * RATE * 100) / 100;
 }`;
const LOG = ['npm test', '✖ freight rounds half up', '  AssertionError: Expected values to be strictly equal: 10.12 !== 10.13', '      at test/freight.test.js:18:10', '##[error]Process completed with exit code 1.', 'Post job cleanup.']
  .map((line, index) => `2026-12-27T10:00:0${index}.0000000Z ${line}`).join('\n');

/** The answer to the query of one pull request. */
function inDepth(pull) {
  const run = pull.commits.nodes[0].commit.statusCheckRollup;
  const isFailing = run.state === 'FAILURE';
  return {
    ...pull, body: 'O frete saía com um centavo a mais.', state: 'OPEN', baseRefName: 'main', headRefName: 'frete', changedFiles: 1,
    comments: { nodes: [] }, reviews: { nodes: [] },
    reviewThreads: { nodes: [{ isResolved: false, path: 'src/freight.js', line: 12, comments: { nodes: [{ author: { login: 'carla' }, body: 'E quando o peso é zero?', createdAt: pull.updatedAt }] } }] },
    commits: { nodes: [{ commit: { statusCheckRollup: { ...run, contexts: { nodes: [
      { __typename: 'CheckRun', databaseId: 700 + pull.number, name: 'unit', conclusion: isFailing ? 'FAILURE' : 'SUCCESS', detailsUrl: pull.url, title: null, summary: null, checkSuite: { app: { slug: 'github-actions' } } },
    ] } } } }] },
  };
}

export function createFakeGitHub(count = 74) {
  const now = Date.now();
  const failed = new Set();
  const pull = (number, login) => {
    const [mergeStateStatus, reviewDecision, state, isDraft = false] = STATES[number % STATES.length];
    const repo = REPOS[(number * 5) % REPOS.length];
    const at = new Date(now - number * 47 * 60_000).toISOString();
    return {
      __typename: 'PullRequest', number, title: TITLES[(number * 7) % TITLES.length], url: `http://127.0.0.1/${repo}/pull/${number}`, isDraft, reviewDecision,
      mergeStateStatus: failed.has(number) ? 'UNSTABLE' : mergeStateStatus, updatedAt: at, createdAt: at, author: { login }, repository: { nameWithOwner: repo },
      commits: { nodes: [{ commit: { statusCheckRollup: { state: failed.has(number) ? 'FAILURE' : state } } }] },
    };
  };
  const list = (nodes) => ({ issueCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes });
  return createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8').on('data', (chunk) => { body += chunk; }).on('end', () => {
      if (/\/actions\/jobs\/\d+\/logs$/.test(req.url)) return void res.end(LOG);
      if (/\/pulls\/\d+\/files/.test(req.url)) {
        return void res.setHeader('content-type', 'application/json').end(JSON.stringify([{ filename: 'src/freight.js', status: 'modified', additions: 1, deletions: 1, patch: PATCH }]));
      }
      const { number } = body.startsWith('{') ? JSON.parse(body).variables ?? {} : {};
      if (number) return void res.setHeader('content-type', 'application/json').end(JSON.stringify({ data: { repository: { pullRequest: inDepth(pull(number, number > 100 ? 'carla' : 'antonio')) } } }));
      const [, failing] = /^\/fail\/(\d+)$/.exec(req.url) ?? [];
      if (failing) failed.add(Number(failing));
      const viewer = { login: 'antonio' };
      const authored = list(Array.from({ length: count }, (_item, index) => pull(index + 1, viewer.login)));
      const requested = list([101, 102, 103].map((number) => pull(number, 'carla')));
      res.setHeader('content-type', 'application/json').end(JSON.stringify({ login: viewer.login, data: { viewer, authored, requested } }));
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.FAKE_GITHUB_PORT ?? 4960);
  createFakeGitHub().listen(port, '127.0.0.1', () => console.log(`fake GitHub on http://127.0.0.1:${port}`));
}
