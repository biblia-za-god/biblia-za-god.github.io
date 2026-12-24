// Рисует иконки из SVG. Нужен Playwright с Chromium: node tools/make-icons.mjs [файл для сравнения цветов]
// После смены иконки обновите и картинку-превью: node tools/make-about.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const SILVER = { cover: ['#fafbfc', '#b4bcc6'], back: '#66717e', fold: '#8b95a1', cross: ['#e3b44c', '#ac751d'] };
const LEATHER = { cover: ['#93655a', '#5f3a31'], back: '#5a372e', fold: '#5a372e', cross: ['#ecd2a0', '#c79a55'] };
const svg = (k, c = SILVER) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><defs>
<radialGradient id="sky" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="#a9c0d2"/><stop offset="1" stop-color="#5f7f99"/></radialGradient>
<linearGradient id="cover" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.cover[0]}"/><stop offset="1" stop-color="${c.cover[1]}"/></linearGradient>
<linearGradient id="cross" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.cross[0]}"/><stop offset="1" stop-color="${c.cross[1]}"/></linearGradient></defs>
<rect width="100" height="100" fill="url(#sky)"/><g transform="translate(50 50) scale(${k}) translate(-51.500 -49.500)">
<path d="M31 14h44a3 3 0 0 1 3 3v65a3 3 0 0 1-3 3H31a6 6 0 0 1-6-6V20a6 6 0 0 1 6-6z" fill="${c.back}"/>
<path d="M31 76.500h45v5.500H31a2.750 2.750 0 0 1 0-5.500z" fill="#f8f3ea"/>
<path d="M31 14h44a3 3 0 0 1 3 3v59.500H31a6 6 0 0 0-6 4V20a6 6 0 0 1 6-6z" fill="url(#cover)"/>
<path d="M33 14v62.500" stroke="${c.fold}" stroke-width="1.300" opacity=".7"/>
<path d="M53 27h5v9.500h8.500v5H58V63h-5V41.500h-8.500v-5H53z" fill="url(#cross)"/></g></svg>`;
const b = await chromium.launch();
await Promise.all([['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, .8], ['apple-touch-icon', 180, 1]].map(async ([name, size, k]) => {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(k)}`);
  await p.screenshot({ path: new URL(`../site/icons/${name}.png`, import.meta.url).pathname });
}));
if (process.argv[2]) {
  const p = await b.newPage({ viewport: { width: 900, height: 420 }, deviceScaleFactor: 2 });
  // id градиентов не должны пересекаться между двумя рисунками
  const two = [['Серебряная', SILVER, 'a'], ['Коричневая', LEATHER, 'b']].map(([n, c, s]) => [n, svg(1, c).replace(/(id="|url\(#)(\w+)/g, `$1$2${s}`)]);
  await p.setContent(`<style>*{margin:0;box-sizing:border-box}body{font:600 24px Inter,system-ui;padding:36px;display:flex;justify-content:space-around;background:#fff}div{text-align:center}i{display:block;overflow:hidden;box-shadow:0 3px 14px #0003;margin:0 auto 14px}.l{width:230px;height:230px;border-radius:52px}.s{width:64px;height:64px;border-radius:14px}</style>${two.map(([n, x]) => `<div><i class="l">${x}</i>${n}<i class="s" style="margin-top:14px">${x}</i></div>`).join('')}`);
  await p.screenshot({ path: process.argv[2] });
}
await b.close();
