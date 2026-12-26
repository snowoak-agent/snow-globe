// 把 src/ 打包成單一檔 index.html: 程式、樣式、字型全部內嵌,不連外部網路。
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import fontverter from 'fontverter';
import { Blob as FontBlob, Face } from 'harfbuzzjs';
import subsetFont from 'subset-font';
import config from './src/globe.config.js';

// 用 fileURLToPath 而不是 .pathname: Windows 與含中文的路徑才對得上
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFile(here(p), 'utf8');
const FONT = 'node_modules/@fontsource/';

// ---- 字型: 文楷分成一百多片,標點與漢字不在同一片,所以逐字找,只留用到的字 ----
const page = await read('src/index.html');
const chars = [...new Set(page.slice(page.indexOf('<body>')).replace(/<!--.*?-->/gs, '') + config.plaque)].filter((c) => c >= ' ');

async function slicesOf(family, weight) {
  const css = await read(`${FONT}${family}/${weight}.css`);
  const files = [...css.matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)[^}]*?unicode-range:\s*([^;}]+)/g)].map(([, file, ranges]) => ({
    file: `${FONT}${family}/${file}`,
    ranges: ranges.split(',').map((r) => r.trim().replace(/^u\+/i, '').split('-').map((n) => parseInt(n, 16))),
  }));
  if (!files.length) throw new Error(`讀不出 ${family} 的字型清單`);
  // 西文片排最前面: 好幾片都收了空白,只含空白的字型瀏覽器會拒收
  return files.sort((a, b) => /-latin-\d/.test(b.file) - /-latin-\d/.test(a.file));
}
const covered = new Map();
// 清單列的範圍比實際多,所以打開字型檔確認真的有這個字
async function has(file, char) {
  if (!covered.has(file)) {
    const data = await fontverter.convert(await readFile(here(file)), 'sfnt');
    covered.set(file, new Set(new Face(new FontBlob(new Uint8Array(data))).collectUnicodes()));
  }
  return covered.get(file).has(char);
}
const missing = new Set();
async function faces(name, family, weight, wanted) {
  const slices = await slicesOf(family, weight), groups = new Map();
  for (const char of wanted) {
    const n = char.codePointAt(0);
    let found;
    for (const { file, ranges } of slices) {
      if (ranges.some(([from, to = from]) => n >= from && n <= to) && await has(file, n)) { found = file; break; }
    }
    if (found) groups.set(found, [...(groups.get(found) ?? []), char]);
    else missing.add(char);
  }
  return Promise.all([...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(async ([file, list]) => {
    list.sort();
    const data = await subsetFont(await readFile(here(file)), list.join(''), { targetFormat: 'woff2' });
    const range = list.map((c) => 'U+' + c.codePointAt(0).toString(16)).join();
    return `@font-face{font-family:"${name}";font-weight:${weight};unicode-range:${range};src:url(data:font/woff2;base64,${data.toString('base64')}) format("woff2")}`;
  }));
}
const fonts = await faces('Globe Kai', 'lxgw-wenkai-tc', 400, chars);
if (missing.size) console.warn(`注意: 字型裡沒有這些字,會改用手機或電腦自己的字型: ${[...missing].join(' ')}`);

const bundled = await build({
  entryPoints: [here('src/main.js')], bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari15'],
  write: false, legalComments: 'none',
});
const script = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const comment = (text) => text.trim().replace(/--/g, '- -');
const licenses = `<!--
這個檔案由 build.mjs 產生,不要直接改;要改字請改 src/globe.config.js。

three.js
${comment(await read('node_modules/three/LICENSE'))}

LXGW WenKai TC (subset)
${comment(await read(FONT + 'lxgw-wenkai-tc/LICENSE'))}
-->`;

const css = await read('src/style.css');
// 用函式當取代值,內容裡的 $ 才不會被當成特殊記號
const html = page
  .replace('<!--LICENSES-->', () => licenses)
  .replace('/*STYLE*/', () => fonts.join('\n') + '\n' + css)
  .replace('/*SCRIPT*/', () => script);
await writeFile(here('index.html'), html);
console.log(`index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
