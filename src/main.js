import * as THREE from 'three';
import config from './globe.config.js';
import { buildGlobe, buildRoom, studio, surface } from './scene.js';
import { makeSnow } from './snow.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLAKES = 1500;
const IDLE = calm ? 0 : 0.1;                  // 沒人碰的時候每秒轉幾弧度
const PITCH = [0.03, 0.72];                   // 鏡頭高低的範圍,不會鑽到桌面下
const clamp = THREE.MathUtils.clamp;

// 固定種子: 每次打開都是同一顆球
function random(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

try {
  const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
  if (config.plaque) await document.fonts.load('400 100px "Globe Kai"', config.plaque).catch(() => {});
  start(renderer);
} catch (error) {
  console.warn('立體畫面無法顯示', error);
  $('scene').hidden = $('hint').hidden = $('shake').hidden = true;
  $('plain').hidden = false;
}

function start(renderer) {
  const canvas = renderer.domElement, rnd = random(20261225);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.5, 120);
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.7;
  // 手機切到背景可能丟失繪圖環境: three 會重建其餘的,只有反射貼圖要重畫
  canvas.addEventListener('webglcontextrestored', () => { scene.environment = studio(renderer); });
  const snow = makeSnow(FLAKES, surface, rnd);
  const { world, globe, flakes, scale } = buildGlobe({ plaque: config.plaque, snow, rnd });
  scene.add(world, buildRoom(rnd));

  let yaw = 0, spin = IDLE, pitch = 0.2, shake = 0, drag = null, moveX = 0, moveY = 0;
  const keys = new Set();

  function stirUp() { shake = 1; snow.push(1.25); }
  $('shake').addEventListener('click', stirUp);
  if (!calm) snow.push(0.9);

  const touched = () => $('hint').classList.add('done');
  canvas.addEventListener('pointerdown', (e) => {
    if (drag !== null || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    moveX += e.clientX - drag.x; moveY += e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    touched();
  });
  const release = (e) => { if (drag?.id === e.pointerId) drag = null; };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, release);
  addEventListener('keydown', (e) => {
    if (!e.key.startsWith('Arrow') || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.key); touched(); e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.key));
  addEventListener('blur', () => keys.clear());

  // ---- 畫面大小: 球要落在按鈕上方那塊區域的正中央 ----
  let quality = 1, distance = 6;
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    const ratio = quality * Math.min(devicePixelRatio || 1, 2, Math.sqrt(4e6 / (w * h)));
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    const wide = w >= h && h <= 520, low = wide ? 0 : 104, room = h - low;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    distance = (Math.max((wide ? 2.95 : 2.72) / room, 2.4 / w) * h) / 2 / half;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, low / 2, w, h);
    scale.value = (h * ratio) / (2 * half);
  }
  addEventListener('resize', resize);
  resize();

  function update(dt) {
    // 轉動: 拖曳時跟著手指,放手後帶著慣性慢慢回到閒置的速度
    const turn = (keys.has('ArrowRight') - keys.has('ArrowLeft')) * 2.2;
    let fast = 0;
    if (drag || moveX || moveY) {
      const now = clamp((moveX * 0.0085) / dt, -14, 14);
      spin += (now - spin) * (1 - Math.exp(-dt * 22));
      yaw += moveX * 0.0085;
      pitch += moveY * 0.004;
      fast = Math.abs(moveY * 0.0085) / dt;
      moveX = moveY = 0;
    } else {
      spin += ((turn || IDLE) - spin) * (1 - Math.exp(-dt * (turn ? 6 : 1.3)));
      yaw += spin * dt;
    }
    pitch = clamp(pitch + (keys.has('ArrowUp') - keys.has('ArrowDown')) * dt * 0.7, ...PITCH);
    // 轉得越猛,雪揚得越高
    const force = Math.max(Math.abs(spin), Math.min(fast, 14));
    if (force > 2.6) snow.push(0.2 + (force - 2.6) * 0.115);
    snow.step(dt, spin);
    flakes.attributes.position.needsUpdate = true;

    shake = Math.max(0, shake - dt / 0.9);
    const swing = calm ? 0 : shake * shake, t = (1 - shake) * 26;
    world.position.set(Math.sin(t) * 0.07 * swing, Math.abs(Math.sin(t * 0.7)) * 0.05 * swing, 0);
    world.rotation.z = Math.sin(t + 0.5) * 0.09 * swing;
    globe.rotation.y = yaw;
    camera.position.set(0, -0.08 + Math.sin(pitch) * distance, Math.cos(pitch) * distance);
    camera.lookAt(0, -0.08, 0);
  }

  // 太慢就降解析度。降了卻沒變快,表示是更新率本來就被限制(例如省電模式),就退回前一級、不再降
  let last = 0, slow = 0, seen = 0, trial = 0, before = 1;
  function watch(ms) {
    if (window.__holdQuality || ms > 400) return;
    seen++; slow += ms;
    if (seen < 50) return;
    const average = slow / seen;
    seen = slow = 0;
    if (trial < 0) return;
    if (trial && average > trial * 0.92) { quality = before; trial = -1; resize(); return; }
    trial = 0;
    if (average > 26 && quality > 0.5) { trial = average; before = quality; quality = Math.max(0.5, quality * 0.7); resize(); }
  }
  renderer.setAnimationLoop((now) => {
    const ms = last ? now - last : 16;
    last = now;
    watch(ms);
    update(clamp(ms / 1000, 0.001, 0.07));
    renderer.render(scene, camera);
  });
  // 給 check.mjs 讀狀態
  window.snowGlobe = () => ({ yaw, pitch, spin, ...snow.state() });
}
