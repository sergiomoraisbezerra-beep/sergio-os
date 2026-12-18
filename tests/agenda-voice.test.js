'use strict';
process.env.TZ = 'America/Araguaina';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const voice = require('../agenda-voice.js');
const now = new Date('2026-12-18T12:00:00-03:00');

test('usa o dia local do dispositivo ao atravessar a meia-noite em outro fuso', () => {
  const script = `const voice=require('./agenda-voice.js'); const now=new Date('2026-12-19T02:30:00Z'); console.log(JSON.stringify({zone:voice.TIME_ZONE,today:voice.todayISO(now),tomorrow:voice.parse('consulta amanhã às 09h até 10h',now).fields.startDate,aragaina:voice.todayISO(now,'America/Araguaina')}));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', script], {
    cwd: require('node:path').resolve(__dirname, '..'),
    env: { ...process.env, TZ: 'Pacific/Kiritimati' }, encoding: 'utf8'
  }));
  assert.equal(result.zone, 'Pacific/Kiritimati');
  assert.equal(result.today, '2026-12-19');
  assert.equal(result.tomorrow, '2026-12-20');
  assert.equal(result.aragaina, '2026-12-18');
});

test('interpreta fala comum em pt-BR preservando título, data e horários', () => {
  const result = voice.parse('Marcar uma reunião amanhã das 14h às 15h', now);
  assert.equal(result.ok, true);
  assert.deepEqual(result.fields, {
    title: 'reunião', startDate: '2026-12-19', endDate: '2026-12-19', allDay: false,
    startTime: '14:00', endTime: '15:00', location: '', description: '', category: 'Pessoal'
  });
});

test('reconhece horas por extenso e faixa de horas sem h', () => {
  const nine = voice.parse('Reunião de trabalho amanhã às 9 horas', now);
  assert.equal(nine.fields.title, 'Reunião de trabalho');
  assert.equal(nine.fields.startDate, '2026-12-19');
  assert.equal(nine.fields.startTime, '09:00');

  const fourteen = voice.parse('Reunião de trabalho amanhã às 14 horas', now);
  assert.equal(fourteen.fields.title, 'Reunião de trabalho');
  assert.equal(fourteen.fields.startTime, '14:00');

  const range = voice.parse('Consulta amanhã das 14 às 15', now);
  assert.equal(range.fields.title, 'Consulta');
  assert.equal(range.fields.startTime, '14:00');
  assert.equal(range.fields.endTime, '15:00');
});

test('interpreta hoje, depois de amanhã, dia da semana e data por extenso', () => {
  assert.equal(voice.parse('consulta hoje às 09h até 10h', now).fields.startDate, '2026-12-18');
  assert.equal(voice.parse('consulta depois de amanhã às 09h até 10h', now).fields.startDate, '2026-12-20');
  assert.equal(voice.parse('reunião sexta-feira às 14h às 15h', now).fields.startDate, '2026-12-18');
  assert.equal(voice.parse('consulta dia 20 de dezembro de 2026 das 09h às 10h', now).fields.startDate, '2026-12-20');
});

test('data explícita sem ano usa o ano atual, mas data já passada pede ano', () => {
  assert.equal(voice.parse('consulta 20/12 às 09h até 10h', now).fields.startDate, '2026-12-20');
  const past = voice.parse('consulta 17/12 às 09h até 10h', now);
  assert.match(past.error, /informe também o ano/i);
});

test('rejeita datas impossíveis e não confunde os números da data com horários', () => {
  assert.match(voice.parse('consulta 31/02/2026 às 09h até 10h', now).error, /não existe/i);
  const result = voice.parse('consulta 20/12/2026', now);
  assert.equal(result.fields.startTime, '');
  assert.equal(result.fields.endTime, '');
  assert.deepEqual(result.missing.map(x => x.field), ['startTime', 'endTime']);
});

test('pede apenas dados faltantes e não inventa duração ou título', () => {
  const result = voice.parse('amanhã às 14h', now);
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing.map(x => x.field), ['title', 'endTime']);
  assert.equal(result.fields.endTime, '');
});

test('valida a ordem dos horários e aceita dia inteiro sem horários', () => {
  const invalid = voice.validateFields({ title: 'Consulta', startDate: '2026-12-18', endDate: '2026-12-18', startTime: '10:00', endTime: '09:00' });
  assert.match(invalid.error, /posterior/i);
  const allDay = voice.parse('viagem dia todo dia 20/12/2026', now);
  assert.equal(allDay.ok, true);
  assert.equal(allDay.fields.allDay, true);
  assert.equal(allDay.fields.startTime, '');
});

test('rejeita data final anterior e período com mais de uma data sem adivinhar', () => {
  const invalid = voice.validateFields({ title: 'Consulta', startDate: '2026-12-20', endDate: '2026-12-19', allDay: true });
  assert.match(invalid.error, /final não pode ser anterior/i);
  assert.match(voice.parse('viagem de 20/12/2026 a 22/12/2026', now).error, /mais de uma data/i);
});

test('não reconhece horas impossíveis no validador', () => {
  assert.equal(voice.validTime('24:00'), false);
  assert.equal(voice.validTime('09:60'), false);
  assert.equal(voice.validTime('09:30'), true);
});
