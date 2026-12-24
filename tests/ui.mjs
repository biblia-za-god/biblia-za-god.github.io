// Проверка интерфейса в эмуляции iPhone. Нужен Playwright: npm run test:ui [папка для снимков]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const site = new URL('../site/', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', txt: 'text/plain', webmanifest: 'application/manifest+json' };
// Как на GitHub Pages: приложение лежит в подпапке
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname.replace('/bibel-app/', '') || 'index.html';
  try { const b = await readFile(new URL(path, site)); r.writeHead(200, { 'content-type': types[path.split('.').pop()] }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/bibel-app/`;
const browser = await chromium.launch();
const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
const ctx = await browser.newContext({ ...iphone, locale: 'ru-RU', timezoneId: 'Europe/Berlin' });
// predanie.ru в тестах не трогаем: сначала «недоступен», потом отдаёт тестовый звук
let site3 = null; const asked = [];
await ctx.route('https://predanie.ru/**', r => { asked.push(r.request().url()); if (!site3) return r.abort();
  const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? '');
  if (!m) return r.fulfill({ contentType: 'audio/wav', body: site3 });
  const from = +m[1], to = m[2] ? +m[2] : site3.length - 1;
  return r.fulfill({ status: 206, contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${site3.length}` }, body: site3.subarray(from, to + 1) }); });
const setSource = v => page.evaluate(x => { const s = JSON.parse(localStorage['bible.v1']); s.settings.source = x; localStorage['bible.v1'] = JSON.stringify(s); }, v);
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
await h1('Библия за год'); await page.waitForSelector('text=Как поставить'); await shot('21-about'); await wide();
assert.equal(await page.locator('details[open]').count(), 1); assert.equal(await page.locator('#sheet[open]').count(), 0);
await page.waitForTimeout(300); assert.equal(await page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) if (k.startsWith('bible-')) n += (await (await caches.open(k)).keys()).length; return n; }), 0, 'гостю тексты не качаем');
await page.click('text=Открыть в браузере'); await page.waitForSelector('text=Когда начнём?'); await shot('1-start'); await wide();
await page.click('text=Начать сегодня');
await h1('Сегодня'); await wide();
await page.click('[data-act=tick] >> nth=0');
assert.equal(await page.locator('.readings .done').count(), 1);
await setSource('tts');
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
// Закладка долгим нажатием; отпускание пальца не запускает стих и не закрывает меню
const hold = async i => { await page.locator(`#text p >> nth=${i}`).scrollIntoViewIfNeeded(); const b = await page.locator(`#text p >> nth=${i}`).boundingBox(); await page.mouse.move(b.x + 60, b.y + 12); await page.mouse.down(); await page.waitForSelector('#sheet[open]'); await page.mouse.up(); };
const before = await page.textContent('.pos');
await hold(7); await page.waitForTimeout(100); await shot('17-sheet'); await wide();
assert.equal(await page.locator('#sheet[open] h2').textContent(), 'Быт 2:8'); assert.equal(await page.textContent('.pos'), before);
await page.click('text=Добавить закладку'); assert.equal(await page.locator('#text .bm').getAttribute('data-i'), '7');
await hold(7); await page.click('text=Убрать закладку'); assert.equal(await page.locator('#text .bm').count(), 0);
await hold(7); await page.click('text=Добавить закладку');
// Таймер сна: голос iPhone, до конца главы
await page.click('[data-act=aa]'); await page.selectOption('#sleep', 'chapter'); await page.click('[data-act=aa]');
assert.equal((await page.textContent('.sleep')).trim(), 'до конца главы'); await wide();
await page.click('#text p >> nth=24'); await page.waitForTimeout(150); await page.evaluate(() => speechSynthesis.end());
await h1('От Матфея 1'); await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => speechSynthesis.speaking), false, 'таймер сна остановил чтение');
assert.equal(await page.locator('.sleep:visible').count(), 0);
await page.goto(url + '#/marks'); await h1('Закладки'); await page.waitForFunction(() => document.querySelector('.marks span')?.textContent.startsWith('И насадил')); await shot('18-marks'); await wide();
await page.reload(); await page.click('[data-act=openMark]'); await h1('Бытие 2'); assert.equal(await page.textContent('.pos'), '8 / 25'); assert.equal(await page.locator('#text .bm').count(), 1);
await page.goto(url + '#/marks'); await page.click('[data-act=delMark]'); await page.waitForSelector('text=Пока нет.');
await page.goto(url + '#/today'); await page.click('[data-act=tick] >> nth=1'); await h1('Сегодня');
await page.click('[data-act=tick] >> nth=1'); await page.click('.readings a >> nth=1'); await h1('Бытие 2');
// Дочитать главу → отметка и переход к следующей
await page.click('#text p >> nth=24'); await page.waitForTimeout(150);
await page.evaluate(() => speechSynthesis.end());
await h1('От Матфея 1');
await page.waitForFunction(() => speechSynthesis.said.at(-1).text.startsWith('От Матфея. Глава 1. '));
await page.click('[data-act=back]'); await h1('Сегодня');
assert.equal(await page.evaluate(() => speechSynthesis.speaking), false, 'уход с экрана останавливает речь');
assert.equal(await page.locator('.readings .done').count(), 2);

