// 著色程式。輸出一律先過 three 的色調與色彩轉換,才會和其他材質一致。
const finish = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
const dither = 'float dither() { return (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }';

export const uvVertex = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

// 窗: 中間亮、四周暗,像屋裡有一盞燈
export const paneFragment = `varying vec2 vUv;
void main() {
  float d = distance(vUv, vec2(.5, .38));
  gl_FragColor = vec4(mix(vec3(2.2, 1.15, .34), vec3(1.0, .30, .05), smoothstep(.05, .7, d)), 1.);
  ${finish}
}`;
export const haloFragment = `varying vec2 vUv;
void main() {
  float d = length(vUv - .5) * 2.;
  gl_FragColor = vec4(vec3(1., .5, .16) * .5 * pow(max(0., 1. - d), 2.2), 1.);
  ${finish}
}`;

export const flakeVertex = `attribute float aSize; uniform float uScale; varying float vSoft;
void main() {
  vec4 p = modelViewMatrix * vec4(position + vec3(0., aSize * .3, 0.), 1.);
  gl_Position = projectionMatrix * p;
  float s = aSize * uScale / -p.z;
  vSoft = min(1., s / 1.6);
  gl_PointSize = max(s, 1.6);
}`;
export const flakeFragment = `varying float vSoft;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float a = smoothstep(1., .45, d) * .92 * vSoft;
  if (a < .01) discard;
  gl_FragColor = vec4(vec3(.86, .92, 1.05), a);
  ${finish}
}`;

export const glassVertex = `varying vec3 vN; varying vec3 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vN = normalize(mat3(modelMatrix) * normal); vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// 玻璃: 邊緣反光強、正中央幾乎看不見;窗形的高光讓人看出它是圓的
export const glassFragment = `varying vec3 vN; varying vec3 vP; uniform float uFront;
float pane(vec3 r, vec3 dir, vec2 size, float bars) {
  vec3 x = normalize(cross(vec3(0., 1., 0.), dir)), y = cross(dir, x);
  float f = dot(r, dir);
  if (f <= 0.) return 0.;
  vec2 p = vec2(dot(r, x), dot(r, y)) / f;
  vec2 q = smoothstep(size, size * .86, abs(p));
  vec2 b = mix(vec2(1.), smoothstep(vec2(.012), vec2(.035), abs(p)), bars);
  return q.x * q.y * b.x * b.y;
}
void main() {
  vec3 v = normalize(cameraPosition - vP), n = normalize(vN) * (uFront > .5 ? 1. : -1.);
  float c = clamp(dot(n, v), 0., 1.), rim = pow(1. - c, 3.2);
  vec3 r = reflect(-v, n);
  vec3 room = mix(vec3(.10, .13, .24), vec3(.42, .58, .98), smoothstep(-.2, .9, r.y));
  room += vec3(1., .55, .22) * .8 * smoothstep(.5, 1., dot(r, normalize(vec3(.9, -.1, .3))));
  vec3 light = room * rim * (uFront > .5 ? .7 : .3);
  if (uFront > .5) {
    light += vec3(.80, .90, 1.05) * pane(r, normalize(vec3(-.72, .62, .55)), vec2(.30, .38), 1.) * (.19 + rim);
    light += vec3(1., .72, .42) * pane(r, normalize(vec3(.95, .18, .30)), vec2(.07, .42), 0.) * (.22 + rim);
  } else {
    light += vec3(.6, .75, 1.) * pane(r, normalize(vec3(.6, -.55, .6)), vec2(.2, .12), 0.) * .10;
  }
  // 最邊緣的玻璃看過去最厚,背景會暗一點
  gl_FragColor = vec4(light, smoothstep(.45, .0, c) * .34);
  ${finish}
}`;

export const roomVertex = `varying vec3 vP;
void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
export const skyFragment = `varying vec3 vP;
${dither}
void main() {
  vec3 d = normalize(vP);
  float glow = exp(-dot(d.xy - vec2(0., .02), d.xy - vec2(0., .02)) * 7.) * step(d.z, 0.);
  vec3 c = mix(vec3(.006, .010, .026), vec3(.003, .005, .014), smoothstep(0., .6, d.y)) + vec3(.012, .024, .058) * glow;
  gl_FragColor = vec4(c, 1.);
  ${finish}
  gl_FragColor.rgb += dither();
}`;
export const tableFragment = `varying vec3 vP;
${dither}
void main() {
  float d = length(vP.xz);
  vec3 wood = vec3(.012, .011, .018);
  wood += vec3(.018, .028, .058) * exp(-pow(length(vP.xz - vec2(.5, .4)) / 2.6, 2.));
  wood *= mix(.1, 1., smoothstep(1., 1.8, length(vP.xz - vec2(.14, -.10))));
  gl_FragColor = vec4(wood, smoothstep(7.5, 2., d));
  ${finish}
  gl_FragColor.rgb += dither();
}`;

export const bokehVertex = `varying vec2 vUv; varying vec3 vC;
void main() { vUv = uv; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`;
export const bokehFragment = `varying vec2 vUv; varying vec3 vC;
void main() {
  float d = length(vUv - .5) * 2.;
  gl_FragColor = vec4(vC * smoothstep(1., .7, d), 1.);
  ${finish}
}`;
