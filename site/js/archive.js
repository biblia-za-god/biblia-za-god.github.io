// Чтение ZIP и распознавание книги по названию файла.

// ---------- ZIP ----------
const AUDIO = /\.(mp3|m4a|m4b|aac|wav)$/i;
function decodeName(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('ibm866').decode(bytes); } // архивы, созданные в русской Windows
}
const view = async blob => new DataView(await blob.arrayBuffer());

/** Аудиофайлы архива: [{ name, path, arrayBuffer() }]. Содержимое читается только при обращении. */
export async function openZip(file) {
  const tailAt = Math.max(0, file.size - 65557), tail = await view(file.slice(tailAt));
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not-zip');
  let count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  if (count === 0xffff || size === 0xffffffff || at === 0xffffffff) { // ZIP64
    const loc = e - 20;
    if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw new Error('not-zip');
    const end = Number(tail.getBigUint64(loc + 8, true)), d = await view(file.slice(end, end + 56));
    count = Number(d.getBigUint64(32, true)); size = Number(d.getBigUint64(40, true)); at = Number(d.getBigUint64(48, true));
  }
  const dir = await view(file.slice(at, at + size)), out = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw new Error('not-zip');
    const flags = dir.getUint16(p + 8, true), method = dir.getUint16(p + 10, true);
    let packed = dir.getUint32(p + 20, true), full = dir.getUint32(p + 24, true), local = dir.getUint32(p + 42, true);
    const n = dir.getUint16(p + 28, true), x = dir.getUint16(p + 30, true), c = dir.getUint16(p + 32, true);
    const path = decodeName(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, n));
    for (let q = p + 46 + n, stop = q + x; q + 4 <= stop; q += 4 + dir.getUint16(q + 2, true)) if (dir.getUint16(q, true) === 1) {
      let r = q + 4; const next = () => { const v = Number(dir.getBigUint64(r, true)); r += 8; return v; };
      if (full === 0xffffffff) full = next();
      if (packed === 0xffffffff) packed = next();
      if (local === 0xffffffff) local = next();
    }
    p += 46 + n + x + c;
    const name = path.split('/').pop();
    if (!AUDIO.test(name) || name.startsWith('.') || path.startsWith('__MACOSX')) continue;
    if (flags & 1) throw new Error('encrypted');
    out.push({ name, path, async arrayBuffer() {
      const h = await view(file.slice(local, local + 30));
      if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('not-zip');
      const start = local + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = file.slice(start, start + packed);
      if (method === 0) return body.arrayBuffer();
      if (method !== 8) throw new Error('method');
      return new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    } });
  }
  return out;
}