// Своя запись: загрузка, проигрывание, продолжение с места, удаление
const wav = sec => { const n = 8000 * sec, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
await setSource('audio'); await page.reload();
await page.click('[data-tab=books]'); assert.equal(await page.locator('[href="#/import"]').count(), 0);
await page.click('.books >> text=Руфь'); await h1('Руфь'); assert.equal(await page.locator('#upload').count(), 0); await shot('15-book');
await page.click('[data-tab=settings]'); await page.click('text=Загрузить записи'); await h1('Загрузить записи'); await wide(); await shot('16-import-idle');
await page.selectOption('#manualBook', 'rut'); await h1('Руфь'); await page.waitForSelector('text=Добавьте MP3 этой книги');
await page.setInputFiles('#files', [['Руфь 10.wav', 3], ['Руфь 1.wav', 60], ['Руфь 2.wav', 3]].map(([name, s]) => ({ name, mimeType: 'audio/wav', buffer: wav(s) })));
assert.deepEqual(await page.locator('.map span').allTextContents(), ['Руфь 1.wav', 'Руфь 2.wav', 'Руфь 10.wav']);
assert.deepEqual(await page.locator('.map select').evaluateAll(s => s.map(x => x.value)), ['0', '0', '0']);
await page.locator('.map select').nth(0).selectOption('1'); await page.locator('.map select').nth(1).selectOption('2');
await wide(); await shot('10-upload');
await page.click('#saveFiles'); await page.waitForSelector('text=Записано глав: 2 из 4');
await page.reload(); await page.waitForSelector('text=Записано глав: 2 из 4');
assert.equal(await page.locator('.grid .rec').count(), 2);
await page.click('.grid a >> nth=0'); await h1('Руфь 1');
await page.waitForFunction(() => document.querySelector('.pos').textContent === '−1:00');
await page.click('[data-act=play]'); await page.waitForSelector('.main[aria-label=Пауза]');
await page.click('[data-act=next]'); await page.waitForTimeout(400);
await page.click('#text p >> nth=10'); await page.waitForTimeout(400);
assert.equal(await page.locator('#text .on').getAttribute('data-i'), '10');
await shot('11-recording'); await wide();
await page.click('[data-act=play]'); await page.waitForSelector('.main[aria-label=Слушать]');
const left = await page.textContent('.pos');
await page.reload(); await h1('Руфь 1');
const sec = t => t.slice(1).split(':').reduce((a, b) => a * 60 + +b, 0);
await page.waitForFunction(() => /\d:/.test(document.querySelector('.pos').textContent) && document.querySelector('.pos').textContent !== '−0:00');
assert.ok(Math.abs(sec(await page.textContent('.pos')) - sec(left)) <= 2, 'продолжение с того же места');
// Запись кончилась → следующая глава с записью → глава без записи голосом iPhone
await page.click('[data-act=play]'); await page.click('#text p >> nth=21');
await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-act=next]').click(); });
await h1('Руфь 2'); await page.waitForSelector('.main[aria-label=Пауза]');
await h1('Руфь 3');
await page.waitForFunction(() => speechSynthesis.said.at(-1).text.startsWith('Руфь. Глава 3. '));
assert.equal(await page.evaluate(() => speechSynthesis.said.filter(x => x.text.trim()).length) - 1, 0, 'запись и голос не звучат вместе');
await page.click('[data-act=go][data-step="-1"]'); await h1('Руфь 2');
await page.click('[data-act=aa]'); await page.click('text=Голос iPhone'); await page.waitForFunction(() => document.querySelector('.pos').textContent.includes(' / '));
await page.click('[data-act=aa]'); await page.click('text=Моя запись'); await page.waitForFunction(() => document.querySelector('.pos').textContent.startsWith('−'));
await page.goto(url + '#/book/rut'); await page.click('[data-act=delBook]'); await page.waitForSelector('#upload', { state: 'detached' }); assert.equal(await page.locator('.grid .rec').count(), 0);

