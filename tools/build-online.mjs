// Ссылки на главы в исполнении А. Бондаренко и И. Прудовского (адреса из «Кода для встраивания» на predanie.ru).
// Запуск: node tools/build-online.mjs сохранённая-страница.html
import { readFileSync, writeFileSync } from 'node:fs';
import { BOOKS } from './books.mjs';
import { guessBook } from '../site/js/archive.js';

const html = readFileSync(process.argv[2], 'utf8');
const re = /class="section-title">([^<]*)<|class="file-row" id="audio-\d+"[\s\S]*?file-title">([^<]*)<[\s\S]*?href="\/download(\/uploads\/[^"]+)"/g;
// Подписи на сайте местами ошибочны; проверено по длительности записей
const TITLE_FIX = { 'chetvertaya-kniga-moiseeva-chisla-glava-15.mp3': 15 };
// Здесь файл длится 30–45 минут вместо 5–8 — это не та глава. Её прочитает голос телефона
const BAD = { '2ch': [1, 24, 32] };
const books = {};
let id = null;
for (const [, section, title, path] of html.matchAll(re)) {
  if (section != null) { id = guessBook(section); continue; }
  const ch = TITLE_FIX[path.split('/').pop()] ?? +(title.match(/(\d+)\D*$/)?.[1] ?? 0), b = BOOKS.find(x => x.id === id);
  if (!b || !ch) continue;
  const cut = path.replace(/\/{2,}/g, '/').split('/'), file = cut.pop(), dir = cut.join('/') + '/';
  const e = books[id] ??= { dir, files: [] };
  if (e.dir !== dir || e.files[ch - 1] || ch > b.chapters) throw new Error(`${b.name}: ${title} ${path}`);
  e.files[ch - 1] = file;
}
for (const b of BOOKS) if (books[b.id]?.files.filter(Boolean).length !== b.chapters) throw new Error(`Не хватает глав: ${b.name}`);
for (const [k, list] of Object.entries(BAD)) for (const c of list) books[k].files[c - 1] = null;
const root = '/uploads/ftp/unknown/bibliya-sinodalnyy-perevod-chitaet-aleksandr-bon/';
const lines = BOOKS.map(b => { const e = books[b.id]; if (!e.dir.startsWith(root)) throw new Error(e.dir); return `  '${b.id}': ${JSON.stringify([e.dir.slice(root.length), e.files])}`; });
writeFileSync(new URL('../site/data/online.js', import.meta.url), `// Создано tools/build-online.mjs — не править вручную
export const ONLINE_PAGE = 'https://predanie.ru/bez-avtora/bibliya-sinodalnyy-perevod-chitaet-aleksandr-bondarenko/';
const ROOT = 'https://predanie.ru${root}';
// книга: [папка, [файл главы 1, файл главы 2, …]]
const FILES = {
${lines.join(',\n')},
};
/** Адрес главы или null, если на сайте её нет */
export const onlineUrl = (id, ch) => { const [dir, files] = FILES[id]; return files[ch - 1] && ROOT + dir + files[ch - 1]; };
`);
console.log('Ссылок:', Object.values(books).reduce((s, b) => s + b.files.length, 0));
