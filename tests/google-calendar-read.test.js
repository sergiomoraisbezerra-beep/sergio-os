'use strict';
process.env.TZ = 'America/Araguaina';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../google-calendar-read.js');

const ok = body => ({ ok: true, status: 200, json: async () => body });
const fail = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
const allDay = (id, start, exclusiveEnd, summary = id) => ({ id, summary, start: { date: start }, end: { date: exclusiveEnd } });
const timed = (id, start, end, summary = id) => ({ id, summary, start: { dateTime: start }, end: { dateTime: end } });

test('calcula limites visíveis mês, semana, dia e lista', () => {
  assert.deepEqual(api.visibleRange('2024-06-15', 'month'), { start: '2024-05-27', end: '2024-07-08' });
  assert.deepEqual(api.visibleRange('2026-12-18', 'week'), { start: '2026-12-14', end: '2026-12-21' });
  assert.deepEqual(api.visibleRange('2024-02-29', 'day'), { start: '2024-02-29', end: '2024-03-01' });
  assert.deepEqual(api.visibleRange('2026-12-18', 'list'), { start: '2026-12-01', end: '2027-01-01' });
});

test('lê páginas da agenda principal e normaliza eventos de dia inteiro e horários', async () => {
  const calls = [];
  const pages = [
    { items: [allDay('dia-inteiro', '2026-12-18', '2026-12-20', 'Feriado'), timed('reuniao', '2026-12-18T09:15:00-03:00', '2026-12-18T10:45:00-03:00', 'Reunião')], nextPageToken: 'p2' },
    { items: [timed('vira-dia', '2026-12-18T23:00:00-03:00', '2026-12-19T00:00:00-03:00', 'Até meia-noite')] }
  ];
  const reader = api.createReader({ fetchImpl: async (url, init) => { calls.push({ url, init }); return ok(pages.shift()); } });
  reader.connect('mock-token', 3600);
  const events = await reader.load({ start: '2026-12-18', end: '2026-12-19' });
  assert.equal(calls.length, 2);
  for (const { url, init } of calls) {
    assert.match(url, /\/calendars\/primary\/events\?/);
    assert.equal(init.method, 'GET');
    assert.equal(init.headers.Authorization, 'Bearer mock-token');
    const q = new URL(url).searchParams;
    assert.equal(q.get('singleEvents'), 'true');
    assert.equal(q.get('maxResults'), '2500');
    assert.equal(q.get('timeMin'), api.localMidnightIso('2026-12-18'));
    assert.equal(q.get('timeMax'), api.localMidnightIso('2026-12-19'));
  }
  assert.equal(new URL(calls[1].url).searchParams.get('pageToken'), 'p2');
  const [day, meeting, midnight] = events;
  assert.deepEqual([day.source, day.readOnly, day.category, day.startDate, day.endDate, day.allDay], ['google', false, 'Google', '2026-12-18', '2026-12-19', true]);
  assert.deepEqual([meeting.startTime, meeting.endTime, meeting.startDate, meeting.endDate], ['09:15', '10:45', '2026-12-18', '2026-12-18']);
  assert.deepEqual([midnight.startDate, midnight.endDate], ['2026-12-18', '2026-12-18']);
  assert.equal(midnight.formEndDate, '2026-12-19', 'edição deve usar a data local real do fim exclusivo');
  assert.equal(api.matchesEvent(day, 'Google agenda'), true);
  assert.equal(api.matchesEvent(meeting, 'reunião'), true);
  assert.equal(api.matchesEvent(meeting, 'ausente'), false);
});

