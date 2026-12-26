// 水裡的雪: 每片雪記位置與速度。座標跟著球轉,所以「球轉了、水還沒跟上」就是一股反向的水流。
const WALL = 0.955;      // 雪碰到玻璃的半徑
const WATER_LAG = 1.1;   // 水追上球的時間(秒)
const CALM_DOWN = 1.5;   // 攪動平息的時間(秒)

export function makeSnow(count, surface, rnd) {
  const pos = new Float32Array(count * 3), vel = new Float32Array(count * 3);
  const fall = new Float32Array(count), phase = new Float32Array(count);
  const resting = new Uint8Array(count).fill(1);
  let water = 0, stir = 0, time = 0;

  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.86, x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.set([x, surface(x, z), z], i * 3);
    fall[i] = 0.14 + rnd() * 0.15;
    phase[i] = rnd() * Math.PI * 2;
  }

  // spin: 球的角速度(每秒弧度)
  function step(dt, spin) {
    time += dt;
    water += (spin - water) * (1 - Math.exp(-dt / WATER_LAG));
    stir *= Math.exp(-dt / CALM_DOWN);
    const flow = (water - spin) * 0.55, follow = 1 - Math.exp(-dt * 4);
    const wake = stir > 0.12 ? 1 - Math.exp(-dt * stir * 7) : 0;
    for (let i = 0, k = 0; i < count; i++, k += 3) {
      let x = pos[k], y = pos[k + 1], z = pos[k + 2];
      if (resting[i]) {
        if (!wake || rnd() > wake) continue;
        resting[i] = 0;
        vel[k] = (rnd() - 0.5) * stir; vel[k + 2] = (rnd() - 0.5) * stir;
        vel[k + 1] = stir * (0.6 + rnd() * 2.2);
      }
      // 渦流用 sin、cos 疊出來;每片雪的相位錯開,才不會擠成一團
      const s = stir * 0.62, sway = 0.035, p = phase[i];
      const tx = flow * z + s * (Math.sin(4.1 * z + time * 1.7 + p) + Math.cos(3.3 * y - time + p * 2)) + sway * Math.sin(time * 1.3 + p);
      const ty = s * (Math.sin(4.1 * x - time * 1.4 + p * 3) + Math.cos(3.3 * z + time + p) + 0.35) - fall[i];
      const tz = -flow * x + s * (Math.sin(4.1 * y + time * 1.2 + p * 2) + Math.cos(3.3 * x + time * 0.8 + p * 3)) + sway * Math.cos(time * 1.1 + p);
      vel[k] += (tx - vel[k]) * follow; vel[k + 1] += (ty - vel[k + 1]) * follow; vel[k + 2] += (tz - vel[k + 2]) * follow;
      const ox = x, oz = z;
      x += vel[k] * dt; y += vel[k + 1] * dt; z += vel[k + 2] * dt;

      const r = Math.hypot(x, y, z);
      if (r > WALL) {
        const nx = x / r, ny = y / r, nz = z / r, out = vel[k] * nx + vel[k + 1] * ny + vel[k + 2] * nz;
        if (out > 0) { vel[k] -= 1.3 * out * nx; vel[k + 1] -= 1.3 * out * ny; vel[k + 2] -= 1.3 * out * nz; }
        x = nx * WALL; y = ny * WALL; z = nz * WALL;
      }
      let ground = surface(x, z);
      // 從側面撞上牆或樹: 退回原來的位置,不要瞬間跳到屋頂上
      if (ground - y > 0.05) {
        x = ox; z = oz; vel[k] *= -0.3; vel[k + 2] *= -0.3;
        // 夾在玻璃和樹之間下不去,就停在那裡
        ground = r > WALL && stir < 0.12 ? y + 1e-6 : surface(x, z);
      }
      if (y < ground) {
        y = ground;
        if (stir < 0.12) { resting[i] = 1; vel[k] = vel[k + 1] = vel[k + 2] = 0; }
        else vel[k + 1] = Math.abs(vel[k + 1]) * 0.5 + stir * 0.5;
      }
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
    }
  }
  return {
    pos, step,
    // 攪動只往上加,不會因為後來轉得慢而突然停
    push(amount) { stir = Math.max(stir, Math.min(amount, 1.25)); },
    state() {
      let air = 0, top = -1, worst = 0;
      for (let i = 0; i < count; i++) {
        if (!resting[i]) { air++; top = Math.max(top, pos[i * 3 + 1]); }
        worst = Math.max(worst, Math.hypot(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
      }
      return { air, top, worst, stir };
    },
  };
}
