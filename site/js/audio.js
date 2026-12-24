// Свои аудиозаписи: файлы выбирает пользователь, хранятся они только на устройстве (IndexedDB).

// ---------- Какой файл к какой главе ----------
const natural = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
export const sortNames = files => [...files].sort((a, b) => natural.compare(a.name, b.name));

/** Имена (уже по порядку) → номера глав; 0 — определить не удалось */
export function guessChapters(names, total) {
  // Неканонические добавки (Даниил 13–14, псалом 151) допустимы: такие файлы пропускаем
  const ok = col => col.every(c => c >= 1 && (c <= total || c <= col.length && c <= total + 2)) && new Set(col).size === col.length;
  const fit = col => col.map(c => c <= total ? c : 0);
  const named = names.map(n => +(/(?:глава|псалом|(?:^|[^а-яё])гл\.?)[\s_№-]*(\d+)/i.exec(n.normalize('NFC'))?.[1] ?? 0));
  if (ok(named)) return fit(named);
  if (names.length === total) return names.map((_, i) => i + 1);
  const nums = names.map(n => (n.replace(/\.[a-z0-9]+$/i, '').match(/\d+/g) || []).map(Number));
  const width = Math.max(0, ...nums.map(n => n.length));
  // Номер главы — та позиция числа в имени, где значения не повторяются и не выходят за пределы книги
  for (const from of ['end', 'start']) for (let k = 0; k < width; k++) {
    const col = nums.map(n => from === 'end' ? n[n.length - 1 - k] : n[k]);
    if (ok(col)) return fit(col);
  }
  return names.map(() => 0);
}

