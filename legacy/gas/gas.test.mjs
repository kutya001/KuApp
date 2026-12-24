/* Прежний сервер на Google Apps Script: вход, права, журнал. Запуск: node --test legacy/gas/ */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackend } from './gas-mock.mjs';

const ADMIN = 'admin-code-7731', PLAYER = 'player-code-52';
const make = (extra = {}) => createBackend({
  props: { ADMIN_CODE: ADMIN, PLAYER_CODE: PLAYER, ...extra.props },
  sheets: { dict_words: [['category', 'langFrom', 'wordFrom', 'langTo', 'wordTo', 'transcription'], ['food', 'ru', 'Хлеб', 'en', 'Bread', '']], ...extra.sheets },
});
const login = (b, code, playerId) => b.call('loginCode', { code, playerId });
const token = (b, code) => login(b, code).data.token;

test('вход: роли по кодам, неверный код отклоняется', () => {
  const b = make();
  assert.equal(login(b, ADMIN).data.role, 'admin');
  assert.equal(login(b, PLAYER).data.role, 'player');
  assert.equal(login(b, 'мимо').code, 'BAD_CODE');
});

test('прежний публичный код администратора и незаданные коды не пускают', () => {
  assert.equal(login(make({ props: { ADMIN_CODE: '123321' } }), '123321').ok, false);
  const b = make({ props: { ADMIN_CODE: '', PLAYER_CODE: '' } });
  assert.equal(login(b, '123321').ok, false);
  assert.equal(login(b, '112233').ok, false);
  assert.equal(b.props.ADMIN_CODE, '');
});

test('перебор кода: после 20 ошибок вход закрыт на 10 минут даже с верным кодом', () => {
  const b = make();
  for (let i = 0; i < 20; i++) assert.equal(login(b, 'x' + i).code, 'BAD_CODE');
  assert.equal(login(b, ADMIN).code, 'TOO_MANY');
  assert.equal(login(b, ADMIN, 'P-ZZZZZZ').code, 'TOO_MANY', 'выдуманный ID лимит не обходит');
  b.tick(601e3);
  assert.equal(login(b, ADMIN).ok, true);
});

test('перебор кода чужим не закрывает вход игроку с известным ID; у него свой лимит', () => {
  const b = make();
  const id = login(b, PLAYER).data.playerId;
  for (let i = 0; i < 25; i++) login(b, 'x' + i);
  assert.equal(login(b, PLAYER, id).ok, true);
  for (let i = 0; i < 5; i++) assert.equal(login(b, 'x' + i, id).code, 'BAD_CODE');
  assert.equal(login(b, PLAYER, id).code, 'TOO_MANY');
});

test('ID администратора нельзя занять по коду игрока', () => {
  const b = make();
  const id = login(b, ADMIN).data.playerId;
  assert.equal(login(b, PLAYER, id).code, 'ADMIN_ID');
  assert.equal(b.sheet('sys_Users')[1][3], 'admin', 'роль не понижена');
  assert.equal(login(b, ADMIN, id).data.role, 'admin');
});

test('гость не пишет в листы приложений, игрок пишет', () => {
  const b = make(), row = [['food', 'ru', 'Сыр', 'en', 'Cheese', '']];
  assert.equal(b.call('append', { range: 'dict_words!A:F', values: row }).code, 'AUTH_REQUIRED');
  assert.equal(b.call('update', { range: 'dict_words!A2:F2', values: row }).code, 'AUTH_REQUIRED');
  assert.equal(b.call('batchValues', { data: [{ range: 'dict_words!A2:F2', values: row }] }).code, 'AUTH_REQUIRED');
  assert.equal(b.call('read', { range: 'dict_words!A2:F' }).data.values[0][2], 'Хлеб', 'читать может');
  const t = token(b, PLAYER);
  assert.equal(b.call('append', { range: 'dict_words!A:F', values: row }, t).ok, true);
  assert.equal(b.sheet('dict_words').length, 3);
});

test('системные листы закрыты от игрока, в том числе через «лист!другой лист!A1»', () => {
  const b = make(), t = token(b, PLAYER);
  for (const range of ['sys_Users!A1:H', 'SYS_users!A1:H', 'sys_Scores!A1:E']) assert.equal(b.call('read', { range }, t).code, 'FORBIDDEN', range);
  assert.equal(b.call('update', { range: 'sys_Users!D2', values: 'admin' }, t).code, 'FORBIDDEN');
  assert.equal(b.call('batchValues', { data: [{ range: 'dict_words!A2', values: [['x']] }, { range: 'sys_Users!D2', values: [['admin']] }] }, t).code, 'FORBIDDEN');
  for (const range of ['dict_words!sys_Users!D2', 'dict_words!', 'dict_words!:', "dict_words!A1,B2"]) {
    assert.match(b.call('update', { range, values: 'admin' }, t).error, /Некорректный диапазон/, range);
  }
  for (const a of ['addSheets', 'deleteSheet', 'deleteRows']) assert.equal(b.call(a, {}, t).code, 'FORBIDDEN', a);
  assert.match(b.call('чтоугодно', {}, t).error, /Неизвестное действие/);
});