// Онлайн: звук с сайта загружается только после ▶, следующая глава включается сама
site3 = wav(20); asked.length = 0;
await page.goto(url + '#/read/rut/3'); await h1('Руфь 3'); await page.waitForSelector('text=Читают А. Бондаренко и И. Прудовский');
await page.waitForTimeout(200); assert.equal(asked.length, 0, 'без нажатия трафика нет');
await page.click('[data-act=play]'); await page.waitForFunction(() => /^−0:1\d/.test(document.querySelector('.pos').textContent));
assert.match(asked[0], /kniga-ruf-2\/03-ruf\.mp3$/); await shot('14-online');
// Таймер на время: останавливает по ходу звука, даже если обычный таймер не сработал
await page.click('[data-act=aa]'); await page.selectOption('#sleep', '30'); await page.click('[data-act=aa]');
assert.equal((await page.textContent('.sleep')).trim(), '30 мин'); await shot('19-sleep');
await page.evaluate(() => { const n = Date.now; Date.now = () => n() + 31 * 60000; setTimeout(() => { Date.now = n; }, 1500); });
await page.waitForSelector('.main[aria-label=Слушать]'); await page.waitForSelector('text=Таймер сна остановил чтение'); assert.equal(await page.locator('.sleep:visible').count(), 0);
await page.waitForTimeout(1500); await page.click('[data-act=play]'); await page.waitForSelector('.main[aria-label=Пауза]');
await page.click('#text p >> nth=16'); await page.click('[data-act=next]'); await h1('Руфь 4');
await page.waitForSelector('.main[aria-label=Пауза]'); assert.match(asked.at(-1), /04-ruf\.mp3$/);
// Подсветка идёт за голосом: в Мф 1 до второго стиха 22,7 с, а не доля от длины текста
site3 = wav(254);
await page.goto(url + '#/read/mat/1'); await h1('От Матфея 1'); await page.click('[data-act=play]');
await page.waitForFunction(() => /^−4:/.test(document.querySelector('.pos').textContent)); // длина известна
await page.click('[data-act=next]'); await page.waitForTimeout(400);
assert.equal(await page.locator('#text .on').getAttribute('data-i'), '0', 'на 10-й секунде ещё первый стих');
await page.click('#text p >> nth=1'); await page.waitForFunction(() => /^−3:5[01]/.test(document.querySelector('.pos').textContent));
await page.click('[data-act=play]');
// Тишина в конце файла не проигрывается
site3 = wav(400);
await page.goto(url + '#/read/2ch/1'); await h1('2-я Паралипоменон 1'); await page.click('[data-act=play]');
await page.waitForFunction(() => /^−[1-4]:/.test(document.querySelector('.pos').textContent));
await page.click('#text p >> nth=-1'); for (let i = 0; i < 3; i++) await page.click('[data-act=next]').catch(() => {});
await h1('2-я Паралипоменон 2');
await page.goto(url + '#/book/rut');