// ---------- Хранилище ----------
const sizes = new Map(); // 'gen.1' → размер в байтах
let dbPromise = null;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function db() {
  return dbPromise ??= new Promise((ok, no) => {
    const r = indexedDB.open('bible-audio', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('sizes'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }).catch(e => { dbPromise = null; throw e; });
}
async function write(fn) {
  const tx = (await db()).transaction(['files', 'sizes'], 'readwrite');
  const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
  fn(tx.objectStore('files'), tx.objectStore('sizes'));
  await done;
}

export async function initAudio() {
  const store = (await db()).transaction('sizes').objectStore('sizes');
  const [keys, values] = await Promise.all([wrap(store.getAllKeys()), wrap(store.getAll())]);
  keys.forEach((k, i) => sizes.set(k, values[i]));
}
export const hasAudio = (id, ch) => sizes.has(`${id}.${ch}`);
export const bookAudio = id => [...sizes.keys()].filter(k => k.startsWith(id + '.')).length;
export const audioStats = () => ({ count: sizes.size, bytes: [...sizes.values()].reduce((a, b) => a + b, 0) });
export const getAudio = async (id, ch) => wrap((await db()).transaction('files').objectStore('files').get(`${id}.${ch}`));

const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', m4b: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav' };
export async function saveAudio(id, ch, file) {
  const type = TYPES[file.name.split('.').pop().toLowerCase()] || file.type || 'audio/mpeg';
  const blob = new Blob([await file.arrayBuffer()], { type }); // копия: исходный файл можно удалить
  await write((f, s) => { f.put(blob, `${id}.${ch}`); s.put(blob.size, `${id}.${ch}`); });
  sizes.set(`${id}.${ch}`, blob.size);
}
/** Без id — удалить всё */
export async function deleteAudio(id) {
  const keys = [...sizes.keys()].filter(k => !id || k.startsWith(id + '.'));
  await write((f, s) => { for (const k of keys) { f.delete(k); s.delete(k); } });
  keys.forEach(k => sizes.delete(k));
}

// ---------- Плеер ----------
/** Примерное начало каждого стиха: доля времени пропорциональна длине текста */
export function verseStarts(verses, duration) {
  const pause = 12, title = 35; // пауза между стихами и объявление главы, в знаках
  let sum = title;
  const at = verses.map((v, i) => { const s = i ? sum : 0; sum += v.length + pause; return s; });
  return at.map(s => s / sum * duration);
}

/** Точное начало стихов из data/times.json: [длина записи, начало 2-го стиха, шаг до 3-го, …] в десятых секунды.
    Годится только для той же записи, поэтому сверяем длину. */
export function markedStarts(marks, count, duration, tolerance) {
  if (marks?.length !== count || Math.abs(marks[0] / 10 - duration) > tolerance) return null;
  let t = 0;
  return marks.map((d, i) => i ? (t += d) / 10 : 0);
}

const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

export class Recording {
  isRecording = true;
  verses = []; index = 0; playing = false; rate = 1;
  onchange = () => {}; ontime = () => {}; onfinish = () => {}; onerror = () => {}; onfail = () => {};
  #el = new Audio(); #url = null; #starts = []; #marks = null; #from = 0; #end = Infinity; #unlocked = false;

  constructor() {
    const el = this.#el;
    el.preload = 'auto';
    el.onloadedmetadata = () => {
      if (!this.#url) return;
      const online = !this.#url.startsWith('blob:');
      this.#starts = markedStarts(this.#marks, this.verses.length, el.duration, online ? el.duration * .1 : 2) ?? verseStarts(this.verses, this.duration);
      el.playbackRate = this.rate;
      if (this.#from > 0 && this.#from < this.duration - 1) el.currentTime = this.#from;
      else if (this.index) el.currentTime = this.#starts[this.index];
      this.ontime();
    };
    // Состояние берём у самого плеера: паузу могут нажать с экрана блокировки или прервать звонком
    el.onplay = el.onpause = () => { if (this.#url && this.playing !== !el.paused) { this.playing = !el.paused; this.onchange(); } };
    const finish = () => { this.playing = false; this.index = 0; el.pause(); el.currentTime = 0; this.onchange(); this.onfinish(); };
    el.ontimeupdate = () => {
      if (!this.#url || !this.#starts.length) return;
      if (this.playing && el.currentTime >= this.#end) return finish();
      const i = Math.max(0, this.#starts.findLastIndex(s => s <= el.currentTime + 0.05));
      if (i !== this.index) { this.index = i; this.onchange(); }
      this.ontime();
    };
    el.onended = () => { if (this.#url) finish(); };
    el.onerror = () => { if (this.#url) { const was = this.playing; this.playing = false; this.onfail(was); } };
  }

  get time() { return this.#url ? this.#el.currentTime || this.#from : 0; }
  get duration() { return this.#url && isFinite(this.#el.duration) ? Math.min(this.#el.duration, this.#end) : 0; }

  /** source — сохранённый файл (Blob) или адрес в интернете; из сети звук загружается только после ▶ */
  load(verses, source, { index = 0, time = 0, end = Infinity, marks = null } = {}) {
    if (this.#url?.startsWith('blob:')) URL.revokeObjectURL(this.#url);
    this.verses = verses; this.index = Math.min(Math.max(index, 0), verses.length - 1);
    this.#from = time; this.#end = end; this.#starts = []; this.#marks = marks; this.#unlocked = true;
    const online = typeof source === 'string';
    this.#url = online ? source : URL.createObjectURL(source);
    this.#el.preload = online ? 'none' : 'auto';
    this.#el.src = this.#url;
    this.#el.defaultPlaybackRate = this.rate;
    this.onchange();
  }

  /** iPhone разрешает звук только после касания; «открыть» плеер прямо в обработчике нажатия */
  unlock() {
    if (this.#unlocked || this.#url) return;
    this.#unlocked = true;
    this.#el.src = SILENCE;
    this.#el.play().catch(() => {});
  }

  play() {
    this.#el.play().catch(e => { if (e.name === 'NotAllowedError') this.onerror('Нажмите ▶, чтобы продолжить'); });
  }
  pause() { this.#el.pause(); if (this.playing) { this.playing = false; this.onchange(); } }
  toggle() { this.#el.paused ? this.play() : this.pause(); }
  jump(i) {
    if (i < 0 || i >= this.verses.length) return;
    this.index = i; this.#from = 0;
    if (this.#starts.length) this.#el.currentTime = this.#starts[i]; // иначе перейдём, когда запись откроется
    this.onchange(); this.ontime();
  }
  seek(delta) { if (this.duration) this.#el.currentTime = Math.min(Math.max(0, this.#el.currentTime + delta), this.duration || 0); }
  setRate(r) { this.rate = r; this.#el.defaultPlaybackRate = this.#el.playbackRate = r; }
}