test('администратор: полный доступ', () => {
  const b = make(), t = token(b, ADMIN);
  assert.equal(b.call('read', { range: 'sys_Users!A2:H' }, t).data.values.length, 1);
  assert.equal(b.call('read', { range: 'sys_Logs!A2:E' }, t).data.values[0][3], 'login');
  assert.equal(b.call('addSheets', { titles: ['demo_x'] }, t).ok, true);
});

test('журнал для гостя: только сессии, без подробностей, ID и IP', () => {
  const T = '2026-01-01T00:00:00.000Z';
  const b = make({ sheets: { sys_Logs: [['Timestamp', 'Email', 'AppID', 'EventType', 'Details'],
    [T, 'Гость (1.2.3.4, Бишкек)', 'snake', 'session', '60'], [T, 'P-ABCDEF', 'snake', 'session', '30'],
    [T, 'P-ABCDEF', 'platform', 'login', 'роль: admin']] } });
  for (const range of ['sys_Logs!A2:E5000', 'sys_Logs!B2:B', 'sys_logs!E2:E', 'sys_Logs']) {
    const r = b.call('read', { range }), s = JSON.stringify(r);
    assert.equal(r.data.values.length, 2, range);
    assert.doesNotMatch(s, /1\.2\.3\.4|P-ABCDEF|роль/, range);
  }
  const me = login(b, PLAYER).data;
  b.call('append', { range: 'sys_Logs!A:E', values: [['', 'подделка', 'snake', 'session', '15']] }, me.token);
  const rows = b.call('read', { range: 'sys_Logs!A2:E' }, me.token).data.values;
  assert.equal(rows.at(-1)[1], me.login, 'своя строка узнаётся, автора ставит сервер');
  assert.equal(b.run('cleanupLogs'), 1);
  assert.doesNotMatch(JSON.stringify(b.sheet('sys_Logs')), /1\.2\.3\.4/);
});

test('запись гостя в журнал приводится к безопасному виду и ограничена', () => {
  const b = make();
  const add = v => b.call('append', { range: 'sys_Logs!A:E', values: [v] });
  add(['1999', 'P-ABCDEF', 'snake', 'login', 'x'.repeat(1000)]);
  add(['', 'Гость ABC234', 'snake', 'session', '=1+1']);
  const [, r1, r2] = b.sheet('sys_Logs');
  assert.equal(r1[1], 'Гость'); assert.equal(r1[3], 'app_login'); assert.equal(r1[4].length, 300); assert.doesNotMatch(r1[0], /^1999/);
  assert.equal(r2[1], 'Гость ABC234'); assert.equal(r2[4], '0');
  for (let i = 0; i < 300; i++) add(['', 'Гость', 'snake', 'session', '10']);
  assert.equal(b.sheet('sys_Logs').length, 201);
});

test('XP: начисляется своей строке; отрицательное и огромное отклоняются; гость не может', () => {
  const b = make(), t = token(b, PLAYER);
  assert.equal(b.call('addXP', { appId: 'snake', rawScore: 5, xp: 10 }, t).data.total_xp, 10);
  assert.equal(b.call('addXP', { appId: 'snake', rawScore: 5, xp: -10 }, t).ok, false);
  assert.equal(b.call('addXP', { appId: 'snake', rawScore: 5, xp: 1e9 }, t).ok, false);
  assert.equal(b.call('addXP', { appId: 'snake', rawScore: 5, xp: 10 }).code, 'AUTH_REQUIRED');
});

test('просроченный и чужой токен', () => {
  const b = make(), t = token(b, PLAYER);
  b.tick(6 * 3600e3 + 1000);
  assert.equal(b.call('me', {}, t).code, 'AUTH_EXPIRED');
  assert.equal(b.call('me', {}, 'a'.repeat(64)).code, 'AUTH_EXPIRED');
});

test('сетевая комната: создать, войти, ходить по очереди', () => {
  const b = make(), t1 = token(b, PLAYER), t2 = token(b, PLAYER);
  assert.equal(b.call('roomCreate', { game: 'tictac', state: 0 }).code, 'AUTH_REQUIRED');
  const r = b.call('roomCreate', { game: 'tictac', player: 'А', state: { n: 0 } }, t1).data;
  assert.equal(b.call('roomList', { game: 'tictac' }).data.rooms.length, 1);
  const j = b.call('roomJoin', { id: r.id, player: 'Б' }, t2).data;
  assert.match(b.call('roomMove', { id: r.id, token: j.token, ver: j.ver, state: { n: 1 }, turn: 0 }).error, /не ваш ход/);
  assert.equal(b.call('roomMove', { id: r.id, token: r.token, ver: j.ver, state: { n: 1 }, turn: 1 }).data.state.n, 1);
  assert.equal(b.call('roomLeave', { id: r.id, token: j.token }).data.status, 'closed');
});
