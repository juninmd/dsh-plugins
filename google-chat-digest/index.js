/**
 * Google Chat digest, Host half: signs in to Google, reads the conversations
 * through Google's Chat MCP server three times a day, and keeps summaries by
 * subject for the panel.
 */

import { createChat } from './chat.js';
import { createDigests } from './digests.js';
import { DigestError } from './errors.js';
import { GOOGLE_ENDPOINTS, createGoogleAuth } from './google-auth.js';
import { clientLocale, createHostKit, pluginDataFile } from './host-kit.js';
import { createSummarizer } from './summary.js';

export const name = 'google-chat-digest';
export const inject = ['webServer', 'connection', 'credentials', 'llm', 'agentDefaultModel'];

export function apply(ctx, config = {}) {
  const auth = createGoogleAuth({
    credentials: ctx.credentials,
    endpoints: { ...GOOGLE_ENDPOINTS, ...config.google },
    locale: () => digests.locale(),
    onConnected: () => { digests.clearError(); void digests.run(); },
    logger: ctx.logger,
  });
  const digests = createDigests({
    file: config.stateFile || pluginDataFile(name, 'digests.json'),
    chat: createChat({ auth, url: config.chatUrl }),
    summarize: createSummarizer({ llm: ctx.llm, defaultModel: ctx.agentDefaultModel }),
    isConnected: async () => (await auth.status()).state === 'connected',
    logger: ctx.logger,
  });
  const kit = createHostKit(ctx, {
    plugin: name,
    knownErrors: [DigestError],
    statuses: { not_found: 404, item_gone: 404, network: 502, timeout: 502, signin_failed: 502, client_refused: 422 },
  });
  const state = async () => ({ ok: true, account: await auth.status(), ...digests.view() });

  const actions = {
    connect: ({ clientId, clientSecret }) => auth.begin({ clientId, clientSecret }),
    finish: ({ address }) => auth.finish(address),
    cancel: () => auth.cancel(),
    disconnect: async () => { await auth.signOut(); await digests.reset(); },
    run: async () => {
      if ((await auth.status()).state === 'signed_out') throw new DigestError('signed_out', 'Google Chat is not connected.');
      void digests.run();
    },
    times: ({ times }) => digests.setTimes(times),
    done: ({ id, isDone }) => digests.markDone(id, isDone === true),
    seen: ({ id }) => digests.markSeen(digests.get(id).id),
  };

  kit.route('/api/google-chat-digest/state', {
    GET: () => {
      digests.setLocale(clientLocale());
      return state();
    },
    POST: async ({ body }) => {
      if (!Object.hasOwn(actions, body.action)) throw new DigestError('bad_request', `action must be ${Object.keys(actions).join(', ')}.`);
      await actions[body.action](body);
      return state();
    },
  });
  kit.route('/api/google-chat-digest/digest', {
    GET: ({ url }) => ({ ok: true, digest: digests.get(url.searchParams.get('id')) }),
  });

  ctx.effect(() => {
    const stop = digests.start();
    return () => {
      stop();
      auth.dispose();
    };
  }, `${name}: routine`);
}
