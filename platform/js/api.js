'use strict';
/* PlatformAPI — то, что доступно приложению через window.parent.PlatformAPI.
 * Данные приложений (словарь, маркет, комнаты) идут через KuCloud напрямую: shared/js/cloud.js. */
let guestHintShown = false;
window.PlatformAPI = {
  user: {
    getProfile: () => KuCloud.user ? { ...KuCloud.user, isGuest: false } : { login: 'Гость', playerId: '', name: '', role: 'guest', total_xp: guestXP(), isGuest: true },
    isAdmin: () => isAdmin(),
    isGuest: () => !KuCloud.user,
    getRole: () => KuCloud.user?.role || 'guest'
  },
  gameplay: {
    /** Партия закончилась: result — win | loss | draw | done; score — счёт; lower — меньше лучше; mode — уровень.
     *  Опыт считает сервер. Партии по сети сюда не сообщают: их засчитывает sess.result(). */
    finish: async (appId, { result = 'done', score = null, lower = false, mode = '', key = crypto.randomUUID() } = {}) => {
      if (!KuCloud.user) return null;
      try {
        const r = await KuCloud.rpc('game_finish', { p_app: appId, p_key: key, p_result: result, p_score: score, p_lower: lower, p_mode: String(mode) });
        KuCloud.patchUser({ total_xp: r.total_xp, rated_xp: r.rated_xp });
        return r;
      } catch { return null; }
    },
    submitScore: async (appId, rawScore, xp) => {
      if (!KuCloud.user) {
        saveGuestScore(appId, rawScore, xp);
        logEvent(appId, 'guest_score', `Score: ${rawScore}, XP: ${xp}`);
        // подсказка про вход — один раз за запуск, чтобы не мешать в быстрых играх
        if (!guestHintShown) { guestHintShown = true; toast(`Результат: ${rawScore}. Войдите в аккаунт, чтобы попасть в общий рейтинг.`); }
        return;
      }
      try {
        const res = await KuCloud.rpc('submit_score', { p_app_id: appId, p_raw_score: Number(rawScore) || 0, p_xp: Number(xp) || 0 });
        KuCloud.patchUser({ total_xp: res.total_xp });
        toast(`Очки сохранены: ${rawScore} (+${xp} XP)`, 'ok');
      } catch (e) { toast('Не удалось сохранить очки: ' + e.message, 'err'); }
    }
  },
  system: {
    logSession: (appId, sec) => logEvent(appId, 'session', String(sec)),
    log: (appId, type, details) => logEvent(appId, type, details),
    /** Сохранены ли записи приложения в облаке: { state: off | guest | busy | ok | offline | wait | error, text }. Об изменении сообщает событие окна ku-cloud. */
    cloud: () => !KuCloud.configured ? { state: 'off', text: '' } : !KuCloud.user ? { state: 'guest', text: '' } : { state: Saves.state, text: Saves.status },
    /** Приложение записало данные — отправить в облако сразу, не дожидаясь закрытия. */
    saved: () => Saves.soon(),
    /** Забрать свежее из облака прямо сейчас. Открытому приложению данные меняются, только если оно умеет перечитать их: window.kuSaves(). */
    pull: () => Saves.sync(),
    /** Для приложений со своим хранилищем — что показать игроку: saved | device | ok | offline | error (см. save-mark.js). */
    progress: (appId, state) => SaveMark.progress(appId, state)
  },
  ui: {
    showToast: (msg, type) => toast(msg, type),
    openSettings: () => { closeApp(); go('settings'); },
    openLogin: () => { closeApp(); openLogin(); }
  }
};
/** Запись в журнал. Время и автора ставит сервер; ошибка записи игроку не мешает. */
async function logEvent(appId, type, details) {
  if (!KuCloud.configured) return;
  try { await KuCloud.rpc('log_event', { p_app_id: appId, p_type: type, p_details: String(details ?? ''), p_guest: guestName() }); } catch {}
}
