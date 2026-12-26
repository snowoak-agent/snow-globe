// 雪花球的造型,全部用程式產生。長度單位: 玻璃球的半徑是 1,球心在原點。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from './shaders.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- 地形: 雪會落在 surface() 上,所以屋頂和樹的外形也在這裡 ----
const HOUSE = { x: 0.1, z: -0.06, turn: -0.3, w: 0.23, d: 0.17, wall: 0.21, rise: 0.19, over: 0.055, y: -0.4 };
const TREES = [
  [-0.40, -0.30, 0.86], [-0.63, 0.04, 0.60], [-0.15, -0.58, 0.98], [0.33, -0.60, 0.74],
  [0.66, -0.24, 0.52], [0.64, 0.22, 0.36], [-0.50, 0.42, 0.38], [-0.70, -0.30, 0.42],
];
const toHouse = (x, z) => {
  const c = Math.cos(HOUSE.turn), s = Math.sin(HOUSE.turn), dx = x - HOUSE.x, dz = z - HOUSE.z;
  return [c * dx - s * dz, s * dx + c * dz];
};
function ground(x, z) {
  const [u, w] = toHouse(x, z);
  const hills = 0.03 * Math.sin(2.6 * x + 0.6) * Math.cos(3.1 * z - 0.4) + 0.055 * smooth(0.45, 0.95, Math.hypot(x, z)) * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 3 + 1));
  const flat = smooth(0.24, 0.5, Math.hypot(u, w));
  const path = Math.exp(-(((u - 0.05 * Math.sin(w * 7)) / 0.045) ** 2)) * smooth(0.12, 0.2, w);
  return HOUSE.y + hills * flat - 0.02 * path;
}
export function surface(x, z) {
  let y = ground(x, z);
  const [u, w] = toHouse(x, z);
  if (Math.abs(u) < HOUSE.w + 0.04 && Math.abs(w) < HOUSE.d + HOUSE.over) {
    y = Math.max(y, HOUSE.y + HOUSE.wall + HOUSE.rise * (1 - Math.abs(w) / HOUSE.d) + 0.045);
  }
  for (const [tx, tz, h] of TREES) {
    const r = Math.hypot(x - tx, z - tz) / (h * 0.25);
    if (r < 1) y = Math.max(y, HOUSE.y + h * (0.98 - 0.8 * r));
  }
  return y;
}

// ---- 小工具: 每個零件塗上頂點顏色再合成一個幾何,整個場景只要畫一次 ----
function paint(geo, color, flat = false) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (flat) g.computeVertexNormals();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.color) {
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  return g;
}
const box = (w, h, d, x, y, z, color) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

