import { VERT, FRAG } from './shader.js';
import { elevation, riseSet, moonPhase, seasonAuto } from './sun.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id), DAY = 864e5, D = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), mul = (a, k) => a.map(x => x * k);

// ---------- настройки
const CITY = { auto: ['По часовому поясу'], berlin: ['Берлин', 52.52, 13.4], hamburg: ['Гамбург', 53.55, 10], koeln: ['Кёльн', 50.94, 6.96], frankfurt: ['Франкфурт', 50.11, 8.68], leipzig: ['Лейпциг', 51.34, 12.37], stuttgart: ['Штутгарт', 48.78, 9.18], muenchen: ['Мюнхен', 48.14, 11.58], wien: ['Вена', 48.21, 16.37], zuerich: ['Цюрих', 47.38, 8.54], kyiv: ['Киев', 50.45, 30.52], chisinau: ['Кишинёв', 47.01, 28.86], minsk: ['Минск', 53.9, 27.57], moskva: ['Москва', 55.75, 37.62], almaty: ['Алматы', 43.24, 76.9] };
const TZ = { 'Europe/Berlin': 'frankfurt', 'Europe/Vienna': 'wien', 'Europe/Zurich': 'zuerich', 'Europe/Kiev': 'kyiv', 'Europe/Kyiv': 'kyiv', 'Europe/Chisinau': 'chisinau', 'Europe/Minsk': 'minsk', 'Europe/Moscow': 'moskva', 'Asia/Almaty': 'almaty' };
const SEG = {
  season: ['Сезон', { auto: 'По календарю', 0: 'Зима', 1: 'Весна', 2: 'Лето', 3: 'Осень' }],
  weather: ['Погода', { auto: 'Меняется', clear: 'Ясно', cloud: 'Облачно', fall: 'Осадки' }],
  light: ['Лампы', { auto: 'Вечером', on: 'Горят', off: 'Погашены' }],
  flame: ['Огонь', { low: 'Тихий', mid: 'Ровный', high: 'Жаркий' }],
};
const S = { season: 'auto', weather: 'auto', light: 'auto', flame: 'mid', city: 'auto', music: .75, fire: .7, nature: .5 };
try { const o = JSON.parse(localStorage.kamin || '{}'); for (const k in S) if (typeof o[k] === typeof S[k]) S[k] = o[k]; } catch { }
for (const k in SEG) if (!(S[k] in SEG[k][1])) S[k] = Object.keys(SEG[k][1])[0]; if (!(S.city in CITY)) S.city = 'auto';
const save = () => { try { localStorage.kamin = JSON.stringify(S); } catch { } };
$('segs').innerHTML = Object.entries(SEG).map(([k, [n, o]]) => `<fieldset><legend>${n}</legend>${Object.entries(o).sort((a, b) => (b[0] === 'auto') - (a[0] === 'auto')).map(([v, t]) => `<label><input type="radio" name="${k}" id="${k}-${v}" value="${v}"${S[k] === v ? ' checked' : ''}>${t}</label>`).join('')}</fieldset>`).join('');
$('vols').innerHTML = [['music', 'Музыка'], ['fire', 'Треск огня'], ['nature', 'Природа']].map(([k, n]) => `<label for="v-${k}">${n}<input type="range" id="v-${k}" data-k="${k}" min="0" max="1" step=".01" value="${S[k]}"></label>`).join('');
$('city').innerHTML = Object.entries(CITY).map(([k, c]) => `<option value="${k}"${S.city === k ? ' selected' : ''}>${c[0]}</option>`).join('');
const place = () => { const k = S.city === 'auto' ? TZ[Intl.DateTimeFormat().resolvedOptions().timeZone] : S.city; return k ? CITY[k].slice(1) : [50, -new Date().getTimezoneOffset() / 4]; };

// ---------- время: реальное, выбранное вручную или ускоренное
let shift = 0, lapse = false, last = performance.now();
const now = () => Date.now() + shift;
const minutes = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
// при выборе другого сезона берём длину дня из его середины
const MID = [[0, 15], [3, 25], [6, 10], [9, 20]];
function sunTime() { const t = now(); if (S.season === 'auto') return t; const d = new Date(t), m = MID[+S.season]; return new Date(d.getFullYear(), m[0], m[1], d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()).getTime(); }

