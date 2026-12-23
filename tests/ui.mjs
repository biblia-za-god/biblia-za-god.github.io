// Проверка интерфейса в эмуляции iPhone. Нужен Playwright: npm run test:ui [папка для снимков]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const site = new URL('../site/', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', webmanifest: 'application/manifest+json' };
// Как на GitHub Pages: приложение лежит в подпапке
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname.replace('/bibel-app/', '') || 'index.html';
  try { const b = await readFile(new URL(path, site)); r.writeHead(200, { 'content-type': types[path.split('.').pop()] }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/bibel-app/`;
const browser = await chromium.launch();
const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
const ctx = await browser.newContext({ ...iphone, locale: 'ru-RU', timezoneId: 'Europe/Berlin' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('dialog', d => d.accept());
// Синтезатор-заглушка: запоминает фразы, «дочитывает» по команде
await page.addInitScript(() => {
  const s = { said: [], cur: null, speaking: false, pending: false, getVoices: () => [{ lang: 'ru-RU', name: 'Milena', voiceURI: 'milena', localService: true }], addEventListener() {},
    speak(u) { this.said.push({ text: u.text, rate: u.rate }); this.cur = u; this.speaking = true; if (u.text === ' ') { this.speaking = false; return; } u.onstart?.(); },
    cancel() { const u = this.cur; this.speaking = false; this.cur = null; setTimeout(() => u?.onerror?.({ error: 'canceled' })); },
    end() { const u = this.cur; this.speaking = false; u.onend(); } };
  Object.defineProperty(window, 'speechSynthesis', { value: s });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
});
const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
const said = () => page.evaluate(() => speechSynthesis.said.at(-1));
const h1 = t => page.locator('h1', { hasText: t }).waitFor();
const wide = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'горизонтальная прокрутка');

await page.goto(url);
await h1('Библия за год'); await shot('1-start'); await wide();
await page.click('text=Начать сегодня');
await h1('Сегодня'); await wide();
await page.click('[data-act=tick] >> nth=0');
assert.equal(await page.locator('.readings .done').count(), 1);
await page.reload(); await h1('Сегодня');
assert.equal(await page.locator('.readings .done').count(), 1, 'отметка сохраняется');
await shot('2-today');

// Озвучка
await page.click('[data-act=listen]');
await h1('Бытие 2');
await page.waitForFunction(() => speechSynthesis.said.at(-1).text.startsWith('Бытие. Глава 2. '));
await page.evaluate(() => speechSynthesis.end());
assert.equal(await page.textContent('.pos'), '2 / 25');
await page.evaluate(() => speechSynthesis.cur.onboundary({ charIndex: 10 }));
await page.click('[data-act=play]');
assert.equal(await page.evaluate(() => speechSynthesis.speaking), false, 'пауза');
await page.waitForTimeout(50);
await page.click('[data-act=play]');
const full = (await page.textContent('#text p >> nth=1')).slice(1);
assert.equal((await said()).text, full.slice(10), 'продолжение с того же слова');
await page.click('[data-act=next]'); await page.waitForTimeout(150);
assert.equal(await page.textContent('.pos'), '3 / 25');
await page.click('[data-act=prev]'); await page.click('[data-act=rate]'); await page.waitForTimeout(150);
assert.equal((await said()).rate, 1.1);
await page.click('#text p >> nth=6'); await page.waitForTimeout(600);
assert.equal(await page.textContent('.pos'), '7 / 25');
await shot('3-reader'); await wide();
// Предложение на несколько стихов — одна фраза, подсветка идёт за голосом
await page.click('#text p >> nth=3'); await page.waitForTimeout(150);
const v = async i => (await page.textContent(`#text p >> nth=${i}`)).replace(/^\d+/, '').replace(/[\[\]«»]/g, '');
const phrase = (await said()).text, v4 = await v(3);
assert.ok(phrase.startsWith(`${v4} ${await v(4)}`), 'предложение не разорвано');
await page.evaluate(n => speechSynthesis.cur.onboundary({ charIndex: n }), v4.length + 1 + 5);
assert.equal(await page.textContent('.pos'), '5 / 25');
await page.click('[data-act=play]'); await page.waitForTimeout(50); await page.click('[data-act=play]');
assert.ok((await said()).text.startsWith((await v(4)).slice(5)), 'продолжение внутри предложения');
// Дочитать главу → отметка и переход к следующей
await page.click('#text p >> nth=24'); await page.waitForTimeout(150);
await page.evaluate(() => speechSynthesis.end());
await h1('От Матфея 1');
await page.waitForFunction(() => speechSynthesis.said.at(-1).text.startsWith('От Матфея. Глава 1. '));
await page.click('[data-act=back]'); await h1('Сегодня');
assert.equal(await page.evaluate(() => speechSynthesis.speaking), false, 'уход с экрана останавливает речь');
assert.equal(await page.locator('.readings .done').count(), 2);

// План, книги, настройки
await page.click('[data-tab=plan]'); await h1('План'); assert.equal(await page.locator('.days li').count(), 365); await wide(); await shot('4-plan');
await page.click('[data-tab=books]'); await h1('Библия'); await wide(); await shot('5-books');
await page.click('text=Псалтирь'); await page.click('.grid a >> nth=21'); await h1('Псалом 22');
await page.click('[data-act=aa]'); for (let i = 0; i < 9; i++) await page.click('#aa [data-d="1"]');
await wide(); await shot('6-big');
await page.click('[data-act=back]'); await h1('Псалтирь');
await page.click('[data-tab=settings]'); await page.click('text=Тёмная');
await page.waitForFunction(() => document.querySelector('#offline').textContent.startsWith('Все книги'), null, { timeout: 30000 });
await wide(); await shot('7-settings-dark');
await page.click('[data-act=testVoice]'); await page.evaluate(() => speechSynthesis.end());

// Пропущенные дни и сдвиг плана
await page.fill('#startDate', await page.evaluate(() => new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)));
await page.click('[data-tab=today]'); await page.waitForSelector('text=Из прошлых дней осталось'); await shot('8-missed-dark');
await page.click('[data-act=shift]'); await page.waitForSelector('text=День 1 из 365');

// Офлайн: перезапуск с выключенным сервером, книга, которую не открывали
await page.evaluate(() => navigator.serviceWorker.ready);
server.closeAllConnections(); server.close(); await ctx.setOffline(true);
await page.goto(url); await h1('Сегодня');
await page.goto(url + '#/read/rev/22'); await h1('Откровение 22');
assert.ok(await page.locator('#text p').count() > 10); await shot('9-offline-dark');
assert.deepEqual(errors, []);
await browser.close();
console.log('Интерфейс: всё в порядке');
