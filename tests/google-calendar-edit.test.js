'use strict';
process.env.TZ = 'America/Araguaina';
const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../google-calendar-edit.js');

const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
const baseEvent = extra => ({
  source: 'google', googleId: 'occurrence-1', etag: '"v1"', recurringEventId: '', ...extra
});
const fields = extra => ({
  title: 'Consulta', startDate: '2026-12-18', endDate: '2026-12-18', allDay: false,
  startTime: '09:30', endTime: '10:15', location: 'Palmas', description: 'Levar exames', ...extra
});

test('solicita somente o escopo Google de eventos editáveis', () => {
  assert.equal(api.WRITE_SCOPE, 'https://www.googleapis.com/auth/calendar.events.owned');
});

test('cria PATCH horário no fuso do app, preservando limites de horário local', () => {
  const patch = api.buildPatch(fields());
  assert.deepEqual(patch.start, { dateTime: '2026-12-18T12:30:00.000Z', timeZone: 'America/Araguaina' });
  assert.deepEqual(patch.end, { dateTime: '2026-12-18T13:15:00.000Z', timeZone: 'America/Araguaina' });
  assert.deepEqual(Object.keys(patch).sort(), ['description', 'end', 'location', 'start', 'summary']);
});

test('evento de dia inteiro usa fim exclusivo da API e também converte período de vários dias', () => {
  assert.deepEqual(api.buildPatch(fields({ allDay: true, startDate: '2026-12-18', endDate: '2026-12-20' })), {
    summary: 'Consulta', location: 'Palmas', description: 'Levar exames',
    start: { date: '2026-12-18' }, end: { date: '2026-12-21' }
  });
});

test('converte horários atravessando meia-noite e valida ordem/datas estritas', () => {
  const patch = api.buildPatch(fields({ startTime: '23:30', endDate: '2026-12-19', endTime: '00:30' }));
  assert.ok(Date.parse(patch.end.dateTime) > Date.parse(patch.start.dateTime));
  assert.throws(() => api.buildPatch(fields({ endTime: '09:00' })), /depois do início/i);
  assert.throws(() => api.buildPatch(fields({ startDate: '2026-02-30' })), /datas/i);
  assert.throws(() => api.buildPatch(fields({ startTime: '25:00' })), /Horário inválido/i);
});

test('consulta etag atualizado e envia PATCH parcial condicionado ao mesmo etag', async () => {
  const calls = [];
  const latest = { etag: '"v1"', summary: 'Consulta', attendees: [{ email: 'guest@example.test' }], reminders: { useDefault: true }, conferenceData: { conferenceId: 'kept' } };
  const editor = api.createEditor({ getToken: async () => 'mock-edit-token', fetchImpl: async (url, init) => {
    calls.push({ url, init });
    return init.method === 'GET' ? ok(latest) : ok({ ...latest, ...JSON.parse(init.body), etag: '"v2"' });
  } });
  const result = await editor.updateOccurrence(baseEvent(), fields());
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[1].init.method, 'PATCH');
  assert.equal(calls[1].init.headers['If-Match'], '"v1"');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer mock-edit-token');
  assert.match(calls[1].url, /events\/occurrence-1$/);
  assert.deepEqual(Object.keys(JSON.parse(calls[1].init.body)).sort(), ['description', 'end', 'location', 'start', 'summary']);
  assert.equal('attendees' in JSON.parse(calls[1].init.body), false);
  assert.equal('reminders' in JSON.parse(calls[1].init.body), false);
  assert.equal(result.etag, '"v2"');
});

test('recusa antes do PATCH se etag mudou desde que o formulário foi aberto', async () => {
  let writes = 0;
  const editor = api.createEditor({ getToken: async () => 'mock', fetchImpl: async (_url, init) => {
    if (init.method === 'PATCH') writes++;
    return ok({ etag: '"v2"', summary: 'Alterado externamente' });
  } });
  await assert.rejects(editor.updateOccurrence(baseEvent(), fields()), error => error.code === 'EDIT_CONFLICT' && error.status === 412);
  assert.equal(writes, 0);
});

test('If-Match 412 é conflito seguro e permissões/401/403 não simulam sucesso', async t => {
  for (const [status, code] of [[412, 'EDIT_CONFLICT'], [401, 'AUTH_EXPIRED'], [403, 'NO_WRITE_PERMISSION']]) {
    await t.test(`status ${status}`, async () => {
      const editor = api.createEditor({ getToken: async () => 'mock', fetchImpl: async (_url, init) => init.method === 'GET' ? ok({ etag: '"v1"' }) : fail(status, 'denied') });
      await assert.rejects(editor.updateOccurrence(baseEvent(), fields()), error => error.status === status && error.code === code);
    });
  }
});

test('não modifica master de recorrência e opera apenas sobre id da ocorrência', async () => {
  let calls = 0;
  const editor = api.createEditor({ getToken: async () => 'mock', fetchImpl: async () => { calls++; return ok({ etag: '"v1"', recurrence: ['RRULE:FREQ=WEEKLY'] }); } });
  await assert.rejects(editor.updateOccurrence(baseEvent(), fields()), /série/i);
  assert.equal(calls, 1, 'somente GET, sem PATCH de série');

  const requestMethods = [];
  const single = api.createEditor({ getToken: async () => 'mock', fetchImpl: async (url, init) => {
    requestMethods.push(init.method);
    if (init.method === 'GET') return ok({ etag: '"v1"', recurringEventId: 'series-1', originalStartTime: { dateTime: '2026-12-18T12:30:00Z' } });
    assert.match(url, /events\/occurrence-1$/);
    return ok({ etag: '"v2"' });
  } });
  await single.updateOccurrence(baseEvent({ recurringEventId: 'series-1' }), fields());
  assert.deepEqual(requestMethods, ['GET', 'PATCH']);
});

test('rejeita token vazio antes de qualquer acesso à API', async () => {
  let calls = 0;
  const editor = api.createEditor({ getToken: async () => '', fetchImpl: async () => { calls++; return ok({}); } });
  await assert.rejects(editor.updateOccurrence(baseEvent(), fields()), /não concedeu/i);
  assert.equal(calls, 0);
});
