// 用 Playwright 開 index.html,實際拖曳、搖晃、按鍵,逐個尺寸檢查並擷圖。
// 用法: node check.mjs <輸出目錄> [尺寸名稱,用逗號分隔]
// Playwright 不列為相依: 用環境裡已經裝好的那一份。
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [out, only] = process.argv.slice(2);
if (!out) { console.error('用法: node check.mjs <輸出目錄> [尺寸名稱]'); process.exit(2); }
await mkdir(out, { recursive: true });
const sizes = [
  ['phone', 390, 844, 2], ['small', 320, 568, 2], ['pane', 720, 900, 1], ['desktop', 1440, 900, 1], ['landscape', 844, 390, 2],
].filter(([name]) => !only || only.split(',').includes(name));
const url = new URL('index.html', import.meta.url).href;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const report = (name, problems) => { bad += problems.length; console.log(`${name}: ${problems.length ? problems.join(' | ') : '沒有問題'}`); };

// 容器用 CPU 算圖,很慢: 每格的時間固定成 1/30 秒,由這裡一格一格推進,只有擷圖的那一格才真的畫
const FPS = 30;
function manual() {
  window.__holdQuality = true;
  window.__draw = true;
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const real = WebGL2RenderingContext.prototype[f];
    WebGL2RenderingContext.prototype[f] = function (...a) { if (window.__draw) real.apply(this, a); };
  }
  let next = null, t = 0;
  window.requestAnimationFrame = (f) => { next = f; return 1; };
  window.__step = (n, fps) => { for (let i = 0; i < n && next; i++) { const f = next; next = null; f((t += 1000 / fps)); } };
}

async function open(name, options, init = manual) {
  const context = await browser.newContext({ offline: true, ...options });
  const page = await context.newPage(), problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && problems.push(`連外: ${r.url()}`));
  if (init) await page.addInitScript(init);
  await page.goto(url);
  const state = () => page.evaluate(() => window.snowGlobe());
  const run = (seconds) => page.evaluate(([n, fps]) => { window.__draw = false; window.__step(n, fps); }, [Math.round(seconds * FPS), FPS]);
  const shot = async (step) => {
    // 畫完的同一個工作裡就讀出來,否則畫布可能已經清空
    await page.evaluate((fps) => new Promise((done) => { window.__draw = true; window.__step(1, fps); setTimeout(done, 50); }), FPS);
    await page.screenshot({ path: `${out}/${name}-${step}.png`, timeout: 120000 });
  };
  const expect = (ok, what) => { if (!ok) problems.push(what); };
  return { page, problems, state, run, shot, expect, close: () => context.close() };
}