test('separa o último dia visível da data final do formulário em fins à meia-noite', () => {
  const overnight = api.toEvent(timed('overnight', '2026-12-18T23:00:00-03:00', '2026-12-19T00:00:00-03:00'));
  assert.deepEqual([overnight.startDate, overnight.endDate, overnight.formEndDate, overnight.startTime, overnight.endTime],
    ['2026-12-18', '2026-12-18', '2026-12-19', '23:00', '00:00']);

  const multiday = api.toEvent(timed('multiday', '2026-12-18T23:00:00-03:00', '2026-12-21T00:00:00-03:00'));
  assert.deepEqual([multiday.startDate, multiday.endDate, multiday.formEndDate, multiday.startTime, multiday.endTime],
    ['2026-12-18', '2026-12-20', '2026-12-21', '23:00', '00:00']);
  assert.equal(api.toEvent(allDay('all-day', '2026-12-18', '2026-12-20')).formEndDate, '', 'dia inteiro mantém o fim exibido/inclusivo');

  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /isGoogle && !e\.allDay \? e\.formEndDate/);
});

test('busca novo intervalo em vez de reutilizar cache de outro período', async () => {
  const calls = [];
  const reader = api.createReader({ fetchImpl: async url => { calls.push(new URL(url)); return ok({ items: [allDay(`ev-${calls.length}`, '2026-12-01', '2026-12-02')] }); } });
  reader.connect('mock-only');
  await reader.load(api.visibleRange('2026-12-18', 'day'));
  await reader.load(api.visibleRange('2026-12-19', 'day'));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get('timeMin'), api.localMidnightIso('2026-12-18'));
  assert.equal(calls[1].searchParams.get('timeMin'), api.localMidnightIso('2026-12-19'));
  assert.equal(reader.events[0].id, 'google:ev-2');
});

test('expiração invalida sessão, eventos em memória e intervalo carregado', async () => {
  const reader = api.createReader({ fetchImpl: async () => ok({ items: [allDay('cached', '2026-12-18', '2026-12-19')] }) });
  const realNow = Date.now;
  const start = realNow();
  Date.now = () => start;
  try {
    reader.connect('mock-token', 3600);
    await reader.load({ start: '2026-12-18', end: '2026-12-19' });
    assert.equal(reader.events.length, 1);
    assert.equal(reader.rangeKey, '2026-12-18/2026-12-19');

    Date.now = () => start + 3600 * 1000;
    assert.deepEqual(reader.events, [], 'event getter deve expurgar cache ao expirar o token');
    assert.equal(reader.connected, true, 'continua reconhecida como sessão expirada, não desconectada');
    assert.equal(reader.expired, true);
    assert.equal(reader.authorized, false);
    assert.equal(reader.rangeKey, '');
    assert.equal(reader.loading, false);
    assert.match(reader.error, /autorização expirou/i);
    await assert.rejects(reader.load({ start: '2026-12-18', end: '2026-12-19' }), /autorização expirou/i);
  } finally {
    Date.now = realNow;
  }
});

test('resposta 401 invalida sessão e descarta eventos previamente carregados', async () => {
  let calls = 0;
  const reader = api.createReader({ fetchImpl: async () => {
    calls += 1;
    return calls === 1 ? ok({ items: [allDay('cached', '2026-12-18', '2026-12-19')] }) : fail(401, 'Token expirado no mock');
  } });
  reader.connect('mock-token');
  const range = { start: '2026-12-18', end: '2026-12-19' };
  await reader.load(range);
  assert.equal(reader.events.length, 1);

  await assert.rejects(reader.load(range, true), /Token expirado no mock/);
  assert.equal(reader.connected, true, '401 indica expiração, não desconexão voluntária');
  assert.equal(reader.expired, true);
  assert.equal(reader.authorized, false);
  assert.deepEqual(reader.events, []);
  assert.equal(reader.rangeKey, '');
  assert.equal(reader.loading, false);
  assert.match(reader.error, /Token expirado no mock/);
});

test('403 de permissão mantém a sessão ativa e informa erro sem chamar de expiração', async () => {
  const reader = api.createReader({ fetchImpl: async () => fail(403, 'Permissão negada') });
  reader.connect('mock-token');
  await assert.rejects(reader.load({ start: '2026-12-18', end: '2026-12-19' }), /Permissão negada/);
  assert.equal(reader.connected, true);
  assert.equal(reader.authorized, true);
  assert.equal(reader.expired, false);
  assert.match(reader.error, /Permissão negada/);
});

