'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../app-update.js');
const updater = globalThis.SergioAppUpdate;

function fixture(syncSafe = () => true) {
  const searchForm = { matches: s => s === 'form.ag-search[data-form="agendaSearch"]' };
  const editForm = { matches: () => false };
  const button = { addEventListener() {} };
  const doc = {
    hidden: false,
    activeElement: { tagName: 'BODY', isContentEditable: false },
    forms: [searchForm], sheet: false, editor: false, lock: false, notice: null,
    querySelector(selector) {
      if (selector === 'form.ag-search[data-form="agendaSearch"]') return this.forms.includes(searchForm) ? searchForm : null;
      if (selector === '#sheets .sheet, .sheet[role="dialog"]') return this.sheet ? {} : null;
      if (selector === '[contenteditable="true"]') return this.editor ? {} : null;
      if (selector === '[data-update-reload]') return button;
      return null;
    },
    querySelectorAll(selector) { return selector === 'form' ? this.forms : []; },
    getElementById(id) { return id === 'lock' && this.lock ? {} : id === 'app-update-notice' ? this.notice : null; },
    createElement() { return { hidden: true, style: {}, setAttribute() {}, querySelector: () => button, addEventListener() {} }; },
    body: { appendChild(el) { doc.notice = el; } },
    addEventListener() {}, removeEventListener() {}
  };
  let reloads = 0, flushes = 0;
  const manager = updater.create({
    window: { fetch: async () => {}, location: { reload: () => reloads++ }, setTimeout, clearTimeout },
    document: doc, build: '1', fetchImpl: async () => ({ ok: true, text: async () => "const BUILD = '2';" }),
    reload: () => reloads++, flushLocal: () => { flushes++; return true; }, syncSafe,
    start: false, monitor: false
  });
  return { doc, manager, get reloads() { return reloads; }, get flushes() { return flushes; }, searchForm, editForm };
}

test('permite atualizar com formulário passivo vazio da busca permanente da Agenda', async () => {
  const f = fixture();
  await f.manager.check(true);
  assert.equal(f.manager.safeToReload(), true);
  assert.equal(f.manager.applyUpdate(), true);
  assert.equal(f.reloads, 1);
  assert.equal(f.flushes, 1);
});

test('bloqueia atualização quando a busca da Agenda está em foco', async () => {
  const f = fixture();
  f.doc.activeElement = { tagName: 'INPUT', isContentEditable: false };
  await f.manager.check(true);
  assert.equal(f.manager.safeToReload(), false);
});

test('bloqueia edição em outros formulários mesmo sem foco', async () => {
  const f = fixture();
  f.doc.forms.push(f.editForm);
  await f.manager.check(true);
  assert.equal(f.manager.safeToReload(), false);
});

test('bloqueia folhas/modais, editor aberto e sincronização pendente', async () => {
  for (const setBlocked of [x => { x.doc.sheet = true; }, x => { x.doc.editor = true; }, x => { x.doc.lock = true; }]) {
    const f = fixture(); setBlocked(f); await f.manager.check(true); assert.equal(f.manager.safeToReload(), false);
  }
  const f = fixture(() => false);
  await f.manager.check(true);
  assert.equal(f.manager.safeToReload(), false);
});
