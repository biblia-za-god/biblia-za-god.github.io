// Резервная копия: отметки, закладки, дата начала и настройки в одном текстовом файле
import { BOOKS } from '../data/index.js';

const chapters = Object.fromEntries(BOOKS.map(b => [b.id, b.chapters]));
const APP = 'Библия за год';

export const makeBackup = (state, date) => JSON.stringify({ app: APP, date, start: state.start, done: state.done, bookmarks: state.bookmarks, last: state.last, settings: state.settings });

/** Файл мог быть любым, поэтому берём только то, что похоже на правду. Не копия — null */
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text.replace(/^\uFEFF/, '').trim()); } catch { return null; }
  if (d?.app !== APP) return null;
  const day = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) ? s : null;
  const chapter = (id, ch) => Object.hasOwn(chapters, id) && /^[1-9]\d*$/.test(ch) && +ch <= chapters[id];
  const pick = (o, ok, value) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => ok(k.split('.'))).map(([k, v]) => [k, value(v)]));
  const l = d.last, s = d.settings ?? {}, settings = {};
  if (Number.isFinite(s.font) && s.font >= 18 && s.font <= 40) settings.font = Math.round(s.font / 2) * 2;
  if (Number.isFinite(s.rate) && [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].includes(s.rate)) settings.rate = s.rate;
  if (['light', 'dark'].includes(s.theme)) settings.theme = s.theme;
  if (['audio', 'tts'].includes(s.source)) settings.source = s.source;
  return {
    date: day(d.date), start: day(d.start), settings,
    done: pick(d.done, k => k.length === 2 && chapter(...k), () => 1),
    bookmarks: pick(d.bookmarks, k => k.length === 3 && chapter(k[0], k[1]) && /^[1-9]\d{0,2}$/.test(k[2]), v => Number.isFinite(v) ? v : 0),
    last: l && chapter(l.id, String(l.ch)) && Number.isInteger(l.i) && l.i >= 0 && l.i < 200 ? { id: l.id, ch: +l.ch, i: l.i, ...(Number.isInteger(l.day) && l.day >= 0 && l.day < 365 && { day: l.day }), ...(Number.isFinite(l.t) && l.t >= 0 && { t: l.t }) } : null,
  };
}
