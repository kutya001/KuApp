'use strict';
/* Контурные значки интерфейса. В разметке: data-icon="имя" */
const ICONS = {
  logo: '<path d="M12 2 2 7l10 5 10-5z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
  home: '<path d="M4 11.500 12 4l8 7.500V20a1 1 0 0 1-1 1h-4.500v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  game: '<path d="M7.500 7h9a5.500 5.500 0 0 1 5.300 7l-.700 2.600a2.600 2.600 0 0 1-4.500 1L14.500 15h-5l-2.100 2.600a2.600 2.600 0 0 1-4.500-1L2.200 14a5.500 5.500 0 0 1 5.300-7z"/><path d="M8 9.500v3M6.500 11h3M15.500 10h.01M17.500 12h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  cup: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 1-3 2-3 5M14 14.7V17c0 1 3 2 3 5M18 2H6v7a6 6 0 0 0 12 0z"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>',
  shield: '<path d="M12 3 5 6v5c0 4.500 3 8.200 7 10 4-1.800 7-5.500 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  eye: '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  install: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-width="2.6"/>',
  theme: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.5-1-2.6 0-.9.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4c0-4.5-4-8.2-9-8.2z"/><path d="M7.5 12h.01M10 7.8h.01M15 8h.01" stroke-width="2.6"/>',
  help: '<path d="M8.200 8.600a3.900 3.900 0 1 1 5.700 3.450c-1.300.7-1.900 1.450-1.900 2.950M12 19.500h.01"/>',
  back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.500 2.900 1-6.200L3 9.600l6.200-.9z"/>',
  net: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.500 2.600 3.800 5.700 3.800 9s-1.300 6.400-3.800 9c-2.500-2.600-3.800-5.700-3.800-9S9.500 5.600 12 3z"/>',
  turn: '<rect x="8" y="3" width="8" height="14" rx="2"/><path d="M4 14a8.500 8.500 0 0 0 8 7M12 21l-2.500-2M12 21l-2.300 1.800"/>',
  up: '<path d="M12 19V6M6 11l6-6 6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  alert: '<path d="M12 5v9M12 18.500h.01"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
