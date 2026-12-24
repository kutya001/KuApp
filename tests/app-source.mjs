/* Весь код приложения одним текстом: js/*.js в том порядке, в котором их подключает index.html. */
import fs from 'node:fs';
const dir = id => new URL('../apps/' + id + '/', import.meta.url);
export const scriptsOf = id => [...fs.readFileSync(new URL('index.html', dir(id)), 'utf8').matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
export const appSource = id => scriptsOf(id).map(f => fs.readFileSync(new URL(f, dir(id)), 'utf8')).join('\n');
