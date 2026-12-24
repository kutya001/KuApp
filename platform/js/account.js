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
const userLabel = u => u ? u.name || u.playerId : 'Гость';

function renderUser() {
  const u = KuCloud.user, name = userLabel(u);
  const av = `<span class="avatar${u ? '' : ' guest'}">${esc(u ? initials(name) : 'Г')}</span>`;
  $('side-user').innerHTML = `${av}<div><b>${esc(name)}</b><small>${u ? fmt(u.total_xp) + ' XP' + (isAdmin() ? ' · администратор' : '') : 'Войти по коду'}</small></div>`;
  $('top-user').className = 'avatar' + (u ? '' : ' guest');
  $('top-user').textContent = u ? initials(name) : 'Г';
  renderNav();
}

/* ── Окно входа ── */
let loginMode = 'code';
function setLoginMode(mode) {
  loginMode = mode;
  $('login').querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== mode; });
  $('login-mode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  $('login-err').textContent = '';
}
function openLogin() {
  setLoginMode('code');
  if (!KuCloud.configured) $('login-err').textContent = 'Сервер ещё не подключён: играть можно, вход появится после настройки Supabase.';
  if (!$('login').open) $('login').showModal();
  $('login-code').focus();
}
$('login-mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLoginMode(b.dataset.mode); });
$('login').addEventListener('click', e => { if (e.target === $('login') || e.target.closest('[data-close]')) $('login').close(); });
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('login-err'), btn = $('btn-login');
  const code = $(loginMode === 'code' ? 'login-code' : 'login-link').value.trim();
  err.textContent = '';
  if (!code) { err.textContent = loginMode === 'code' ? 'Введите код доступа' : 'Введите код переноса'; return; }
  btn.disabled = true; btn.textContent = 'Входим…';
  try {
    const u = loginMode === 'code' ? await KuCloud.login(code, $('login-name').value.trim()) : await KuCloud.linkLogin(code);
    $('login-code').value = $('login-link').value = '';
    $('login').close();
    toast(`Добро пожаловать, ${userLabel(u)}!`, 'ok');
    go(page);
    Saves.sync();
  } catch (x) {
    err.textContent = x.message;
    if (x.code === 'OTHER_DEVICE') { setLoginMode('link'); err.textContent = x.message; }
  } finally { btn.disabled = false; btn.textContent = 'Войти'; }
});

async function doLogout() {
  if (!await ask({ title: 'Выйти?', text: 'Сохранения останутся на этом устройстве. Чтобы вернуться, понадобится код доступа.', ok: 'Выйти' })) return;
  await Saves.push();
  await KuCloud.logout();
  toast('Вы вышли. Можно играть как гость.', 'ok');
  go('apps');
}
async function showLinkCode() {
  try {
    const { code } = await KuCloud.rpc('create_link_code');
    $('link-code').innerHTML = `<div class="link-code">${esc(code.slice(0, 4) + '-' + code.slice(4))}</div><p class="muted small">Введите его на новом устройстве: «Войти» → «С другого устройства». Код действует 10 минут и срабатывает один раз.</p>`;
  } catch (e) { toast(e.message, 'err'); }
}
KuCloud.onUser(() => { renderUser(); if (page === 'settings' && settTab === 'general') renderSettings(); });