// ---------- палитра неба по высоте солнца: зенит, горизонт, рассеянный свет, солнце, заря
const K = [
  [-16, [.0045, .008, .021], [.011, .017, .036], [.010, .016, .034], [0, 0, 0], [0, 0, 0]],
  [-9, [.016, .034, .105], [.075, .085, .165], [.038, .055, .125], [0, 0, 0], [.10, .035, .03]],
  [-4, [.055, .11, .28], [.33, .23, .27], [.13, .15, .27], [.10, .03, .01], [.55, .20, .09]],
  [0, [.12, .20, .42], [.62, .40, .33], [.24, .24, .34], [1.0, .36, .12], [.80, .32, .10]],
  [5, [.16, .29, .56], [.72, .58, .46], [.32, .35, .46], [1.8, .95, .45], [.42, .20, .07]],
  [14, [.15, .33, .72], [.62, .74, .86], [.40, .48, .63], [2.1, 1.65, 1.15], [.08, .05, .02]],
  [40, [.105, .27, .66], [.56, .73, .90], [.44, .54, .71], [2.35, 2.1, 1.75], [0, 0, 0]]];
function pal(e) { let i = 0; while (i < K.length - 2 && e > K[i + 1][0]) i++; const t = clamp((e - K[i][0]) / (K[i + 1][0] - K[i][0])); return K[i].slice(1).map((c, j) => mix(c, K[i + 1][j + 1], t)); }
const FK = [0, .08, .2, .4, .6, .8, .92, 1];
const dir = (az, el) => [Math.sin(az * D) * Math.cos(el * D), Math.cos(az * D) * Math.cos(el * D), Math.sin(el * D)];
const hash = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const wx = { cover: null, rain: 0 }; let lampV = null, fireV = .2, dimV = 1;

function world(dt) {
  const t = sunTime(), [lat, lon] = place(), rs = riseSet(t, lat, lon), el = elevation(t, lat, lon), f = (t - rs.rise) / (rs.set - rs.rise);
  const sea = S.season === 'auto' ? seasonAuto(t) : [0, 0, 0, 0].map((_, i) => +(i === +S.season));
  // погода: спокойный случайный ряд по трёхчасовым отрезкам
  let c = 0, r = 0;
  if (S.weather === 'auto') { const n = Math.floor(now() / 108e5), a = hash(n); c = .12 + .5 * hash(n + .5); if (a < .22 + .2 * sea[0]) { r = .75; c = .8; } }
  else { c = { clear: .06, cloud: .72, fall: .85 }[S.weather]; r = S.weather === 'fall' ? 1 : 0; }
  const k = wx.cover === null ? 1 : 1 - Math.exp(-dt / 3); wx.cover = (wx.cover ?? c) + (c - (wx.cover ?? c)) * k; wx.rain += (r - wx.rain) * k;
  let [zen, hz, amb, sun, glow] = pal(el); const cv = wx.cover, g = sm(.45, .95, cv), gray = amb.reduce((a, b) => a + b) / 3;
  zen = mix(zen, [gray * .82, gray * .9, gray], g * .85); hz = mix(hz, [gray * 1.15, gray * 1.2, gray * 1.27], g * .8); amb = mix(amb, [gray * .95, gray, gray * 1.08], g * .7); sun = mul(sun, 1 - .9 * g); glow = mul(glow, 1 - .75 * g);
  const w = Array(8).fill(0), q = clamp(f); let i = 0; while (i < 6 && q > FK[i + 1]) i++; const u = (q - FK[i]) / (FK[i + 1] - FK[i]); w[i] = 1 - u; w[i + 1] = u;
  const az = f <= .5 ? -26 - 154 * Math.max(-.12, f) / .5 : 3 + 177 * Math.max(-.08, 1 - f) / .5;
  // луна: видна ночью, идёт слева направо над горами
  const night = 1 - sm(-13, -3, el), nl = DAY - (rs.set - rs.rise), nf = clamp((t > rs.noon ? t - rs.set : t - rs.set + DAY) / nl), ph = moonPhase(now()), lit = (1 - Math.cos(ph * 2 * Math.PI)) / 2;
  const mv = view.k === 'l' ? dir(-23 + 21 * nf, 12.2 + 3.2 * Math.sin(Math.PI * nf)) : dir(-14 + 13 * nf, 17 + 5 * Math.sin(Math.PI * nf));
  const moon = mul([.10, .135, .20], night * (.25 + .75 * lit) * (1 - .85 * g));
  const lOn = S.light === 'on' ? 1 : S.light === 'off' ? 0 : 1 - sm(-1, 9 + 6 * g, el); lampV = lampV === null ? lOn : lampV + (lOn - lampV) * (1 - Math.exp(-dt / 1.2));
  const fl = { low: .62, mid: 1, high: 1.35 }[S.flame]; fireV += (fl - fireV) * (1 - Math.exp(-dt / 2.5));
  const day = sm(-6, 10, el), th = sea[0] * .25 + sea[1] * .74 + sea[2] * .95 + sea[3] * .77;
  return { t, el, f, rs, sea, zen, hz, amb, sun, glow, moon, w, night, ph, lampV, day, g, th, sunD: dir(az, el), moonD: mv,
    room: mix(mul(amb, 8.2), mul([.34, .33, .31], day * 7), .35 * day).map((x, j) => x + moon[j] * 2.5 + sun[j] * .25), mist: clamp(.9 * Math.exp(-(((f - .07) / .12) ** 2)) * (.45 + .55 * sea[3]) + .18 * sea[3] + .3 * wx.rain + .12 * night) };
}

