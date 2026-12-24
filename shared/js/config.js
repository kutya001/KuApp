/* Подключение к Supabase. Пустые значения — платформа работает без сервера: игры и сохранения на устройстве.
 * На Vercel файл собирает scripts/build.mjs из переменных SUPABASE_URL и SUPABASE_PUBLISHABLE_KEY.
 * Здесь может быть только публичный ключ (publishable / anon) — секретный ключ в браузер не попадает никогда. */
window.KUAPP_CONFIG = { supabaseUrl: '', supabaseKey: '' };
