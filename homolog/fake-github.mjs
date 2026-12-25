/**
 * A local stand-in for the GraphQL API of a GitHub Enterprise server, for
 * pr-dashboard. It serves a long list of open pull requests.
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
    req.resume().on('end', () => {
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