test('erro da API é exposto e desconectar elimina token e eventos em memória', async () => {
  const reader = api.createReader({ fetchImpl: async () => fail(403, 'Permissão negada no mock') });
  reader.connect('mock-token');
  await assert.rejects(reader.load({ start: '2026-12-18', end: '2026-12-19' }), /Permissão negada no mock/);
  assert.match(reader.error, /Permissão negada no mock/);
  assert.equal(reader.connected, true);
  reader.disconnect(token => assert.equal(token, 'mock-token'));
  assert.equal(reader.connected, false);
  assert.equal(reader.authorized, false);
  assert.deepEqual(reader.events, []);
  assert.equal(reader.error, '');
  assert.equal(reader.expired, false);
});

test('reload inicia desconectado pois token de acesso não é persistido', () => {
  const priorTab = api.createReader();
  priorTab.connect('mock-only-token');
  const afterReload = api.createReader();
  assert.equal(afterReload.connected, false);
  assert.equal(afterReload.authorized, false);
});

test('desconectar aborta a requisição em voo e não repopula a sessão', async () => {
  let requestSignal;
  const reader = api.createReader({ fetchImpl: (_url, init) => new Promise((resolve, reject) => {
    requestSignal = init.signal;
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }) });
  reader.connect('mock-token');
  const pending = reader.load({ start: '2026-12-18', end: '2026-12-19' });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(requestSignal);
  reader.disconnect();
  await assert.rejects(pending, /aborted/);
  assert.equal(reader.connected, false);
  assert.deepEqual(reader.events, []);
  assert.equal(reader.loading, false);
});

test('desconectar durante response.json interrompe paginação mesmo após reconectar', async () => {
  let finishJson;
  let calls = 0;
  const reader = api.createReader({ fetchImpl: async () => {
    calls += 1;
    return { ok: true, status: 200, json: () => new Promise(resolve => { finishJson = resolve; }) };
  } });
  reader.connect('old-mock-token');
  const pending = reader.load({ start: '2026-12-18', end: '2026-12-19' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof finishJson, 'function');

  reader.disconnect();
  reader.connect('new-mock-token');
  finishJson({ items: [allDay('stale', '2026-12-18', '2026-12-19')], nextPageToken: 'stale-page' });

  await assert.rejects(pending, error => error.name === 'AbortError');
  assert.equal(calls, 1, 'não deve pedir a próxima página da sessão antiga');
  assert.deepEqual(reader.events, []);
  assert.equal(reader.connected, true);
  assert.equal(reader.loading, false);
});

test('aba conecta a leitura e oferece edição Google com autorização incremental', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /data-act="agendaGoogleConnect">Conectar Google/);
  assert.match(html, /Google · editar/);
  assert.match(html, /class="ag-event google/);
  assert.match(html, /SergioGoogleCalendarEdit\.WRITE_SCOPE/);
  const editor = fs.readFileSync(path.join(__dirname, '..', 'google-calendar-edit.js'), 'utf8');
  assert.match(editor, /If-Match/);
  assert.match(html, /a cada minuto enquanto a Agenda está visível/);
  assert.match(html, /data-act="agendaGoogleRefresh"/);
  assert.match(html, /agendaGoogleReader\.scope/);
  assert.doesNotMatch(html.slice(html.indexOf('async function gToken'), html.indexOf('async function gApi')), /requestAccessToken\(\).*?interactive/s);
  assert.doesNotMatch(html.slice(html.indexOf('async function agendaGoogleRequestToken'), html.indexOf('async function agendaGoogleRequestWriteToken')), /prompt:\s*'consent'/);
  assert.equal(api.READONLY_SCOPE, 'https://www.googleapis.com/auth/calendar.events.readonly');
});
