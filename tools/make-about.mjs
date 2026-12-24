// Снимки для страницы знакомства и картинка-превью ссылки. Нужен Playwright: node tools/make-about.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const site = new URL('../site/', import.meta.url), types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg' };
const server = createServer(async (q, r) => { const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'; try { const b = await readFile(new URL(p, site)); r.writeHead(200, { 'content-type': types[p.split('.').pop()] ?? 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const url = `http://localhost:${server.address().port}/`, out = n => new URL(`about/${n}.jpg`, site).pathname;
const b = await chromium.launch(), { defaultBrowserType, ...iphone } = devices['iPhone 13'];
const c = await b.newContext({ ...iphone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ru-RU', serviceWorkers: 'block' });
await c.route('https://predanie.ru/**', r => r.abort());
const p = await c.newPage(); await p.clock.setFixedTime(new Date('2027-01-08T08:00:00'));
await p.addInitScript(() => { const done = {}; for (let i = 1; i <= 18; i++) done['gen.' + i] = 1; for (let i = 1; i <= 6; i++) done['mat.' + i] = 1; for (let i = 1; i <= 5; i++) done['psa.' + i] = 1;
  localStorage['bible.v1'] = JSON.stringify({ start: '2027-01-01', seen: '9999', done, last: { id: 'psa', ch: 22, i: 1 }, settings: { font: 24, theme: 'light', rate: 1, source: 'audio' } }); });
await p.goto(url); await p.waitForSelector('.readings'); await p.waitForTimeout(400); await p.screenshot({ path: out('today'), type: 'jpeg', quality: 78 });
await p.goto(url + '#/read/psa/22'); await p.waitForSelector('#text p'); await p.waitForTimeout(500); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: out('read'), type: 'jpeg', quality: 78 });
const w = await b.newPage({ viewport: { width: 1200, height: 630 } }); await w.goto(url + 'manifest.webmanifest');
await w.setContent(`<base href="${url}"><style>*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;overflow:hidden;background:#eee6dc url(icons/parchment.jpg);font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;padding-left:84px;color:#000}
div{width:590px}.i{width:132px;border-radius:30px}h1{font-size:74px;line-height:1.05;margin:26px 0 20px}p{font-size:35px;line-height:1.35;color:#55473a}
.s{position:absolute;width:300px;border-radius:34px;border:7px solid #7c5146;box-shadow:0 14px 40px rgb(60 40 25/.25)}</style><div><img class="i" src="icons/icon-512.png"><h1>Библия за год</h1><p>Читайте или слушайте понемногу каждый день</p></div><img class="s" src="about/today.jpg" style="left:690px;top:70px"><img class="s" src="about/read.jpg" style="left:880px;top:150px">`, { waitUntil: 'domcontentloaded', timeout: 8000 });
await w.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth), null, { timeout: 8000 }); await w.screenshot({ path: out('preview'), type: 'jpeg', quality: 82 });
await b.close(); server.close();
