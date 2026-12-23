// Рисует иконки из SVG. Нужен Playwright с Chromium: node tools/make-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#1d5f59"/>
<g transform="translate(50 50) scale(${k}) translate(-50 -50)"><path d="M50 32C41 25 29 23 16 23v48c13 0 25 2 34 9 9-7 21-9 34-9V23c-13 0-25 2-34 9z" fill="#f6f7f4"/>
<path d="M50 32v48" stroke="#1d5f59" stroke-width="2.5"/><path d="M67 34v24M59.500 42h15" stroke="#1d5f59" stroke-width="4" stroke-linecap="round"/></g></svg>`;
const b = await chromium.launch();
for (const [name, size, k] of [['icon-192', 192, .95], ['icon-512', 512, .95], ['icon-maskable-512', 512, .75], ['apple-touch-icon', 180, .9]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(k)}`);
  await p.screenshot({ path: new URL(`../site/icons/${name}.png`, import.meta.url).pathname });
}
await b.close();