// ---------- WebGL
const cv = $('cv'), gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
const view = { k: '', geo: null }; let U, tex = {}, meta, quality = 1, epoch = 0;
const LAY = { m1: 'm1.jpg', m2: 'm2.jpg', sa: 'sa.jpg', sb: 'sb.jpg', sc: 'sc.jpg', mask: 'mask.png', iSky: 'sky.jpg', iSunL: 'sunL.jpg', iSunR: 'sunR.jpg', iFireL: 'fireL.jpg', iFireR: 'fireR.jpg', iLamp: 'lamp.jpg' };
const fail = m => { $('info').textContent = m; $('load').hidden = true; };
function program() {
  const p = gl.createProgram(); for (const [ty, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(ty); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const loc = {}; U = (n, ...v) => { const l = loc[n] ??= gl.getUniformLocation(p, n); gl['uniform' + v.length + 'f'](l, ...v); };
  Object.keys(LAY).forEach((n, i) => gl.uniform1i(gl.getUniformLocation(p, n), i));
}
async function load(k) {
  if (view.want === k) return; view.want = k; const names = Object.entries(LAY); let done = 0;
  const imgs = await Promise.all(names.map(async ([n, f]) => { const r = await fetch(`img/${k}_${f}`); if (!r.ok) throw Error(r.status); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); $('load').firstElementChild.style.width = ++done / names.length * 100 + '%'; return [n, b]; }));
  if (view.want !== k) return;
  imgs.forEach(([n, b], i) => { gl.activeTexture(gl.TEXTURE0 + i); if (tex[n]) gl.deleteTexture(tex[n]); gl.bindTexture(gl.TEXTURE_2D, tex[n] = gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, b); b.close?.(); for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v); gl.generateMipmap(gl.TEXTURE_2D); });
  view.k = k; view.geo = meta[k]; document.body.classList.add('ready');
}
// вид: у телефона и у широкого экрана своя съёмка комнаты
const CAM = { l: { a: 16 / 9, tan: Math.tan(30.5 * D), hor: .5 + .012 * 16 / 9, ext: [.02, .21, .635, .79], focus: .54 }, p: { a: .5, tan: Math.tan(18 * D), hor: .5 - .11 * .5, ext: [0, .27, .61, .59], focus: .52 } };
function resize() {
  const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 2) * quality, m = Math.min(1, 2200 / (Math.max(w, h) * d));
  cv.width = Math.max(2, w * d * m | 0); cv.height = Math.max(2, h * d * m | 0); gl.viewport(0, 0, cv.width, cv.height);
  load(w / h > .95 ? 'l' : 'p').catch(() => fail('Не загрузились слои сцены. Проверьте интернет и обновите страницу.'));
}
const ptr = { x: 0, y: 0, sx: 0, sy: 0 }; let slow = 0, fast = 0, frame = 0;
const n1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
function draw(ts) {
  requestAnimationFrame(draw); const gap = ts - last; if (gap < 30 && !window.__step) return; last = ts; const dt = Math.min(.25, gap / 1000);
  if (lapse) shift += dt * DAY / 120; if (!view.k || document.hidden) return;
  // подстройка чёткости под устройство
  if (gap > 48 && gap < 400) slow++; else slow = Math.max(0, slow - .4); if (slow > 30 && quality > .5) { quality *= .85; slow = 0; resize(); }
  const W = world(dt), g = view.geo, c = CAM[view.k], T = (ts / 1000 + epoch) % 4000, A = cv.width / cv.height; let cw = 1, chh = 1, cx = 0, cy = 0;
  if (A > c.a) { chh = c.a / A; cy = (1 - chh) * (view.k === 'p' ? .42 : .45); } else { cw = A / c.a; cx = clamp(c.focus - cw / 2, 0, 1 - cw); }
  ptr.sx += (ptr.x - ptr.sx) * .04; ptr.sy += (ptr.y - ptr.sy) * .04;
  U('crop', cx, cy, cw, chh); U('ext', ...c.ext); U('fireR', ...g.fire0, ...g.fire1); U('mug', ...g.mug); U('tanv', 2 * c.tan, 2 * c.tan / c.a); U('hor', c.hor); U('T', T); U('asp', c.a);
  U('par', ptr.sx * .006 + .0012 * Math.sin(T * .13), ptr.sy * .003);
  U('w01', ...W.w.slice(0, 4)); U('w23', ...W.w.slice(4)); U('sunD', ...W.sunD); U('moonD', ...W.moonD); U('sunC', ...mul(W.sun, 1)); U('zen', ...W.zen); U('hz', ...W.hz); U('amb', ...W.amb); U('glowC', ...W.glow); U('moonC', ...W.moon); U('roomC', ...W.room);
  U('sea', ...W.sea); U('snowTh', W.th); U('cover', wx.cover); U('rain', wx.rain); U('stars', W.night * (1 - W.g)); U('phase', W.ph); U('mist', W.mist); U('night', W.night); U('lights', (1 - sm(-7, 0, W.el)) * .9);
  const bell = (a, s) => Math.exp(-(((W.f - a) / s) ** 2)) * sm(-1, 3, W.el);
  U('sunLw', 1.5 * bell(.07, .07)); U('sunRw', 1.5 * bell(.93, .07));
  const fA = .78 + .30 * n1(T * 3.1) + .16 * n1(T * 8.7 + 9) + .10 * Math.sin(T * .7), fB = .78 + .30 * n1(T * 2.7 + 50) + .16 * n1(T * 9.3 + 70) + .10 * Math.sin(T * .53 + 2);
  U('fl', fA, fB); U('fire', fireV * (1 - .38 * W.day)); U('lamp', W.lampV * (.985 + .03 * n1(T * 5))); U('expo', 1); U('dim', dimV);
  const s = g.scale; U('sclA', s.sky, s.fireL, s.fireR, s.sunL); gl.uniform2f(U.s ??= gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM), 'sclB'), s.lamp, s.sunR);
  gl.drawArrays(gl.TRIANGLES, 0, 3); if (frame++ % 15 === 0) texts(W);
}

