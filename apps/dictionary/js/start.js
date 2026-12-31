'use strict';
/* ===== ЗНАКОМСТВО: какой язык, зачем, сколько минут, с нуля или нет ===== */
const Start = (() => {
  let step = 0;
  const show = (n = 0) => { step = n; $('nav').hidden = true; [which, why, time, from][n](); $('view').scrollTop = 0; };
  const frame = (n, h, text, html) => { $('view').innerHTML = `<div class="page hello"><p class="dots" aria-label="Шаг ${n + 1} из 4">${[0, 1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</p><h1>${h}</h1><p class="soft">${text}</p>${html}</div>`; };
  function which() {
    frame(0, 'Какой язык учим?', 'Потом можно учить и второй: у каждого свои уроки и слова.', langCards());
    $('view').querySelectorAll('[data-lang]').forEach(b => { b.classList.remove('on'); b.onclick = () => switchLang(b.dataset.lang); });
  }
  function why() {
    frame(1, `Зачем вам ${COURSE.what}?`, 'Основа у всех общая, а темы и разговоры подберём под цель. Потом её можно сменить.', `<div class="goals">${goalCards(S.on || step > 1 ? S.goal : '')}</div>`);
    $('view').querySelectorAll('[data-goal]').forEach(b => b.onclick = async () => { const was = S.goal; S.goal = b.dataset.goal; try { await loadCourse(); save(); show(2); } catch { S.goal = was; note('Не загрузилось. Проверьте сеть и попробуйте ещё раз'); } });
  }
  const FEEL = { 3: 'По дороге или пока греется чайник', 4: 'Чуть больше, чем ничего, но каждый день', 5: 'Хорошее начало: легко не пропускать', 10: 'Заметный ход: новое и разговор', 15: 'Уверенный темп без усталости', 20: 'Чтение и письмо в каждом занятии', 30: 'Полноценный урок, самый быстрый путь' };
  function time() {
    frame(2, 'Сколько минут в день?', 'Лучше мало, но каждый день. На любой день время можно поменять.', `<div class="times">${Study.TIMES.map(m => `<button data-min="${m}"><b>${m}</b><span>${FEEL[m]}</span></button>`).join('')}</div>`);
    $('view').querySelectorAll('[data-min]').forEach(b => b.onclick = () => { S.min = +b.dataset.min; delete S.today; save(); show(3); });
  }
  function from() {
    frame(3, 'С чего начнём?', 'Если уже что-то знаете, короткий тест найдёт ваше место.', `<div class="from"><button class="row" id="f-zero"><i>🌱</i><span><b>С нуля</b><small>${COURSE.first}</small></span></button><button class="row" id="f-test"><i>🎯</i><span><b>Что-то уже знаю</b><small>До двадцати вопросов, три-четыре минуты</small></span></button></div>`);
    $('f-zero').onclick = () => { S.on = true; S.start = today(); save(); go('today'); Play.lesson(Study.lesson(S, B, S.min, today(), Math.random)); }; $('f-test').onclick = () => Play.place();
  }
  const back = () => { if (S.on || !step) return false; show(step - 1); return true; };
  return { show, back };
})();

pickLang(store.get(LS_LANG));
(async function boot() {
  try { await loadCourse(); } catch (e) {
    console.error(e); $('view').innerHTML = '<div class="page hello"><h1>Уроки не загрузились</h1><p class="soft">Нужна сеть, чтобы скачать их в первый раз. Дальше они работают и без неё.</p><button class="big" id="again">Попробовать ещё раз</button></div>'; $('again').onclick = () => { $('view').innerHTML = ''; boot(); }; return;
  }
  if (S.on) { go('today'); Sets.warm(); } else Start.show(store.get(LS_LANG) ? 1 : 0);
})();
