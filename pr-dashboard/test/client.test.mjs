import test from 'node:test';
import assert from 'node:assert/strict';

test('client registers the main panel, the sidebar entry, and matching dictionaries', async () => {
  let loaded;
  globalThis.window = {
    __ModuleLoader__: {
      load(definition) {
        loaded = definition;
      },
    },
  };
  await import('../client.js');
  assert.ok(loaded);
  assert.equal(loaded.id, '@local/pr-dashboard');
  const react = {
    createElement() {},
    useEffect() {},
    useId() { return 'id'; },
    useRef() {},
    useState() {},
  };
  const plugin = loaded.factory((name) => {
    if (name === 'react') return react;
    throw new Error('unexpected module request ' + name);
  });
  const registrations = [];
  const dictionaries = {};
  const ctx = {
    effect(callback) {
      callback();
    },
    locale: {
      register(ns, locale, dictionary) {
        assert.equal(ns, 'prDashboard');
        dictionaries[locale] = dictionary;
        return () => {};
      },
      bind(ns) {
        assert.equal(ns, 'prDashboard');
        return (key) => key;
      },
    },
    slots: {
      inject(slot, callback) {
        registrations.push({ slot, registration: callback() });
      },
      register(options, component) {
        return { options, component };
      },
    },
  };
  plugin.apply(ctx);
  const main = registrations.find(entry => entry.slot === 'main');
  assert.ok(main);
  assert.equal(main.registration.options.name, 'main');
  assert.equal(main.registration.options.key, 'pr-dashboard');
  assert.equal(main.registration.options.locale, 'prDashboard');
  assert.equal(typeof main.registration.component, 'function');
  const sidebar = registrations.find(entry => entry.slot === 'sidebar.panellist');
  assert.ok(sidebar);
  assert.equal(sidebar.registration.options.name, 'sidebar.panellist');
  assert.equal(sidebar.registration.options.id, 'pr-dashboard');
  assert.equal(sidebar.registration.options.label(), 'panel');
  assert.equal(typeof sidebar.registration.component, 'function');
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'pt']);
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.pt).sort());

  const usedKeys = [
    'panel', 'title', 'subtitle', 'subtitleSettings', 'refresh', 'refreshing', 'servers', 'back',
    'tabsLabel', 'tabAuthored', 'tabReview', 'loading', 'loadFailed', 'refreshFailed', 'retry',
    'noHostsTitle', 'noHostsText', 'addServer', 'emptyAuthored', 'emptyReview', 'updatedAt',
    'byAuthor', 'openProvider', 'providerGithub', 'providerGitlab', 'timeJustNow', 'timeMinutes',
    'timeHours', 'timeDays', 'reviewApproved', 'reviewChangesRequested', 'reviewRequired',
    'statusReady', 'statusBlocked', 'statusBehind', 'statusConflict', 'statusChecksFailing',
    'statusChecksRequired', 'statusChecksRunning', 'statusDraft', 'statusAwaitingApproval',
    'statusDiscussions', 'statusChecking', 'statusUnknown', 'hostsHelp', 'hostsTokenSaved',
    'hostsAccount', 'hostsEdit', 'hostsRemove', 'hostsConfirmRemove', 'hostsConfirm', 'hostsCancel',
    'hostsAdd', 'hostsNone', 'formAddTitle', 'formEditTitle', 'formName', 'formNamePlaceholder',
    'formProvider', 'formUrl', 'formUrlHelp', 'formToken', 'formTokenHelpGithub',
    'formTokenHelpGitlab', 'formTokenKeep', 'formSave', 'formSaving', 'hostSaved', 'hostRemoved',
    'errorUnauthorized', 'errorForbidden', 'errorRateLimit', 'errorNotFound', 'errorNetwork',
    'errorTimeout', 'errorInvalidResponse', 'errorServer', 'errorHttp', 'errorInvalidUrl',
    'errorInvalidProvider', 'errorTokenRequired', 'errorBadRequest', 'errorConflict',
    'errorAborted', 'errorUnknown', 'truncated',
  ];
  for (const key of usedKeys) {
    assert.equal(typeof dictionaries.en[key], 'string', `missing en key ${key}`);
    assert.equal(typeof dictionaries.pt[key], 'string', `missing pt key ${key}`);
  }
  for (const dictionary of Object.values(dictionaries)) {
    assert.equal(JSON.stringify(dictionary).includes('undefined'), false);
  }
});
