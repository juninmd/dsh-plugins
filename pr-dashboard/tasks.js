/**
 * What the buttons of a pull request ask the agent, in the user's language because it shows as their message.
 *
 * Only the address of the pull request goes in: its title and text come from other people, and here
 * they would read as the user's own words.
 */

const en = {
  review: {
    title: 'Review {pull}',
    text: 'Review {pull}. Read it with pr_read (repo "{repo}", number {number}, hostId "{hostId}").\n\n'
      + 'Start with one sentence saying whether it can be merged. Then list the problems, the most serious first, each with its file and line, what goes wrong, and the fix. '
      + 'Say what you could not check, and leave out praise and style opinions. Do not change, comment on, or merge anything.',
  },
  ci: {
    title: 'CI of {pull}',
    text: 'CI failed on {pull}. Read it with pr_read (repo "{repo}", number {number}, hostId "{hostId}").\n\n'
      + 'Tell me which jobs failed, the cause with the line of the log that shows it, whether this change caused it or it looks unrelated, and the smallest fix. '
      + 'If the log does not show the cause, say so instead of guessing. Do not change, comment on, or merge anything.',
  },
};

const pt = {
  review: {
    title: 'Revisão de {pull}',
    text: 'Revise {pull}. Leia com pr_read (repo "{repo}", number {number}, hostId "{hostId}").\n\n'
      + 'Comece com uma frase dizendo se pode ser mesclado. Depois liste os problemas, do mais grave ao menos grave, cada um com arquivo e linha, o que dá errado e a correção. '
      + 'Diga o que não deu para verificar, e deixe de fora elogios e opiniões de estilo. Não altere, comente nem mescle nada.',
  },
  ci: {
    title: 'CI de {pull}',
    text: 'O CI falhou em {pull}. Leia com pr_read (repo "{repo}", number {number}, hostId "{hostId}").\n\n'
      + 'Diga quais jobs falharam, a causa com a linha do log que a mostra, se foi esta mudança que causou ou se parece não ter relação, e a menor correção. '
      + 'Se o log não mostrar a causa, diga isso em vez de adivinhar. Não altere, comente nem mescle nada.',
  },
};

export const TASKS = en;

export function taskMessage(task, { provider, repo, number, hostId }, locale) {
  const values = { pull: `${repo}${provider === 'gitlab' ? '!' : '#'}${number}`, repo, number, hostId };
  const { title, text } = (locale.toLowerCase().startsWith('pt') ? pt : en)[task];
  const fill = (template) => template.replace(/\{(\w+)\}/g, (_match, key) => String(values[key]));
  return { title: fill(title), text: fill(text) };
}
