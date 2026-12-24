/* Локальный сервер с настоящим gas/Code.gs поверх имитации таблиц: node tests/gas-server.mjs [порт]
 * Коды: администратор — admin-test, игрок — player-test. Данные живут, пока запущен процесс. */
import http from 'node:http';
import { createBackend } from './gas-mock.mjs';

const b = createBackend({
  props: { ADMIN_CODE: 'admin-test', PLAYER_CODE: 'player-test' },
  sheets: {
    dict_languages: [['code', 'name'], ['ru', 'Русский'], ['en', 'English']],
    dict_categories: [['id', 'name', 'icon'], ['food', 'Еда', '🍕']],
    dict_words: [['category', 'langFrom', 'wordFrom', 'langTo', 'wordTo', 'transcription'],
      ['food', 'ru', 'Хлеб', 'en', 'Bread', ''], ['', '', '', '', '', ''], ['food', 'ru', 'Сыр', 'en', 'Cheese', ''], ['food', 'ru', 'Мёд', 'en', 'Honey', '']],
    dict_ratings: [['login', 'words_learned', 'quizzes_done', 'quiz_score', 'last_active']],
  },
});
http.createServer((q, r) => {
  let s = '';
  q.on('data', d => { s += d; }).on('end', () => {
    r.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (q.url.startsWith('/sheet/')) r.end(JSON.stringify(b.sheet(decodeURIComponent(q.url.slice(7))) || null));     // для проверок
    else r.end(b.post(s));
  });
}).listen(+process.argv[2] || 8766, '127.0.0.1', () => console.log('GAS-имитация готова'));
