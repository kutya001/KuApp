/* Кто пришёл — по строке User-Agent: устройство, модель, система, браузер, робот ли. Чистая логика, общая с проверками. */
const BOT = /bot\b|bot\/|crawl|spider|slurp|scrap|facebookexternalhit|facebookcatalog|whatsapp\/|telegrambot|skypeuripreview|embedly|vkshare|preview|headless|phantomjs|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|python|curl\/|wget|axios|node-fetch|okhttp|go-http|java\/|libwww|httpclient|selenium|playwright|puppeteer|google-inspectiontool|googleother|gptbot|ahrefs|semrush/i;
const ver = (re, ua) => { const m = re.exec(ua); return m ? m[1].replace(/_/g, '.').split('.').slice(0, 2).join('.').replace(/\.0$/, '') : ''; };
const BROWSERS = [['Instagram', /Instagram ([\d.]+)/], ['Facebook', /FBA[NV]\/?[^;\]]*?;?FBAV\/([\d.]+)|FBAV\/([\d.]+)/], ['Telegram', /Telegram(?:-Android)?\/([\d.]+)/], ['TikTok', /(?:musical_ly|BytedanceWebview|trill)[_/ ]([\d.]+)/], ['Яндекс Браузер', /YaBrowser\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
  ['Mi Browser', /MiuiBrowser\/([\d.]+)/], ['Opera', /(?:OPR|OPX|OPT)\/([\d.]+)/], ['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/]];

export function agent(ua = '', touch = false) {
  const o = { device: '', model: '', os: '', browser: '', bot: !ua || BOT.test(ua) }, pad = /iPad|Tablet|PlayBook|Silk/i.test(ua) || /Macintosh/.test(ua) && touch || /Android/.test(ua) && !/Mobile/.test(ua);
  const os = (n, v = '') => { o.os = (n + ' ' + v).trim(); };
  if (/iPhone|iPod|iPad/.test(ua)) os('iOS', ver(/OS ([\d_]+) like Mac/, ua)); else if (/Android/.test(ua)) os('Android', ver(/Android ([\d.]+)/, ua));
  else if (/Windows NT 10/.test(ua)) os('Windows', '10/11'); else if (/Windows/.test(ua)) os('Windows'); else if (/Macintosh/.test(ua)) touch ? os('iOS') : os('macOS'); else if (/CrOS/.test(ua)) os('ChromeOS'); else if (/Linux|X11/.test(ua)) os('Linux');
  o.device = pad ? 'Tablet' : /Mobi|iPhone|iPod|Android/.test(ua) ? 'Mobile' : o.os ? 'Desktop' : '';
  o.model = /iPhone/.test(ua) ? 'iPhone' : pad && o.os.startsWith('iOS') ? 'iPad' : (/Android [\d.]+; (?:[a-z]{2}[-_][a-zA-Z]{2}; )?([^;)]+?)(?: Build\/|\)|;)/.exec(ua)?.[1] || '').trim();
  if (/^(K|Mobile|Tablet|wv|U|rv:.*)$/i.test(o.model)) o.model = '';                // новые версии Chrome модель не называют
  for (const [n, re] of BROWSERS) { const m = re.exec(ua); if (m) { o.browser = n + ' ' + (m[1] || m[2] || '').split('.')[0]; break; } }
  return o;
}
