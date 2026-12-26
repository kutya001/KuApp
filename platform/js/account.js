'use strict';
/* Вход, профиль, гость */
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let guestIdMem = '';
/** Гость в журнале — «Гость XXXXXX» со случайным идентификатором устройства. IP и город не запрашиваются. */
function guestName() {
  let id = store.get(LS.guest) || guestIdMem;
  if (!/^[A-Z2-9]{6}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ID_CHARS[b % 32]).join('');
    guestIdMem = id; store.set(LS.guest, id);
  }
  return 'Гость ' + id;
}
const guestXP = () => Object.values(store.json(LS.guestScores, {})).reduce((s, x) => s + (x.xp || 0), 0);
function saveGuestScore(appId, raw, xp) {
  const d = store.json(LS.guestScores, {}), prev = d[appId] || { score: 0, xp: 0 };
  d[appId] = { score: Math.max(prev.score, raw), xp: (prev.xp || 0) + (xp || 0), ts: raw > prev.score ? Date.now() : prev.ts };
  store.set(LS.guestScores, JSON.stringify(d));
}
const userLabel = u => u ? u.name || u.login : 'Гость';

function renderUser() {
  const u = KuCloud.user, name = userLabel(u);
  const av = `<span class="avatar${u ? '' : ' guest'}">${esc(u ? initials(name) : 'Г')}</span>`;
  $('side-user').innerHTML = `${av}<div><b>${esc(name)}</b><small>${u ? fmt(u.total_xp) + ' XP' + (isAdmin() ? ' · администратор' : '') : 'Войти или создать аккаунт'}</small></div>`;
  $('top-user').className = 'avatar' + (u ? '' : ' guest');
  $('top-user').textContent = u ? initials(name) : 'Г';
  renderNav();
}

/* ── Окно входа и регистрации ── */
let loginMode = 'login';
function setLoginMode(mode) {
  loginMode = mode;
  const reg = mode === 'register';
  $('login').querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== mode; });
  $('login-mode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  $('login-title').textContent = reg ? 'Регистрация' : 'Вход';
  $('btn-login').textContent = reg ? 'Создать аккаунт' : 'Войти';
  $('login-pass').autocomplete = reg ? 'new-password' : 'current-password';      // менеджер паролей предложит сохранить новый
  $('login-err').textContent = '';
}
function openLogin(mode) {
  setLoginMode(mode === 'register' ? 'register' : 'login');
  if (!KuCloud.configured) $('login-err').textContent = 'Сервер ещё не подключён: играть можно, вход появится позже.';
  if (!$('login').open) $('login').showModal();
  $('login-name').focus(); KuTelegram.hint();
}
$('login-forgot').addEventListener('click', () => KuTelegram.forgot($('login-name').value.trim()));
$('login-mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLoginMode(b.dataset.mode); });
$('login').addEventListener('click', e => { if (e.target === $('login') || e.target.closest('[data-close]')) $('login').close(); });
$('login-eye').addEventListener('click', () => {
  const show = $('login-pass').type === 'password';
  $('login-pass').type = show ? 'text' : 'password'; $('login-eye').setAttribute('aria-pressed', show);
});
/** Ошибка, которую видно до отправки; пустая строка — всё в порядке. */
function loginProblem(login, pass, nick) {
  if (!login) return 'Введите логин';
  if (!pass) return 'Введите пароль';
  if (loginMode !== 'register') return '';
  if (!/^[a-z0-9]([a-z0-9_-]{1,18})[a-z0-9]$/i.test(login)) return 'Логин — от 3 до 20 знаков: латинские буквы, цифры, дефис и подчёркивание';
  if (nick.length < 2) return 'Введите имя, хотя бы 2 знака';
  if (pass.length < 8) return 'Пароль — не короче 8 знаков';
  return '';
}
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('login-err'), btn = $('btn-login'), reg = loginMode === 'register', label = btn.textContent;
  const login = $('login-name').value.trim(), pass = $('login-pass').value, nick = $('login-nick').value.trim();
  err.textContent = loginProblem(login, pass, nick);
  if (err.textContent) return;
  btn.disabled = true; btn.textContent = reg ? 'Создаём…' : 'Входим…';
  try {
    if (reg) KuTelegram.newcomer = true;                        // шаг привязки скажет «Логин ваш», а не «теперь вход вместе с Telegram»
    const u = reg ? await KuCloud.register(login, pass, nick) : await KuCloud.login(login, pass);
    $('login-pass').value = ''; $('login-pass').type = 'password'; $('login-eye').setAttribute('aria-pressed', 'false');
    $('login').close();
    toast(reg ? `Аккаунт создан. Привет, ${userLabel(u)}!` : `С возвращением, ${userLabel(u)}!`, 'ok');
    go(page);
    Saves.sync();
  } catch (x) { err.textContent = x.message; }
  finally { btn.disabled = false; btn.textContent = label; }
});

async function doLogout() {
  if (!await ask({ title: 'Выйти?', text: 'Сохранения останутся на этом устройстве. Чтобы вернуться, понадобятся логин и пароль.', ok: 'Выйти' })) return;
  await Saves.push();
  await KuCloud.logout();
  toast('Вы вышли. Можно играть как гость.', 'ok');
  go('home');
}
async function editName() {
  const v = await ask({ title: 'Ваше имя', label: 'Его видят другие игроки, от 2 до 24 знаков', input: KuCloud.user.name, ok: 'Сохранить', max: 24 });
  if (!v || v === KuCloud.user.name) return;
  try { await KuCloud.rename(v); toast('Имя изменено', 'ok'); } catch (e) { toast(e.message, 'err'); }
}
$('pass-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('pass-err'), btn = $('btn-pass'), next = $('pass-new').value;
  err.textContent = next.length < 8 ? 'Новый пароль — не короче 8 знаков' : '';
  if (err.textContent) return;
  btn.disabled = true;
  try { await KuCloud.changePassword($('pass-old').value, next); $('pass').close(); toast('Пароль изменён. На других устройствах нужно войти заново.', 'ok'); }
  catch (x) { err.textContent = x.message; }
  finally { btn.disabled = false; }
});
$('pass').addEventListener('click', e => { if (e.target === $('pass') || e.target.closest('[data-close]')) $('pass').close(); });
$('pass').addEventListener('close', () => { $('pass-form').reset(); $('pass-err').textContent = ''; });
function openPassword() { $('pass-login').value = KuCloud.user.login || ''; $('pass').showModal(); $('pass-old').focus(); }
async function removeAccount() {
  const v = await ask({ title: 'Удалить аккаунт навсегда?', text: 'Исчезнут очки, победы, сохранения в облаке и миры КуКрафта в облаке. Прогресс на этом устройстве останется.', label: 'Для подтверждения введите свой логин', input: '', ok: 'Удалить', danger: true, max: 20 });
  if (!v) return;
  try { await KuCloud.deleteAccount(v); toast('Аккаунт удалён', 'ok'); go('home'); } catch (e) { toast(e.message, 'err'); }
}
KuCloud.onUser(() => { renderUser(); if (PAGES[page].admin && !isAdmin()) go('home'); if (page === 'settings' && settTab === 'general') renderSettings(); });