// ---------- Название → книга ----------
const NONE = 'none'; // узнали, но такой книги в приложении нет (неканоническая)
// Порядок важен: «Откровение Иоанна» раньше «Иоанна», «Плач Иеремии» раньше «Иеремии»
const RULES = [
  [/ послание иереми| товит| иудиф| премудрост| сирах| варух| маккав/, NONE],
  [/ откровен| апокалипс/, 'rev'], [/ плач /, 'lam'], [/ песн[ьи]? песн/, 'sng'],
  [/ царств/, ['1sa', '2sa', '1ki', '2ki']], [/ паралипоменон/, ['1ch', '2ch']], [/ ездр/, 'ezr'],
  [/ коринф/, ['1co', '2co']], [/ фессалоник| солунян/, ['1th', '2th']], [/ тимоф/, ['1ti', '2ti']], [/ петра? /, ['1pe', '2pe']],
  [/ иоанна? /, ['1jn', '2jn', '3jn']],
  [/ быти[ея]/, 'gen'], [/ исход/, 'exo'], [/ левит/, 'lev'], [/ чис(ла|ел) /, 'num'], [/ второзакон/, 'deu'], [/ навин/, 'jos'], [/ суде[йи] | судьи /, 'jdg'],
  [/ руф/, 'rut'], [/ неем/, 'neh'], [/ [еэ]сфир/, 'est'], [/ иова? /, 'job'], [/ псал/, 'psa'], [/ притч/, 'pro'], [/ [еэ]к+лез?с?иаст/, 'ecc'],
  [/ иса[ий][ия] /, 'isa'], [/ иереми/, 'jer'], [/ иезеки/, 'ezk'], [/ дании/, 'dan'], [/ оси[ия] /, 'hos'], [/ иоил/, 'jol'], [/ амос/, 'amo'], [/ авди/, 'oba'],
  [/ ион[аы] /, 'jon'], [/ михе/, 'mic'], [/ наум/, 'nam'], [/ аввакум/, 'hab'], [/ софони/, 'zep'], [/ агге/, 'hag'], [/ захари/, 'zec'], [/ малахи/, 'mal'],
  [/ матфе/, 'mat'], [/ марка? /, 'mrk'], [/ лук[аи] /, 'luk'], [/ деяни/, 'act'], [/ иакова? /, 'jas'], [/ иуд[аы] /, 'jud'],
  [/ римлян/, 'rom'], [/ галат/, 'gal'], [/ [еэ]фес/, 'eph'], [/ филип+[ий]/, 'php'], [/ колос+/, 'col'], [/ титу? /, 'tit'], [/ филимон/, 'phm'], [/ евре/, 'heb'],
];
const WORDS = [/ перв/g, / втор(ая|ое|ой|ого) /g, / трет/g, / четв[её]рт/g];

// Имена файлов латиницей: «kniga-ruf», «1-ya-tsarstv»
const LATIN = [['shch', 'щ'], ['ishod', 'исход'], ['sh', 'ш'], ['ch', 'ч'], ['zh', 'ж'], ['ts', 'ц'], ['kh', 'х'], ['ya', 'я'], ['yu', 'ю'], ...[...'abcdefghiklmnoprstuvyz'].map((c, i) => [c, [...'абцдефгхиклмнопрстувыз'][i]])];
function cyrillic(t) {
  if (/[а-я]/.test(t)) return t;
  t = t.replace(/([aeiou])y(?![au])/g, '$1й');
  for (const [a, b] of LATIN) t = t.replaceAll(a, b);
  return t;
}

/** id книги, 'none' для неканонической или null, если не ясно */
export function guessBook(name) {
  const t = ' ' + cyrillic(name.toLowerCase()).normalize('NFC').replace(/ё/g, 'е').replace(/[^а-я0-9]+/g, ' ').trim() + ' ';
  for (const [re, id] of RULES) {
    const m = re.exec(t);
    if (!m) continue;
    const before = t.slice(0, m.index + 1);
    // Номер книги: последнее из слов «первая…» либо цифра вплотную: «2 Царств», «2-е послание к …»
    const words = WORDS.flatMap((w, i) => [...before.matchAll(w)].map(x => [x.index, i + 1])).sort((a, b) => b[0] - a[0]);
    const digit = / ([1-4]) (?:(?:я|е|ая|ое) )?(?:(?:книга|послание|соборное|апостола|святого|ап|петра|павла|иоанна|к) )*$/.exec(before);
    const n = words[0]?.[1] ?? (digit ? +digit[1] : 0);
    if (id === 'ezr') return n > 1 ? NONE : 'ezr';
    if (!Array.isArray(id)) return id;
    if (id[0] === '1jn' && (/ (евангелие|от) /.test(before) || !n && !/ послани/.test(t))) return 'jhn';
    return id[n - 1] ?? null;
  }
  return null;
}
/** Сначала смотрим имя файла, затем папку, затем имя архива */
export const guessBookOf = (path, archive = '') => {
  for (const part of [...path.split('/').reverse(), archive]) { const id = guessBook(part.replace(AUDIO, '')); if (id) return id; }
  return null;
};
