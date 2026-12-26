'use strict';
/* PlatformAPI — то, что доступно приложению через window.parent.PlatformAPI.
 * Данные приложений (словарь, маркет, комнаты) идут через KuCloud напрямую: shared/js/cloud.js. */
window.PlatformAPI = {
  user: {
    getProfile: () => KuCloud.user ? { ...KuCloud.user, isGuest: false } : { login: 'Гость', playerId: '', name: '', role: 'guest', total_xp: guestXP(), isGuest: true },
    isAdmin: () => isAdmin(),
    isGuest: () => !KuCloud.user,
    getRole: () => KuCloud.user?.role || 'guest'
  },
  gameplay: {
    /** Партия закончилась: result — win | loss | draw | done; score — счёт; lower — меньше лучше; mode — уровень.
     *  Опыт считает сервер, без связи итог ждёт в очереди (xp.js). Партии по сети сюда не сообщают: их засчитывает sess.result(). */
    finish: (appId, result) => Xp.finish(appId, result),
    /** Прежний вызов: размер опыта от игры больше не принимается, это обычная партия на счёт. */
    submitScore: (appId, rawScore) => Xp.finish(appId, { result: 'done', score: rawScore })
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
    openSettings: () => { Solo.leave(); closeApp(); go('settings'); },
    openLogin: () => { if (!Solo.id) closeApp(); openLogin(); }
  }
};
/** Запись в журнал. Время и автора ставит сервер; ошибка записи игроку не мешает. */
async function logEvent(appId, type, details) {
  if (!KuCloud.configured) return;
  try { await KuCloud.rpc('log_event', { p_app_id: appId, p_type: type, p_details: String(details ?? ''), p_guest: guestName() }); } catch {}
}
