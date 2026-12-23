// Превращает rst.json (bibleapi/bibleapi-bibles-json) в компактные файлы site/data/.
// Запуск: node tools/build-data.mjs путь/к/rst.json
//
// Что исправляется в исходнике:
//  1. Метки книг у посланий перепутаны (текст идёт в синодальном порядке, а метки — в западном).
//     Поэтому метки игнорируются: книга определяется порядком следования.
//  2. Нумерация стихов английская; синодальная записана в тексте как «(глава-стих)». Берём её.
//  3. Убираются служебные знаки ^^, сноски «(1)»; «--» и прямые кавычки заменяются типографскими.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BOOKS } from './books.mjs';

const src = process.argv[2];
if (!src) { console.error('Укажите путь к rst.json'); process.exit(1); }
const out = new URL('../site/data/', import.meta.url);
mkdirSync(out, { recursive: true });

const rows = readFileSync(src, 'utf8').replace(/^\uFEFF/, '').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));

const segments = [];
for (const r of rows) {
  if (r.chapter === 1 && r.verse === 1) segments.push([]);
  segments.at(-1).push(r);
}
if (segments.length !== BOOKS.length) throw new Error(`Книг ${segments.length}, ожидалось ${BOOKS.length}`);

export function clean(t) {
  return t
    .replace(/\^\^/g, '')
    .replace(/\s*\(\d\)/g, '')            // сноски «(1)»
    .replace(/([а-яё])\d+$/i, '$1')       // «своего4»
    .replace(/\s*--\s*/g, ' — ')
    .replace(/(^|[\s(\[—])'(?=\S)/g, '$1«')
    .replace(/'/g, '»')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Здесь два английских стиха составляют один синодальный — это не ошибка
const MERGED = new Set(['lev 14:55', 'psa 12:6', 'act 19:40', '2co 13:12']);

const problems = [];
const books = BOOKS.map((b, i) => {
  const chapters = [];
  const put = (c, v, text) => {
    text = clean(text);
    if (!text) { problems.push(`${b.id} ${c}:${v} пустой`); return; }
    const ch = (chapters[c - 1] ??= []);
    if (ch[v - 1]) { if (!MERGED.has(`${b.id} ${c}:${v}`)) problems.push(`${b.id} ${c}:${v} повтор: ${ch[v - 1].slice(0, 50)} || ${text.slice(0, 50)}`); ch[v - 1] += ' ' + text; } else ch[v - 1] = text;
  };
  for (const r of segments[i]) {
    // split с двумя группами: [до, глава, стих, текст, глава, стих, текст…]
    const p = r.text.split(/\((\d+)-(\d+)\)/);
    if (p[0].replace(/\^/g, '').trim()) put(r.chapter, r.verse, p[0]);
    for (let k = 1; k < p.length; k += 3) if (p[k + 2].replace(/\^/g, '').trim()) put(+p[k], +p[k + 1], p[k + 2]);
  }
  chapters.forEach((ch, c) => { for (let v = 0; v < ch.length; v++) if (!ch[v]) problems.push(`${b.id} ${c + 1}:${v + 1} пропуск`); });
  if (chapters.length !== b.chapters) problems.push(`${b.id}: глав ${chapters.length}, ожидалось ${b.chapters}`);
  return { ...b, text: chapters };
});
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// --- План на 365 дней ---------------------------------------------------------
const DAYS = 365;
const weight = (b, c) => b.text[c].reduce((s, t) => s + t.length, 0);
const list = f => books.flatMap((b, bi) => f(b) ? b.text.map((_, c) => ({ ref: [bi, c + 1], w: weight(b, c) })) : []);

const ot = list(b => b.testament === 'ВЗ' && b.id !== 'psa');
const nt = list(b => b.testament === 'НЗ');
const ps = list(b => b.id === 'psa');
// Псалмы равномерно вплетены между главами Нового Завета
const mixed = [...nt.map((x, i) => ({ ...x, pos: (i + 0.5) / nt.length })), ...ps.map((x, i) => ({ ...x, pos: (i + 0.5) / ps.length }))].sort((a, b) => a.pos - b.pos);

// Разбить на DAYS непустых отрезков с минимальной суммой квадратов отклонений
function split(items) {
  const n = items.length, target = items.reduce((s, x) => s + x.w, 0) / DAYS;
  const pre = [0]; items.forEach(x => pre.push(pre.at(-1) + x.w));
  let cost = Array(n + 1).fill(Infinity); cost[0] = 0;
  const from = [];
  for (let d = 1; d <= DAYS; d++) {
    const next = Array(n + 1).fill(Infinity), f = Array(n + 1).fill(-1);
    for (let e = d; e <= n; e++) for (let s = Math.max(d - 1, e - 12); s < e; s++) {
      const c = cost[s] + (pre[e] - pre[s] - target) ** 2;
      if (c < next[e]) { next[e] = c; f[e] = s; }
    }
    cost = next; from.push(f);
  }
  const days = []; let e = n;
  for (let d = DAYS - 1; d >= 0; d--) { const s = from[d][e]; days.unshift(items.slice(s, e)); e = s; }
  return days;
}
const a = split(ot), b2 = split(mixed);
const plan = a.map((d, i) => [...d, ...b2[i]].map(x => x.ref));
const chars = a.map((d, i) => [...d, ...b2[i]].reduce((s, x) => s + x.w, 0));

const hash = createHash('sha256');
for (const b of books) {
  const json = JSON.stringify(b.text);
  hash.update(json);
  writeFileSync(new URL(`${b.id}.json`, out), json);
}
const meta = books.map(({ id, name, short, testament, chapters }) => ({ id, name, short, testament, chapters }));
writeFileSync(new URL('index.js', out), `// Создано tools/build-data.mjs — не править вручную
export const DATA_VERSION = '${hash.digest('hex').slice(0, 10)}';
export const BOOKS = ${JSON.stringify(meta).replace(/\},/g, '},\n')};
// PLAN[день] = [[номер книги, глава], …]
export const PLAN = ${JSON.stringify(plan).replace(/\]\],/g, ']],\n')};
// Объём чтения за день в знаках (для оценки времени)
export const PLAN_CHARS = ${JSON.stringify(chars)};
`);
console.log(`Книг ${books.length}, глав ${books.reduce((s, b) => s + b.text.length, 0)}, стихов ${books.reduce((s, b) => s + b.text.flat().length, 0)}`);
console.log(`План: в день ${Math.min(...chars)}–${Math.max(...chars)} знаков, глав до ${Math.max(...plan.map(d => d.length))}`);
