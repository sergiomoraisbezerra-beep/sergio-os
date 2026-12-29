'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function loadWorker() {
  const handlers = {};
  const deleted = [];
  const allCaches = ['sergio-os-v23', 'sergio-os-v24', 'sergio-os-v25', 'sergio-os-v26', 'sergio-os-v27', 'sergio-os-v28', 'sergio-os-v29', 'sergio-os-v30', 'other-app-v1', 'shared-static'];
  const self = { location: { origin: 'https://fixture.invalid' }, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (type, fn) => { handlers[type] = fn; } };
  const caches = {
    keys: async () => allCaches.slice(),
    delete: async key => { deleted.push(key); return true; },
    open: async key => ({ addAll: async files => { self.installed = { key, files }; }, put: async () => {} }),
    match: async () => null
  };
  const source = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  vm.runInNewContext(source, { self, caches, URL, Promise });
  return { handlers, deleted, self, caches };
}

test('ativa nova versão sem apagar caches de outras aplicações da mesma origem', async () => {
  const { handlers, deleted } = loadWorker();
  let activation;
  handlers.activate({ waitUntil: promise => { activation = promise; } });
  await activation;
  assert.deepEqual(deleted, ['sergio-os-v23', 'sergio-os-v24', 'sergio-os-v25', 'sergio-os-v26', 'sergio-os-v27', 'sergio-os-v28', 'sergio-os-v29']);
  assert.equal(deleted.includes('other-app-v1'), false);
  assert.equal(deleted.includes('shared-static'), false);
});

test('instala arquivos esperados sob a chave versionada própria', async () => {
  const { handlers, self } = loadWorker();
  let installation;
  handlers.install({ waitUntil: promise => { installation = promise; } });
  await installation;
  assert.equal(self.installed.key, 'sergio-os-v30');
  assert.ok(self.installed.files.includes('./index.html'));
  assert.ok(self.installed.files.includes('./app-update.js'));
});
