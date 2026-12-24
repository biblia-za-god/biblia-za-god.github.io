import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BOOKS, PLAN } from '../site/data/index.js';
import { guessChapters, verseStarts, markedStarts } from '../site/js/audio.js';
import { guessBook, guessBookOf } from '../site/js/archive.js';
import { NEWS, LATEST, unseen } from '../site/data/news.js';
import { makeBackup, readBackup } from '../site/js/backup.js';
import { onlineUrl, onlineEnd } from '../site/data/online.js';
import * as P from '../site/js/plan.js';

const site = new URL('../site/', import.meta.url);
const text = Object.fromEntries(BOOKS.map(b => [b.id, JSON.parse(readFileSync(new URL(`data/${b.id}.json`, site)))]));
const v = (id, c, n) => text[id][c - 1][n - 1];

test('66 книг, 1189 глав, без пустых стихов и служебных знаков', () => {
  assert.equal(BOOKS.length, 66);
  assert.equal(BOOKS.reduce((s, b) => s + b.chapters, 0), 1189);
  for (const b of BOOKS) {
    assert.equal(text[b.id].length, b.chapters, b.id);
    for (const ch of text[b.id]) for (const t of ch) { assert.ok(t); assert.doesNotMatch(t, /[\d^'<&]|--/, `${b.id}: ${t}`); }
  }
});

test('книги с перепутанными в источнике метками стоят на своих местах', () => {
  const starts = {
    act: 'Первую книгу', jas: 'Иаков, раб', '1pe': 'Петр, Апостол', '2pe': 'Симон Петр', '1jn': 'О том, что было от начала', '2jn': 'Старец — избранной госпоже',
    '3jn': 'Старец — возлюбленному Гаию', jud: 'Иуда, раб', rom: 'Павел, раб', '1co': /Сосфен/, '2co': /Тимофей/, gal: /не человеками/, eph: /Ефесе/, php: /Филиппах/,
    '1th': /Фессалоникской/, '2th': /Фессалоникской/, tit: 'Павел, раб Божий', phm: /Филимону/, heb: 'Бог, многократно', rev: 'Откровение Иисуса Христа',
  };
  for (const [id, s] of Object.entries(starts)) typeof s === 'string' ? assert.ok(v(id, 1, 1).startsWith(s), id) : assert.match(v(id, 1, 1), s, id);
  assert.match(v('col', 1, 2), /Колоссах/);
  assert.match(v('gal', 1, 2), /Галатийским/);
  assert.match(v('1ti', 1, 2), /Тимофею/);
  assert.match(v('2ti', 1, 2), /Тимофею/);
});

test('нумерация синодальная', () => {
  assert.match(v('psa', 22, 1), /Господь — Пастырь мой/);
  assert.match(v('psa', 50, 3), /^Помилуй меня, Боже/);
  assert.match(v('psa', 90, 1), /^Живущий под кровом/);
  assert.equal(text.psa[117].length, 176);
  assert.match(v('rom', 14, 24), /^Могущему же утвердить/);
  assert.match(v('jhn', 3, 16), /^Ибо так возлюбил Бог мир/);
});

test('план: 365 дней, каждая глава ровно один раз', () => {
  assert.equal(PLAN.length, 365);
  assert.ok(PLAN.every(d => d.length >= 2));
  const refs = PLAN.flat().map(String);
  assert.equal(refs.length, 1189);
  assert.equal(new Set(refs).size, 1189);
});

test('даты: високосный год, перевод часов, пропуски', () => {
  assert.equal(P.dayIndex('2027-01-01', '2027-12-31'), 364);
  assert.equal(P.dayIndex('2027-03-27', '2027-03-29'), 2);
  assert.equal(P.dayIndex('2027-01-01', '2026-12-23'), -9);
  assert.equal(P.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(P.firstUnfinished(() => false), 0);
  assert.equal(P.missedBefore(1, () => false), PLAN[0].length);
  assert.equal(P.plural(21, 'глава', 'главы', 'глав'), '21 глава');
  assert.equal(P.plural(12, 'глава', 'главы', 'глав'), '12 глав');
});

test('sw.js перечисляет все файлы оболочки', () => {
  const shell = [...readFileSync(new URL('sw.js', site), 'utf8').match(/SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const files = ['css', 'js', 'icons'].flatMap(d => readdirSync(new URL(d, site)).map(f => `${d}/${f}`)).concat('index.html', 'manifest.webmanifest', 'data/index.js', 'data/news.js', 'data/online.js', 'data/times.json', './');
  assert.deepEqual(shell.sort(), files.sort());
});

test('файл → глава по имени', () => {
  assert.deepEqual(guessChapters(['01.mp3', '02.mp3', '03.mp3', '04.mp3'], 4), [1, 2, 3, 4]);
  assert.deepEqual(guessChapters(['08_Руфь_02.mp3', '08_Руфь_03.mp3'], 4), [2, 3]);
  assert.deepEqual(guessChapters(['Глава 5 (64).mp3', 'Глава 7 (64).mp3'], 50), [5, 7]);
  assert.deepEqual(guessChapters(['1 Царств 12.mp3'], 31), [12]);
  assert.deepEqual(guessChapters(['а.mp3', 'б.mp3'], 4), [0, 0]);
});

test('примерное время стихов растёт и не выходит за запись', () => {
  const s = verseStarts(['а'.repeat(50), 'б'.repeat(100), 'в'], 60);
  assert.equal(s[0], 0);
  assert.ok(s[1] < s[2] && s[2] < 60);
});

test('точное время стихов: по одному на стих, по порядку, внутри записи', () => {
  const times = JSON.parse(readFileSync(new URL('data/times.json', site)));
  const wrong = [];
  for (const [key, marks] of Object.entries(times)) {
    const [id, ch] = key.split('.'), verses = JSON.parse(readFileSync(new URL(`data/${id}.json`, site)))[ch - 1];
    const s = markedStarts(marks, verses.length, marks[0] / 10, 0);
    if (!s || s.some((t, i) => i && t <= s[i - 1]) || s.at(-1) >= marks[0] / 10) wrong.push(key);
  }
  assert.deepEqual(wrong, []);
  assert.ok(Math.abs(markedStarts(times['mat.1'], 25, 253.7, 2)[1] - 22.7) < .5); // длинное вступление перед главой
  assert.equal(markedStarts(times['mat.1'], 25, 200, 2), null); // другая запись
});

test('новости: видны только новые, порядок верный', () => {
  assert.equal(unseen().length, NEWS.length); assert.equal(unseen(LATEST).length, 0);
  assert.deepEqual(unseen('2026-12-24').map(n => n.id).slice(-1), ['2026-12-24.2']);
  assert.deepEqual(NEWS.map(n => n.id), NEWS.map(n => n.id).sort().reverse());
});

test('точное время есть у каждой главы и стиха', () => {
  const times = JSON.parse(readFileSync(new URL('../site/data/times.json', import.meta.url)));
  for (const b of BOOKS) { const d = JSON.parse(readFileSync(new URL(`../site/data/${b.id}.json`, import.meta.url))), chs = d.chapters ?? d;
    chs.forEach((v, i) => { const t = times[`${b.id}.${i + 1}`]; assert.ok(t?.length === v.length && t.slice(1).every(x => x > 0), `${b.id} ${i + 1}`); }); }
});

test('резервная копия: туда и обратно, чужое и опасное отбрасывается', () => {
  const s = { start: '2027-01-01', done: { 'gen.1': 1, 'psa.150': 1 }, bookmarks: { 'rom.8.28': 5 }, last: { id: 'jon', ch: 2, i: 3, day: 4, t: 9 }, settings: { font: 22, theme: 'dark', rate: 1.25, voice: 'x', source: 'tts' } };
  const b = readBackup(makeBackup(s, '2026-12-24'));
  assert.deepEqual([b.start, b.done, b.bookmarks, b.last, b.date], [s.start, s.done, s.bookmarks, s.last, '2026-12-24']);
  assert.deepEqual(b.settings, { font: 22, theme: 'dark', rate: 1.25, source: 'tts' });
  for (const bad of ['', 'текст', '{}', '[]', 'null', '{"app":"другое"}']) assert.equal(readBackup(bad), null);
  const x = readBackup(JSON.stringify({ app: 'Библия за год', start: '"><img src=x>', done: { 'gen.51': 1, 'xxx.1': 1, 'constructor.1': 1, 'gen.<b>': 1 }, bookmarks: { 'gen.1.<b>': 1 }, last: { id: 'gen', ch: 99, i: 0 }, settings: { font: 999, theme: 'x', rate: 9 } }));
  assert.deepEqual(x, { date: null, start: null, settings: {}, done: {}, bookmarks: {}, last: null });
});

test('глава по слову «Глава»', () => {
  assert.deepEqual(guessChapters(['494 Ветхий Завет, Книга Руфь, Глава 2.mp3', '495 Ветхий Завет, Книга Руфь, Глава 3.mp3'], 4), [2, 3]);
});

test('лишние неканонические главы пропускаются', () => {
  const names = f => Array.from({ length: 14 }, (_, i) => f(i + 1));
  const want = names(i => i <= 12 ? i : 0);
  assert.deepEqual(guessChapters(names(i => `Книга пророка Даниила, Глава ${i}.mp3`), 12), want);
  assert.deepEqual(guessChapters(names(i => `${String(i).padStart(2, '0')}.mp3`), 12), want);
});

test('книга по названию', () => {
  for (const b of BOOKS) assert.equal(guessBook(b.name), b.id, b.name);
  for (const b of BOOKS) assert.equal(guessBook(`Ветхий Завет, ${b.name}, Глава 1`), b.id, b.name);
  const cases = {
    'Ветхий Завет, Книга Руфь, Глава 3': 'rut', 'Первая книга Царств': '1sa', 'Четвертая книга Царств': '2ki', 'Ветхий Завет, Вторая книга Царств, Глава 1': '2sa',
    'Вторая книга Паралипоменон': '2ch', 'Книга Иисуса Навина': 'jos', 'Книга Судей Израилевых': 'jdg', 'Книга пророка Исаии': 'isa', 'Книга пророка Иеремии': 'jer', 'Плач Иеремии': 'lam',
    'Книга пророка Ионы': 'jon', 'Книга пророка Осии': 'hos', 'Книга пророка Иоиля': 'jol', 'Книга Иова': 'job', 'Книга Числа': 'num', 'Книга Чисел': 'num', 'Книга Екклесиаста': 'ecc', 'Екклезиаст': 'ecc',
    'Евангелие от Иоанна': 'jhn', '2 Евангелие от Иоанна, Глава 2': 'jhn', 'Первое послание Иоанна': '1jn', 'Второе соборное послание апостола Иоанна Богослова': '2jn', '3 Иоанна': '3jn', 'Откровение Иоанна Богослова': 'rev',
    'Послание Иакова': 'jas', 'Послание Иуды': 'jud', 'Второе послание к Коринфянам': '2co', '1-е послание к Фессалоникийцам': '1th', 'Послание к Титу': 'tit', 'Послание к Филиппийцам': 'php', 'Послание к Филимону': 'phm',
    'Второе послание Петра': '2pe', 'Псалом 22': 'psa', 'Деяния святых апостолов': 'act', 'Евангелие от Луки': 'luk',
    'Вторая книга Ездры': 'none', 'Первая книга Маккавейская': 'none', 'Послание Иеремии': 'none', 'Книга Иудифь': 'none', 'track 01': null, 'Книга Царств': null,
  };
  for (const [name, id] of Object.entries(cases)) assert.equal(guessBook(name), id, name);
  assert.equal(guessBookOf('Бытие/01.mp3', 'archive'), 'gen');
  assert.equal(guessBookOf('01.mp3', 'Книга Исход'), 'exo');
});

test('онлайн-записи: адрес у каждой главы, без повторов; папки и имена архива узнаются', () => {
  const urls = BOOKS.flatMap(b => Array.from({ length: b.chapters }, (_, i) => [b.id, i + 1, onlineUrl(b.id, i + 1)]));
  assert.deepEqual(urls.filter(u => onlineEnd(u[0], u[1]) < Infinity).map(u => u.slice(0, 2)), [['2ch', 1], ['2ch', 24], ['2ch', 32]]);
  assert.equal(new Set(urls.map(u => u[2])).size, 1189);
  for (const [id, , url] of urls) {
    assert.match(url, /^https:\/\/predanie\.ru\/uploads\/[\w./-]+\.mp3$/);
    assert.equal(guessBook(url.split('/').at(-2).replace(/-\d+$/, '')), id, url);
  }
  assert.match(onlineUrl('rut', 3), /kniga-ruf-2\/03-ruf\.mp3$/);
  assert.match(onlineUrl('num', 15), /glava-15\.mp3$/);
  assert.equal(guessBook('Книга пророка Исайи'), 'isa');
});
