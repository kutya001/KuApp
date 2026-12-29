/* Пересобрать shared/vendor/codemirror-6.min.js — движок редактора дневника. Нужно только при его обновлении; сайту и сборке на Vercel этот файл не нужен.
 * В пустой папке:  npm i --ignore-scripts esbuild@0.28.2 @codemirror/state@6.7.6 @codemirror/view@6.44.5 @codemirror/commands@6.11.2 @codemirror/search@6.7.3 @codemirror/autocomplete@6.20.4
 * и там же:        node <путь к проекту>/scripts/codemirror.mjs */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../shared/vendor/codemirror-6.min.js', import.meta.url));
const { build } = createRequire(path.join(process.cwd(), 'x.js'))('esbuild');
const contents = `
export { EditorState, EditorSelection, StateField, StateEffect, Compartment, Prec } from '@codemirror/state';
export { EditorView, ViewPlugin, Decoration, WidgetType, keymap, drawSelection, placeholder, tooltips } from '@codemirror/view';
export { history, historyKeymap, defaultKeymap, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
export { search, searchKeymap, openSearchPanel, closeSearchPanel, searchPanelOpen } from '@codemirror/search';
export { autocompletion, completionKeymap, startCompletion, closeCompletion, completionStatus } from '@codemirror/autocomplete';`;
await build({ stdin: { contents, resolveDir: process.cwd() }, bundle: true, minify: true, format: 'iife', globalName: 'CM', target: 'es2022', legalComments: 'none', outfile: out,
  banner: { js: '/* CodeMirror 6 (state 6.7.6, view 6.44.5, commands 6.11.2, search 6.7.3, autocomplete 6.20.4) — MIT, см. LICENSES.txt */' } });
