import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BOOKS, PLAN } from '../site/data/index.js';
import { guessChapters, verseStarts } from '../site/js/audio.js';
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
  const files = ['css', 'js', 'icons'].flatMap(d => readdirSync(new URL(d, site)).map(f => `${d}/${f}`)).concat('index.html', 'manifest.webmanifest', 'data/index.js', './');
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