function groundGeometry(skirt) {
  const rings = 44, around = 120, pos = [], color = [], index = [];
  const white = new THREE.Color('#e9f1ff'), blue = new THREE.Color('#a9c0ea'), deep = new THREE.Color('#33466f'), c = new THREE.Color();
  // 外圈接到玻璃內側,再沿著球面往下,底座上緣才不會看到空的
  const edge = (a) => { let r = 0.9; for (let i = 0; i < 8; i++) r = Math.sqrt(0.975 ** 2 - ground(Math.cos(a) * r, Math.sin(a) * r) ** 2); return r; };
  for (let j = skirt ? rings : 0, first = j; j <= (skirt ? rings + 6 : rings); j++) for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2, e = edge(a);
    let r = e * Math.min(1, j / rings), y = ground(Math.cos(a) * r, Math.sin(a) * r);
    if (j > rings) { y += (-0.58 - y) * ((j - rings) / 6); r = Math.sqrt(0.975 ** 2 - y * y); }
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    if (skirt) c.set('#8fa6d6').lerp(deep, (j - rings) / 6); else c.copy(white).lerp(blue, smooth(-0.37, -0.43, y));
    color.push(c.r, c.g, c.b);
    if (j > first && i) { const n = around + 1, p = (j - first) * n + i; index.push(p, p - n - 1, p - n, p, p - 1, p - n - 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index); g.computeVertexNormals();
  return paint(g);
}

function treeGeometry(h, rnd) {
  const parts = [paint(new THREE.CylinderGeometry(h * 0.025, h * 0.035, h * 0.2, 7).translate(0, h * 0.07, 0), '#3a271a')];
  const tiers = 6, around = 26, rows = 3;
  const deep = new THREE.Color('#0d3328'), leaf = new THREE.Color('#2c6b50'), snow = new THREE.Color('#eef4ff'), c = new THREE.Color();
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers, radius = h * 0.27 * (1 - k * 0.86), top = h * (0.42 + 0.58 * Math.pow((t + 1) / tiers, 0.95)), drop = h * (0.31 - k * 0.12);
    const pos = [], color = [], spin = rnd() * 6;
    const reach = Array.from({ length: around }, (_, i) => (i % 2 ? 0.74 : 1) * (0.88 + rnd() * 0.2)), load = reach.map(() => rnd());
    const at = (j, i) => {
      const n = i % around, a = (n / around) * Math.PI * 2 + spin, f = j / rows;
      const r = radius * f * (1 + (reach[n] - 1) * f);
      return [Math.cos(a) * r, top - drop * (f * 0.75 + f * f * 0.25) - (n % 2 ? 0 : h * 0.012 * f), Math.sin(a) * r];
    };
    const shade = (j, i) => {
      const n = i % around, f = j / rows;
      return c.copy(deep).lerp(leaf, f).lerp(snow, smooth(0.5, 0.85, load[n] * 0.75 + (n % 2 ? 0 : 0.22) * f + (j === 2 ? 0.12 : 0)));
    };
    const put = (j, i) => { pos.push(...at(j, i)); const s = shade(j, i); color.push(s.r, s.g, s.b); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
      put(j, i); put(j + 1, i + 1); put(j + 1, i);
      if (j) { put(j, i); put(j, i + 1); put(j + 1, i + 1); }
    }
    // 底面往內收,從低處看才不是空心的
    for (let i = 0; i < around; i++) {
      pos.push(...at(rows, i), ...at(rows, i + 1), 0, top - drop * 0.75, 0);
      for (let n = 0; n < 3; n++) color.push(deep.r * 0.6, deep.g * 0.6, deep.b * 0.6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    parts.push(paint(g, null, true));
  }
  return mergeGeometries(parts);
}

const WINDOWS = [   // 位置與朝向(以小屋為準): 前面兩扇、左右各一、後面一扇
  [-0.135, 0.115, 'front'], [0.135, 0.115, 'front'], [0, 0.115, 'left'], [0, 0.115, 'right'], [0.02, 0.115, 'back'],
];
const SIDE = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };
const onWall = (geo, [u, y, side], out) => geo.translate(u, y, (side === 'left' || side === 'right' ? HOUSE.w : HOUSE.d) + out).rotateY(SIDE[side]);

function houseGeometry(rnd) {
  const { w, d, wall, rise, over } = HOUSE, parts = [];
  const woods = ['#6d4529', '#7a4f30', '#623d24', '#85583a'], pick = () => woods[Math.floor(rnd() * woods.length)];
  parts.push(box(w * 2 - 0.02, wall, d * 2 - 0.02, 0, wall / 2, 0, '#4a2f1d'));
  const rows = 6, r = wall / rows / 2;
  for (let i = 0; i < rows; i++) {
    const y = r + i * r * 2;
    for (const s of [-1, 1]) {
      parts.push(paint(new THREE.CylinderGeometry(r, r, w * 2 + 0.05, 9).rotateZ(Math.PI / 2).translate(0, y, s * (d - 0.008)), pick()));
      parts.push(paint(new THREE.CylinderGeometry(r, r, d * 2 + 0.05, 9).rotateX(Math.PI / 2).translate(s * (w - 0.008), y, 0), pick()));
    }
  }
  // 山牆
  const gable = new THREE.Shape([[-d, 0], [d, 0], [0, rise]].map(([a, b]) => new THREE.Vector2(a, b)));
  parts.push(paint(new THREE.ExtrudeGeometry(gable, { depth: w * 2 - 0.02, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-w + 0.01, wall, 0), '#5a3821'));
  // 屋頂: 木板一層、雪一層;雪比較厚,邊緣是圓的
  const slope = rise / d, e = d + over, low = -over * slope;
  const band = (t, out) => {
    const s = new THREE.Shape();
    s.moveTo(-e - out, low - out * slope); s.lineTo(0, rise); s.lineTo(e + out, low - out * slope);
    s.quadraticCurveTo(e + out + t * 0.9, low + t * 0.4, e + out - t * 0.1, low + t * 1.25);
    s.quadraticCurveTo(t * 1.2, rise + t * 0.6, 0, rise + t * 1.25);
    s.quadraticCurveTo(-t * 1.2, rise + t * 0.6, -e - out + t * 0.1, low + t * 1.25);
    s.quadraticCurveTo(-e - out - t * 0.9, low + t * 0.4, -e - out, low - out * slope);
    return s;
  };
  const roof = (t, out, long, y, bevel, color) => {
    const g = new THREE.ExtrudeGeometry(band(t, out), { depth: long * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel * 1.6, bevelSegments: 4, curveSegments: 8 });
    return paint(g.translate(0, 0, -long).rotateY(Math.PI / 2).translate(0, wall + y, 0), color);
  };
  parts.push(roof(0.014, 0, w + 0.045, 0, 0, '#3f2818'), roof(0.03, 0.002, w + 0.035, 0.02, 0.01, '#f2f6ff'));
  // 冰柱
  for (const s of [-1, 1]) for (let i = 0; i < 13; i++) {
    const long = 0.014 + rnd() * 0.032, x = -w + (i + rnd() * 0.7) * (w * 2 / 13);
    parts.push(paint(new THREE.ConeGeometry(0.0055, long, 6).rotateX(Math.PI).translate(x, wall + low - long / 2 + 0.006, s * (e - 0.002)), '#d5e6ff'));
  }
  // 煙囪
  parts.push(box(0.062, 0.2, 0.062, 0.12, wall + 0.17, -0.07, '#6f625c'), box(0.076, 0.018, 0.076, 0.12, wall + 0.272, -0.07, '#574c48'));
  parts.push(paint(new THREE.SphereGeometry(0.041, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(0.12, wall + 0.28, -0.07), '#f2f6ff'));
  // 門、門檻、花圈
  parts.push(box(0.092, 0.165, 0.012, 0, 0.0825, d + 0.014, '#3b2415'), box(0.074, 0.148, 0.012, 0, 0.076, d + 0.02, '#8d2f25'));
  parts.push(box(0.13, 0.014, 0.05, 0, 0.007, d + 0.034, '#7b6a5e'));
  parts.push(paint(new THREE.SphereGeometry(0.005, 8, 6).translate(0.025, 0.07, d + 0.029), '#e8c06a'));
  parts.push(paint(new THREE.TorusGeometry(0.018, 0.0065, 7, 18).translate(0, 0.112, d + 0.029), '#1f5a3e'));
  parts.push(paint(new THREE.SphereGeometry(0.0055, 8, 6).translate(0, 0.095, d + 0.035), '#c93a35'));
  // 窗框與窗台的雪
  for (const at of WINDOWS) {
    const bar = (bw, bh, x, y, out, color, deep = 0.012) => parts.push(paint(onWall(new THREE.BoxGeometry(bw, bh, deep).translate(x, y, 0), at, out), color));
    for (const s of [-1, 1]) { bar(0.009, 0.092, s * 0.041, 0, 0.016, '#2f1c10'); bar(0.091, 0.009, 0, s * 0.0415, 0.016, '#2f1c10'); }
    bar(0.005, 0.08, 0, 0, 0.015, '#2f1c10', 0.008); bar(0.08, 0.005, 0, 0, 0.015, '#2f1c10', 0.008);
    bar(0.1, 0.012, 0, -0.049, 0.024, '#f2f6ff', 0.026);
  }
  return mergeGeometries(parts);
}

function fenceGeometry(rnd) {
  const parts = [];
  for (const [from, to] of [[0.5, 1.22], [1.82, 2.55]]) {
    const n = 5, spot = (i) => { const a = from + (i / (n - 1)) * (to - from), x = Math.cos(a) * 0.72, z = Math.sin(a) * 0.72; return V(x, ground(x, z), z); };
    for (let i = 0; i < n; i++) {
      const p = spot(i), h = 0.1 + rnd() * 0.012;
      parts.push(box(0.018, h, 0.018, p.x, p.y + h / 2 - 0.01, p.z, '#5b3b25'));
      parts.push(paint(new THREE.SphereGeometry(0.014, 8, 6).scale(1, 0.7, 1).translate(p.x, p.y + h - 0.008, p.z), '#f2f6ff'));
      if (!i) continue;
      const q = spot(i - 1), long = p.distanceTo(q);
      for (const y of [0.032, 0.066]) {
        const m = new THREE.Matrix4().lookAt(p, q, V(0, 1, 0)).setPosition(p.clone().add(q).multiplyScalar(0.5).add(V(0, y, 0)));
        parts.push(paint(new THREE.BoxGeometry(0.008, 0.013, long).applyMatrix4(m), '#6d4a30'));
      }
    }
  }
  return mergeGeometries(parts);
}

// ---- 貼圖 ----
function canvasTexture(w, h, draw, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function woodTexture(rnd) {
  const t = canvasTexture(2048, 256, (g, w, h) => {
    g.fillStyle = '#6a3c20'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      // 波形的週期是整數,繞一圈接得起來
      const y = rnd() * h, a = 2 + rnd() * 5, n = 1 + Math.floor(rnd() * 3), p = rnd() * 6, dark = rnd() < 0.62;
      g.strokeStyle = dark ? `rgba(38,17,8,${0.08 + rnd() * 0.3})` : `rgba(190,120,66,${0.05 + rnd() * 0.16})`;
      g.lineWidth = 0.6 + rnd() * 2.6; g.beginPath();
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + a * Math.sin((x / w) * Math.PI * 2 * n + p) + 1.5 * Math.sin((x / w) * Math.PI * 2 * 7 + p * 2));
      g.stroke();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
const plaqueTexture = (text, ink, back) => canvasTexture(1024, 192, (g, w, h) => {
  g.fillStyle = back; g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = ink; g.lineWidth = 4; g.strokeRect(16, 16, w - 32, h - 32);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 104;
  do { g.font = `400 ${size}px "Globe Kai", "LXGW WenKai TC", "Kaiti TC", "DFKai-SB", serif`; size -= 4; } while (g.measureText(text).width > w - 110 && size > 30);
  g.fillText(text, w / 2, h / 2 + 4);
}, ink !== '#000');

// 金屬與木頭上的反光來自這間看不見的攝影棚
export function studio(renderer) {
  const room = new THREE.Scene(), gen = new THREE.PMREMGenerator(renderer), used = [];
  room.background = new THREE.Color('#0b1428');
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); used.push(m.geometry, m.material);
  };
  panel('#cfe0ff', 7, 4, 5, -6, 5, 5);
  panel('#ffbe7a', 7, 2, 5, 7, 1, 4);
  panel('#7f9fdf', 3, 7, 2, 0, 4, -7);
  const map = gen.fromScene(room, 0.02).texture;
  gen.dispose(); used.forEach((u) => u.dispose());
  return map;
}

// ---- 組起來 ----
export function buildGlobe({ plaque, snow, rnd }) {
  const world = new THREE.Group(), globe = new THREE.Group();
  world.add(globe);

  // 球內
  const house = houseGeometry(rnd).rotateY(HOUSE.turn).translate(HOUSE.x, HOUSE.y, HOUSE.z);
  const trees = TREES.map(([x, z, h]) => treeGeometry(h, rnd).translate(x, ground(x, z) - 0.01, z));
  const solid = new THREE.Mesh(mergeGeometries([groundGeometry(), house, fenceGeometry(rnd), ...trees]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.35 }));
  solid.castShadow = solid.receiveShadow = true;
  globe.add(solid, new THREE.Mesh(groundGeometry(true), new THREE.MeshBasicMaterial({ vertexColors: true })));

  const place = (g) => g.rotateY(HOUSE.turn).translate(HOUSE.x, HOUSE.y, HOUSE.z);
  const panes = mergeGeometries(WINDOWS.map((at) => place(onWall(new THREE.PlaneGeometry(0.08, 0.08), at, 0.0135))));
  const halos = mergeGeometries(WINDOWS.map((at) => place(onWall(new THREE.PlaneGeometry(0.3, 0.3), at, 0.032))));
  globe.add(new THREE.Mesh(panes, new THREE.ShaderMaterial({ vertexShader: G.uvVertex, fragmentShader: G.paneFragment })));
  const halo = new THREE.Mesh(halos, new THREE.ShaderMaterial({ vertexShader: G.uvVertex, fragmentShader: G.haloFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.renderOrder = 3;
  globe.add(halo);
  for (const [u, y, w, power] of [[0, 0.1, HOUSE.d + 0.12, 0.42], [HOUSE.w + 0.1, 0.1, 0, 0.22], [-HOUSE.w - 0.1, 0.1, 0, 0.22], [0.02, 0.1, -HOUSE.d - 0.1, 0.22]]) {
    const lamp = new THREE.PointLight('#ff9d45', power, 0.9, 1.6);
    lamp.position.set(u, y, w).applyAxisAngle(V(0, 1, 0), HOUSE.turn).add(V(HOUSE.x, HOUSE.y, HOUSE.z));
    globe.add(lamp);
  }

  // 雪片
  const count = snow.pos.length / 3, sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) sizes[i] = 0.011 + rnd() * rnd() * 0.016;
  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute('position', new THREE.BufferAttribute(snow.pos, 3).setUsage(THREE.DynamicDrawUsage));
  flakes.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const scale = { value: 1 };
  const points = new THREE.Points(flakes, new THREE.ShaderMaterial({ uniforms: { uScale: scale }, vertexShader: G.flakeVertex, fragmentShader: G.flakeFragment, transparent: true, depthWrite: false }));
  points.frustumCulled = false; points.renderOrder = 5;
  globe.add(points);

  // 玻璃: 先畫遠的那一面,最後畫近的這一面;反光固定在房間裡,不跟著球轉
  const glass = new THREE.SphereGeometry(1, 96, 64, 0, Math.PI * 2, 0, Math.acos(-0.53));
  for (const [side, order, front] of [[THREE.BackSide, 1, 0], [THREE.FrontSide, 10, 1]]) {
    const m = new THREE.Mesh(glass, new THREE.ShaderMaterial({ uniforms: { uFront: { value: front } }, vertexShader: G.glassVertex, fragmentShader: G.glassFragment, side, transparent: true, depthWrite: false, premultipliedAlpha: true }));
    m.renderOrder = order;
    world.add(m);
  }

  // 底座
  const profile = [[0, -0.96], [1.04, -0.96], [1.06, -0.945], [1.06, -0.9], [1.045, -0.88], [1.02, -0.87], [1.005, -0.84], [0.975, -0.69], [0.96, -0.645], [0.93, -0.605], [0.905, -0.575], [0.87, -0.56], [0.76, -0.56]].map(([r, y]) => new THREE.Vector2(r, y));
  const wood = new THREE.Mesh(new THREE.LatheGeometry(profile, 128), new THREE.MeshPhysicalMaterial({ map: woodTexture(rnd), roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.25 }));
  const brass = new THREE.MeshStandardMaterial({ color: '#d2a052', metalness: 1, roughness: 0.27 });
  const ring = (r, tube, y) => paint(new THREE.TorusGeometry(r, tube, 16, 128).rotateX(Math.PI / 2).translate(0, y, 0), '#fff');
  const rings = new THREE.Mesh(mergeGeometries([ring(0.866, 0.03, -0.535), ring(1.015, 0.013, -0.868)]), brass);
  globe.add(wood, rings);
  if (plaque) {
    const wide = 0.72;
    const plate = new THREE.CylinderGeometry(0.985, 1.011, 0.125, 48, 1, true, -wide / 2, wide).translate(0, -0.763, 0);
    globe.add(new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ map: plaqueTexture(plaque, '#3a2208', '#dcae62'), bumpMap: plaqueTexture(plaque, '#000', '#fff'), bumpScale: 2, metalness: 0.75, roughness: 0.36 })));
  }

  return { world, globe, flakes, scale };
}

export function buildRoom(rnd) {
  const room = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({ vertexShader: G.roomVertex, fragmentShader: G.skyFragment, side: THREE.BackSide, depthWrite: false }));
  sky.renderOrder = -3;
  const table = new THREE.Mesh(new THREE.CircleGeometry(12, 96).rotateX(-Math.PI / 2).translate(0, -0.961, 0), new THREE.ShaderMaterial({ vertexShader: G.roomVertex, fragmentShader: G.tableFragment, transparent: true, depthWrite: false }));
  table.renderOrder = -1;
  // 遠處失焦的燈火
  const lights = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: G.bokehVertex, fragmentShader: G.bokehFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 34);
  const tones = ['#ff9a3c', '#4a78e8', '#ffb04e', '#3d62c8'];
  for (let i = 0; i < lights.count; i++) {
    const s = 0.22 + rnd() * 0.5;
    lights.setMatrixAt(i, new THREE.Matrix4().makeScale(s, s, s).setPosition((rnd() - 0.5) * (i % 2 ? 34 : 13), -0.5 + rnd() * 8, -18 - rnd() * 8));
    lights.setColorAt(i, new THREE.Color(tones[i % 4]).multiplyScalar(0.03 + rnd() * 0.06));
  }
  lights.frustumCulled = false; lights.renderOrder = -2;
  const moon = new THREE.DirectionalLight('#a9c4ff', 1.5);
  moon.position.set(-2.6, 3.6, 2.6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -1.05, right: 1.05, top: 1.05, bottom: -1.05, near: 2.5, far: 7.5 });
  moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.012;
  const back = new THREE.DirectionalLight('#6f8fe0', 0.9);
  back.position.set(3, 2, -4);
  room.add(sky, table, lights, moon, back, new THREE.HemisphereLight('#7f9ce0', '#2c2436', 0.5));
  return room;
}
