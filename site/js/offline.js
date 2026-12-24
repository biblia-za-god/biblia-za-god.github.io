import { BOOKS, DATA_VERSION } from '../data/index.js';

const CACHE = `bible-${DATA_VERSION}`;
const url = id => `data/${id}.json?v=${DATA_VERSION}`;
const memory = new Map();
const hasCache = 'caches' in window;

async function fetchBook(id) {
  const cache = hasCache ? await caches.open(CACHE).catch(() => null) : null;
  let res = await cache?.match(url(id));
  if (!res) {
    res = await fetch(url(id));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Нет места — читать всё равно можно, просто без офлайна
    await cache?.put(url(id), res.clone()).catch(() => {});
  }
  return res.json();
}

export function loadBook(id) {
  if (!memory.has(id)) {
    const p = fetchBook(id);
    p.catch(() => memory.delete(id));
    memory.set(id, p);
  }
  return memory.get(id);
}

// Время стихов в записях с predanie.ru; без него подсветка считается по длине текста
let times;
export const loadTimes = (id, ch) => (times ??= fetch('data/times.json').then(r => r.ok ? r.json() : {}).catch(() => { times = null; return {}; })).then(t => t[`${id}.${ch}`]);

export async function offlineCount() {
  if (!hasCache) return 0;
  return (await (await caches.open(CACHE)).keys()).length;
}

let running = null;
/** Докачать все книги для работы без сети. progress(сохранено, всего) */
export function downloadAll(progress = () => {}) {
  return running ??= (async () => {
    if (!hasCache) return false;
    const cache = await caches.open(CACHE);
    const queue = [];
    for (const b of BOOKS) if (!await cache.match(url(b.id))) queue.push(b.id);
    let have = BOOKS.length - queue.length, ok = true;
    progress(have, BOOKS.length);
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length && ok) {
        try { await cache.add(url(queue.shift())); progress(++have, BOOKS.length); }
        catch { ok = false; }
      }
    }));
    // Старую версию текста удаляем только когда новая сохранена целиком
    if (ok) for (const k of await caches.keys()) if (k.startsWith('bible-') && k !== CACHE) await caches.delete(k);
    return ok;
  })().finally(() => { running = null; });
}
