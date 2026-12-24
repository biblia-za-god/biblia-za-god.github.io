// Рисует иконки из SVG. Нужен Playwright с Chromium: node tools/make-icons.mjs [файл для просмотра]
// После смены иконки обновите и картинку-превью: node tools/make-about.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><defs>
<radialGradient id="sky" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="#93afc4"/><stop offset="1" stop-color="#4f718c"/></radialGradient>
<linearGradient id="silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfe"/><stop offset="1" stop-color="#c3cad3"/></linearGradient>
<linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="32" x2="0" y2="60"><stop offset="0" stop-color="#dba83c"/><stop offset="1" stop-color="#a87017"/></linearGradient></defs>
<rect width="100" height="100" fill="url(#sky)"/>
<g transform="translate(50 50) scale(${k}) translate(-50 -50)"><path d="M50 32C41 25 29 23 16 23v48c13 0 25 2 34 9 9-7 21-9 34-9V23c-13 0-25 2-34 9z" fill="url(#silver)"/>
<path d="M50 32v48" stroke="#4f6b83" stroke-width="2.5"/><path d="M67 34v24M59.500 42h15" stroke="url(#gold)" stroke-width="4.600" stroke-linecap="round"/></g></svg>`;
const b = await chromium.launch();
await Promise.all([['icon-192', 192, .95], ['icon-512', 512, .95], ['icon-maskable-512', 512, .75], ['apple-touch-icon', 180, .9]].map(async ([name, size, k]) => {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(k)}`);
  await p.screenshot({ path: new URL(`../site/icons/${name}.png`, import.meta.url).pathname });
}));
if (process.argv[2]) {
  const p = await b.newPage({ viewport: { width: 560, height: 330 }, deviceScaleFactor: 2 });
  await p.setContent(`<style>*{margin:0}body{display:flex;align-items:center;justify-content:space-around;height:330px;background:linear-gradient(135deg,#f3d9a8,#fbf3e0)}i{display:block;overflow:hidden;box-shadow:0 3px 14px #0003}</style><i style="width:240px;height:240px;border-radius:54px">${svg(.9)}</i><i style="width:64px;height:64px;border-radius:14px">${svg(.9)}</i>`);
  await p.screenshot({ path: process.argv[2] });
}
await b.close();