// Архивы: два ZIP сразу (один сжатый), неканоническая книга, битый файл
const { execFileSync } = await import('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
const dir = mkdtempSync((await import('node:os')).tmpdir() + '/zip-');
execFileSync('python3', ['-c', `
import zipfile, sys
w = sys.stdin.buffer.read()
with zipfile.ZipFile('rut.zip', 'w') as z:
    for i in range(1, 5): z.writestr(f'Руфь/{492+i} Ветхий Завет, Книга Руфь, Глава {i}.wav', w)
    z.writestr('__MACOSX/Руфь/._x.wav', 'x'); z.writestr('Руфь/cover.jpg', 'x')
with zipfile.ZipFile('Книга пророка Ионы.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for i in range(1, 5): z.writestr(f'0{i}.wav', w)
    z.writestr('Книга Товита/01.wav', w)
with zipfile.ZipFile('music.zip', 'w') as z: z.writestr('track 1.wav', w)
open('bad.zip', 'w').write('не архив')`], { cwd: dir, input: wav(5) });
await page.goto(url + '#/import'); await h1('Загрузить записи');
await page.setInputFiles('#zips', ['rut.zip', 'Книга пророка Ионы.zip', 'music.zip', 'bad.zip'].map(name => ({ name, mimeType: 'application/zip', buffer: readFileSync(`${dir}/${name}`) })));
await page.waitForSelector('#saveZip');
assert.deepEqual(await page.locator('.map select').evaluateAll(s => s.map(x => x.value)), ['rut', 'jon', '']);
assert.deepEqual((await page.locator('.map span').allTextContents()).slice(0, 2), ['Глав: 4 из 4', 'Глав: 4 из 4']);
const msgs = await page.textContent('.msgs'); assert.match(msgs, /bad\.zip: не удалось/); assert.match(msgs, /Пропущено файлов: 1/);
await wide(); await shot('12-import');
await page.click('#saveZip'); await page.waitForSelector('text=Сохранено 8 из 8 глав'); await shot('13-imported');
await page.click('.books >> text=Иона'); await page.waitForSelector('text=Записано глав: 4 из 4');
await page.click('.grid a >> nth=2'); await h1('Иона 3');
await page.waitForFunction(() => document.querySelector('.pos').textContent === '−0:05'); // распакован без потерь
await page.goto(url + '#/settings'); await page.click('[data-act=delAudio]'); await page.waitForSelector('text=Пока нет.');
rmSync(dir, { recursive: true });

// Обновление: окно один раз, дальше — список в настройках
await page.evaluate(() => { const s = JSON.parse(localStorage['bible.v1']); delete s.seen; localStorage['bible.v1'] = JSON.stringify(s); });
await page.reload(); await page.waitForSelector('#sheet[open] >> text=Приложение обновлено'); await page.waitForTimeout(100); await shot('22-updated'); await wide();
await page.click('text=Понятно'); await page.reload(); await h1('Настройки'); await page.waitForTimeout(100); assert.equal(await page.locator('#sheet[open]').count(), 0);
await page.evaluate(() => { sessionStorage.updated = '1'; }); await page.reload(); await page.waitForSelector('#toast.show >> text=Приложение обновлено');
await page.click('text=Что нового'); await h1('Что нового'); await wide(); await page.click('[data-tab=settings]'); await page.click('text=Как поставить'); await h1('Библия за год'); await page.waitForSelector('text=Поделиться приложением'); await wide();
await page.click('[data-tab=settings]'); await h1('Настройки');
// Резервная копия: сохранить, всё потерять, восстановить
await page.evaluate(() => { const s = JSON.parse(localStorage['bible.v1']); s.bookmarks = { 'rom.8.28': 1 }; localStorage['bible.v1'] = JSON.stringify(s); delete Navigator.prototype.canShare; });
await page.reload(); await h1('Настройки');
await page.evaluate(() => { navigator.canShare = undefined; });
const kept = await page.evaluate(() => JSON.parse(localStorage['bible.v1']));
const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backup]')]);
const copy = readFileSync(await file.path()); await page.waitForSelector('text=Последняя копия:');
await page.locator('text=Резервная копия').scrollIntoViewIfNeeded(); await shot('20-backup'); await wide();
await page.evaluate(() => localStorage.clear()); await page.goto(url + '#/settings'); await page.reload(); await h1('Настройки');
await page.setInputFiles('#restore', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('чужой файл') }); await page.waitForSelector('text=Это не резервная копия');
await page.setInputFiles('#restore', { name: 'копия.txt', mimeType: 'text/plain', buffer: copy }); await page.waitForSelector('text=Копия восстановлена');
const back = await page.evaluate(() => JSON.parse(localStorage['bible.v1']));
assert.deepEqual([back.start, back.done, back.bookmarks, back.last], [kept.start, kept.done, kept.bookmarks, { id: kept.last.id, ch: kept.last.ch, i: kept.last.i, t: kept.last.t }]); assert.ok(Object.keys(back.done).length > 0);
// План, книги, настройки
await page.click('[data-tab=plan]'); await h1('План'); assert.equal(await page.locator('.days li').count(), 365); await wide(); await shot('4-plan');
await page.click('[data-tab=books]'); await h1('Библия'); await wide(); await shot('5-books');
await page.click('text=Псалтирь'); await page.click('.grid a >> nth=21'); await h1('Псалом 22');
await page.click('[data-act=aa]'); for (let i = 0; i < 9; i++) await page.click('#aa [data-d="1"]');
await wide(); await shot('6-big');
await page.click('[data-act=back]'); await h1('Псалтирь');
await page.click('[data-tab=settings]'); await h1('Настройки'); assert.deepEqual(await page.locator('[data-act=theme]').allTextContents(), ['Пергамент', 'Тёмная']);
await page.emulateMedia({ colorScheme: 'dark' }); assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()), '#eee6dc'); // от iPhone не зависит
await page.click('text=Тёмная');
await page.waitForFunction(() => document.querySelector('#offline').textContent.startsWith('Все книги'), null, { timeout: 30000 });
await wide(); await shot('7-settings-dark');
await page.click('[data-act=testVoice]'); await page.evaluate(() => speechSynthesis.end());

// Пропущенные дни и сдвиг плана
await page.fill('#startDate', await page.evaluate(() => new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)));
await page.click('[data-tab=today]'); await page.waitForSelector('text=Из прошлых дней осталось'); await shot('8-missed-dark');
await page.click('[data-act=shift]'); await page.waitForSelector('text=День 1 из 365');

// Офлайн: перезапуск с выключенным сервером, книга, которую не открывали
assert.ok(await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(r, 8000, false))])), 'офлайн-режим не установился: проверьте список SHELL');
server.closeAllConnections(); server.close(); await ctx.setOffline(true);
await page.goto(url); await h1('Сегодня');
await page.goto(url + '#/read/rev/22'); await h1('Откровение 22');
assert.ok(await page.locator('#text p').count() > 10); await shot('9-offline-dark');
assert.deepEqual(errors, []);
await browser.close();
console.log('Интерфейс: всё в порядке');
