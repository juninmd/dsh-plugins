/** Model choice per agent: the catalog the harness offers, and applying a choice to one chat. */

import { CrewError, clean } from './crew-base.js';

/** `{ provider, model }`, or null to use the harness's default model. */
export function cleanModel(value) {
  const provider = clean(value?.provider, 128);
  const model = clean(value?.model, 200);
  return provider !== '' && model !== '' ? { provider, model } : null;
}

export function installModels(ctx) {
  let llm = null;
  ctx.plugin({
    name: 'grok-mode-crew-models',
    inject: ['llm'],
    apply(sub) {
      llm = sub.llm;
      sub.effect(() => () => { llm = null; }, 'grok-mode: model catalog');
    },
  });

  async function catalog() {
    if (!llm) return [];
    return Promise.all(llm.listProviders().map(async (provider) => {
      try {
        const models = await llm.listModels(provider.id);
        return { provider: provider.id, name: provider.name, models: models.map(({ id, name }) => ({ id, name: name || id })) };
      } catch (error) {
        // one provider that cannot be reached must not hide the others
        ctx.logger?.debug?.('grok-mode: could not list the models of %s: %s', provider.id, error?.message ?? error);
        return { provider: provider.id, name: provider.name, models: [] };
      }
    }));
  }

  async function requireListed(choice) {
    const groups = await catalog();
    if (!groups.some((group) => group.provider === choice.provider && group.models.some((model) => model.id === choice.model))) {
      throw new CrewError('model_unavailable', `The model ${choice.provider}/${choice.model} is not available in this harness.`);
    }
  }

  return {
    catalog,
    requireListed,
    /**
     * Use `choice` in one chat from its next step on. It goes through the chat's own model record because
     * `sessionController.selectModel` would also make it the user's default for every new chat.
     */
    async applyTo(sessions, sessionId, choice) {
      await requireListed(choice);
      const found = await sessions.resolveAgent(sessionId);
      if (found.error) throw found.error;
      found.agent.model.select({ provider: choice.provider, model: choice.model });
    },
  };
}