// ---------- надписи
const hm = t => new Date(t).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
function part(W) { const { f, el } = W; if (el < -6) return 'ночь'; if (f < 0) return 'рассвет'; if (f > 1) return 'сумерки'; if (el < 4) return f < .5 ? 'восход' : 'закат'; return f < .33 ? 'утро' : f < .72 ? 'день' : 'вечер'; }
function texts(W) {
  const p = part(W), q = W.sea.indexOf(Math.max(...W.sea)); $('clock').textContent = hm(now());
  const nx = W.t < W.rs.rise ? 'восход в ' + hm(W.rs.rise) : W.t < W.rs.set ? 'закат в ' + hm(W.rs.set) : 'солнце зашло в ' + hm(W.rs.set);
  $('info').textContent = `${['Зима', 'Весна', 'Лето', 'Осень'][q]}, ${p}, ${nx}`; if (document.activeElement !== $('tm') || lapse) $('tm').value = minutes(now());
  const a = minutes(W.rs.rise) / 14.4, b = minutes(W.rs.set) / 14.4; if (b > a) $('tm').style.setProperty('--trk', `linear-gradient(90deg,#2b3553 ${a - 5}%,#e8935a ${a}%,#f3d9ae ${a + 7}%,#f3d9ae ${b - 7}%,#e8935a ${b}%,#2b3553 ${b + 5}%)`);
  snd.mood = { ночь: 'night', рассвет: 'morning', восход: 'morning', утро: 'morning', день: 'day' }[p] || 'evening';
  const dry = 1 - wx.rain; snd.env = { birds: W.day * dry * (W.sea[1] + W.sea[2] * .7 + W.sea[3] * .2), crickets: (1 - W.day) * dry * (W.sea[2] + W.sea[3] * .2), wind: .25 + W.sea[0] * .6 + wx.rain * .4 + W.sea[3] * .3, rain: wx.rain * (1 - W.sea[0]) };
}