for (const [name, width, height, deviceScaleFactor] of sizes) {
  const { page, problems, state, run, shot, expect, close } = await open(name, { viewport: { width, height }, deviceScaleFactor });
  await page.waitForFunction(() => window.snowGlobe);
  await run(0.1);
  expect(await page.evaluate(() => [...document.querySelectorAll('main > *:not([hidden])')].every((e) => {
    const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight;
  }) && document.documentElement.scrollWidth <= innerWidth), '文字或按鈕超出畫面');
  await run(1.4); await shot('1-open');

  // 等雪落定
  await run(16);
  let now = await state();
  expect(now.air === 0, `16 秒後還有 ${now.air} 片雪在飄`);
  await shot('2-settled');

  // 慢慢拖: 會轉、雪不揚起
  const x = width / 2, y = height * 0.4;
  const drag = async (dx, dy, steps) => {
    await page.mouse.move(x - dx / 2, y - dy / 2); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(x - dx / 2 + (dx * i) / steps, y - dy / 2 + (dy * i) / steps); await run(1 / FPS); }
    await page.mouse.up();
  };
  let before = await state();
  await drag(100, 0, 40);
  now = await state();
  expect(Math.abs(now.yaw - before.yaw - 0.85) < 0.1, `慢慢拖 100 像素,轉了 ${(now.yaw - before.yaw).toFixed(2)} 弧度`);
  expect(now.air === 0, '慢慢拖,雪也揚起了');

  // 快速甩: 雪揚起、放手後有慣性;甩得更快,揚得更高
  await drag(120, 0, 9); before = await state(); await run(0.5);
  now = await state();
  expect(now.yaw - before.yaw > 0.3, '放手後沒有慣性');
  await run(0.7); const mild = await state(); await run(16);
  await drag(240, 0, 7); await run(1.2); const wild = await state();
  expect(mild.air > 0 && wild.air > mild.air && wild.stir > mild.stir, `輕甩 ${mild.air} 片、猛甩 ${wild.air} 片,沒有越猛越多`);
  await shot('3-flick'); await run(16);

  // 高低有界限
  await drag(0, height * 0.6, 60); await drag(0, height * 0.6, 60); const high = (await state()).pitch; await shot('4-high');
  for (let i = 0; i < 3; i++) await drag(0, -height * 0.6, 60);
  const low = (await state()).pitch; await shot('5-low');
  expect(high <= 0.721 && high > 0.6 && low >= 0.029 && low < 0.1, `鏡頭高低 ${low.toFixed(2)}–${high.toFixed(2)} 不在範圍內`);

  // 按鍵與按鈕
  before = await state(); await page.keyboard.down('ArrowRight'); await run(0.5); await page.keyboard.up('ArrowRight');
  expect((await state()).yaw - before.yaw > 0.4, '方向鍵沒有轉動');
  await page.keyboard.down('ArrowUp'); await run(0.35); await page.keyboard.up('ArrowUp');
  await run(12); await page.click('#shake'); await run(0.25); await shot('6-shake'); await run(1.1);
  now = await state(); await shot('7-storm');
  expect(now.air > 1200 && now.top > 0.6, `搖一搖只揚起 ${now.air} 片,最高 ${now.top.toFixed(2)}`);
  let landed = 1.35, worst = now.worst;
  while (landed < 25 && (now = await state()).air > 75) { await run(0.5); landed += 0.5; worst = Math.max(worst, now.worst); }
  expect(landed >= 6 && landed <= 14, `搖完 ${landed.toFixed(1)} 秒才落定 95%`);
  expect(worst < 0.98, `雪跑到玻璃外 ${worst.toFixed(3)}`);
  report(`${name} ${width}x${height}(搖完 ${landed.toFixed(1)} 秒落定 95%)`, problems);
  await close();
}

{ // 減少動態效果: 不自己轉、不晃,拖曳仍可用
  const { page, problems, state, run, expect, close } = await open('calm', { reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await page.waitForFunction(() => window.snowGlobe);
  await run(3); const s = await state();
  expect(s.yaw === 0 && s.air === 0, '減少動態效果時仍自己在動');
  await page.click('#shake'); await run(0.5); expect((await state()).air > 0, '按鈕沒有揚起雪');
  report('減少動態效果', problems); await close();
}
// 解析度: 更新率被限在 30 格時不該變糊;真的算不動(時間隨像素數變)時要降,並停在有變快的那一級
for (const [name, cost, best] of [['更新率限在 30 格', () => 1000 / 30, 1], ['算不動', (q) => 60 * q * q, 0.5], ['算不動又限在 30 格', (q) => Math.max(1000 / 30, 60 * q * q), 0.7]]) {
  const { page, problems, expect, close } = await open(name, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.waitForFunction(() => window.snowGlobe);
  const [full, now] = await page.evaluate((cost) => {
    const ms = eval(cost);
    window.__holdQuality = window.__draw = false;
    const c = document.getElementById('scene'), before = c.width;
    for (let i = 0; i < 400; i++) window.__step(1, 1000 / ms(c.width / before));
    return [before, c.width];
  }, String(cost));
  expect(Math.abs(now / full - best) < 0.01, `畫布寬 ${full} 變成 ${now},應該是 ${best} 倍`);
  report(name, problems); await close();
}
for (const [name, options, init] of [
  ['不執行 JavaScript', { javaScriptEnabled: false }, null],
  ['沒有 WebGL', {}, () => { HTMLCanvasElement.prototype.getContext = () => null; }],
]) {
  const { page, problems, expect, close } = await open(name, { viewport: { width: 390, height: 844 }, ...options }, init);
  await page.waitForTimeout(300);
  expect(await page.isVisible('#plain') && !(await page.isVisible('#shake')), '沒有顯示替代文字,或按鈕還在');
  // 沒有 WebGL 時,three 與本頁本來就會各報一次
  report(name, init ? problems.filter((p) => !/WebGL|立體畫面/.test(p)) : problems); await close();
}
await browser.close();
process.exit(bad ? 1 : 0);