// ---------- управление
const snd = new Sound({ music: S.music, fire: S.fire, nature: S.nature }); let lock;
async function wake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { } }
function sound(on) { on ? snd.start().catch(() => { }) : snd.stop(); $('snd').setAttribute('aria-pressed', on); $('begin').hidden = true; if (on) { dimV = 1; wake(); } }
$('begin').onclick = () => sound(true); $('snd').onclick = () => sound(!snd.on);
document.addEventListener('visibilitychange', () => { if (!document.hidden && snd.on) { snd.ctx.resume(); wake(); } });
$('segs').onchange = e => { S[e.target.name] = e.target.value; save(); };
$('vols').oninput = e => { S[e.target.dataset.k] = +e.target.value; snd.set(e.target.dataset.k, +e.target.value); save(); };
$('city').onchange = e => { S.city = e.target.value; save(); };
const setLapse = v => { lapse = v; $('lapse').setAttribute('aria-pressed', v); };
$('tm').oninput = e => { setLapse(false); const d = new Date(); d.setHours(0, +e.target.value, 0, 0); shift = d - Date.now(); };
$('now').onclick = () => { setLapse(false); shift = 0; $('tm').value = minutes(now()); }; $('lapse').onclick = () => setLapse(!lapse);
$('set').onclick = () => { const o = $('panel').hidden; $('panel').hidden = !o; $('set').setAttribute('aria-expanded', o); $('begin').style.visibility = o ? 'hidden' : ''; };
// таймер сна: звук стихает, комната темнеет
const SL = [0, 15, 30, 60, 90]; let si = 0, off = 0;
$('slp').onclick = () => { si = (si + 1) % SL.length; off = si ? Date.now() + SL[si] * 6e4 : 0; dimV = 1; sleep(); };
function sleep() { const m = off ? Math.max(0, Math.ceil((off - Date.now()) / 6e4)) : 0; $('slp').lastElementChild.textContent = off ? m + ' мин' : ''; if (!off) return; const left = off - Date.now(); if (left < 6e4) dimV = clamp(left / 6e4, .04, 1); if (left <= 0) { off = si = 0; snd.stop(3); $('snd').setAttribute('aria-pressed', false); lock?.release?.(); $('slp').lastElementChild.textContent = ''; } }
setInterval(sleep, 1000);
const root = document.documentElement; if (!root.requestFullscreen) $('full').hidden = true; $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => { $('full').hidden = true; });
let idle; function awake() { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if ($('panel').hidden && $('begin').hidden && !document.activeElement?.matches(':focus-visible')) document.body.classList.add('idle'); }, 5000); if (!off && dimV < 1) dimV = 1; }
addEventListener('pointermove', e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = 1 - e.clientY / innerHeight * 2; awake(); }); addEventListener('pointerdown', awake);
addEventListener('keydown', e => { awake(); if (e.code === 'Escape' && !$('panel').hidden) $('set').click(); if (e.code === 'Space' && !e.target.matches('button,input,select')) { e.preventDefault(); sound(!snd.on); } });
cv.onclick = () => { if (!$('panel').hidden) $('set').click(); };

try {
  if (!gl) throw Error('webgl2'); program(); meta = await (await fetch('img/meta.json')).json(); epoch = Math.random() * 900;
  resize(); addEventListener('resize', resize); $('begin').hidden = false; requestAnimationFrame(draw); awake();
  cv.addEventListener('webglcontextlost', () => setTimeout(() => location.reload(), 800));
} catch (e) { console.error(e); fail('Этот браузер не поддерживает WebGL 2, поэтому сцена не запустится. Попробуйте свежие Safari, Chrome или Firefox.'); }
