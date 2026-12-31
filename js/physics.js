/* Arcade vehicle physics: throttle, brake, steering, drift, nitro, walls, car contact.
   Heading h: forward = (sin h, cos h), right = (-cos h, sin h). Steering right lowers h. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function createCar(stats) {
    return {
      stats, x: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, steer: 0, nitro: 1,
      nitroOn: false, drifting: false, braking: false, idx: null, lat: 0, s: 0, hit: 0
    };
  }

  /* Player settings. Cars without a `tune` (rivals) use these values. */
  const NEUTRAL = { lock: 1, fade: 0.48, rack: 7, accel: 1, ramp: Infinity, brake: 34, driftGrip: 2.4, driftYaw: 1.45, tc: 1, abs: true, esc: true, manual: false };
  const GEARS = [0.22, 0.38, 0.54, 0.7, 0.86, 1.25];     /* share of top speed each gear reaches */

  function step(car, input, track, dt) {
    const st = car.stats, t = car.tune || NEUTRAL;
    let fx = Math.sin(car.h), fz = Math.cos(car.h);
    let vf = car.vx * fx + car.vz * fz;
    const vl = car.vx * -fz + car.vz * fx;

    car.nitroOn = !!input.nitro && car.nitro > 0.01 && !input.brake;
    let max = st.top * (car.nitroOn ? 1.22 : 1);
    car.drifting = !input.noDrift && !!input.brake && Math.abs(input.steer) > 0.4 && vf > 20;
    car.braking = !!input.brake;
    car.locked = !t.abs && !!input.brake && !car.drifting && vf > 12;

    /* gearbox */
    let pull = t.accel;
    if (t.manual) {
      car.gear = car.gear || 1;
      max = Math.min(max, st.top * GEARS[car.gear - 1]);
      if (car.gear > 1 && vf < st.top * GEARS[car.gear - 2] * 0.6) pull *= 0.4;   /* too high a gear */
    } else {
      const g = GEARS.findIndex(r => vf <= st.top * r);
      car.gear = g < 0 ? GEARS.length : g + 1;
    }
    /* wheelspin when accelerating hard in a turn at low speed, unless traction control catches it */
    car.spin = input.throttle && vf < 25 && vf > 2 && (Math.abs(input.steer) > 0.3 || car.nitroOn) ? (1 - t.tc) * (1 - Math.max(0, vf) / 25) : 0;
    pull *= 1 - 0.45 * car.spin;

    car.throttle = input.throttle ? Math.min(1, (car.throttle || 0) + t.ramp * dt) : 0;
    const curve = t.manual ? st.top : max;
    if (input.throttle && !input.brake && vf < max) vf += st.accel * pull * car.throttle * Math.max(0.12, 1 - (vf / curve) ** 2) * dt;
    if (car.nitroOn) {
      if (vf < max) vf += 17 * dt;
      car.nitro = Math.max(0, car.nitro - 0.3 * dt);
    } else {
      car.nitro = Math.min(1, car.nitro + (car.drifting ? 0.22 : 0.045) * dt);
    }
    if (input.brake) {
      const force = car.drifting ? 9 : t.brake * (st.brake || 1) * (car.locked ? 0.7 : 1);
      if (vf > 0.5) vf = Math.max(0, vf - force * dt);
      else vf = Math.max(-9, vf - 8 * dt);
    } else if (!input.throttle && !car.nitroOn) {
      vf -= Math.sign(vf) * Math.min(Math.abs(vf), (2.5 + Math.abs(vf) * 0.08) * dt);
    }
    if (vf > max) vf = Math.max(max, vf - 12 * dt);

    const rack = t.rack * (st.rack || 1);
    car.steer += clamp(input.steer - car.steer, -rack * dt, rack * dt);
    let yaw = car.steer * st.handling * t.lock * clamp(Math.abs(vf) / 11, 0, 1) *
      (1 - t.fade * clamp(Math.abs(vf) / st.top, 0, 1)) * Math.sign(vf);
    if (car.drifting) yaw *= t.driftYaw * (st.drift || 1);
    if (car.locked) yaw *= 0.3;

    /* how strongly the tyres cancel sideways motion */
    let grip = car.drifting ? t.driftGrip / (st.drift || 1) : 10 * (st.grip || 1);
    if (!car.drifting) {
      if (!t.esc) {
        const load = clamp((Math.abs(yaw * vf) - 12) / 28, 0, 1);
        grip -= 7 * load;
        yaw *= 1 + 0.18 * load;
      }
      grip *= 1 - 0.7 * car.spin;
    }

    const wx = fx * vf - fz * vl, wz = fz * vf + fx * vl;
    car.h -= yaw * dt;
    fx = Math.sin(car.h); fz = Math.cos(car.h);
    let nf = wx * fx + wz * fz;
    let nl = wx * -fz + wz * fx;
    const before = nl;
    nl *= Math.exp(-grip * dt);
    if (!car.drifting && Math.abs(nf) > 1) nf = Math.sign(nf) * Math.sqrt(nf * nf + (before * before - nl * nl) * 0.85);

    car.vx = fx * nf - fz * nl;
    car.vz = fz * nf + fx * nl;
    car.x += car.vx * dt;
    car.z += car.vz * dt;
    car.hit = Math.max(0, car.hit - dt * 3);
    if (track.constrain) track.constrain(car); else constrain(car, track);
    car.speed = Math.hypot(car.vx, car.vz);
    return car;
  }

  /* Keep the car between the barriers. */
  function constrain(car, track) {
    const p = track.project(car.x, car.z, car.idx);
    car.idx = p.i; car.s = p.s; car.lat = p.lat;
    const limit = track.halfWidth - 1.3;
    if (Math.abs(p.lat) <= limit) return;
    const side = Math.sign(p.lat), nx = -p.tz * side, nz = p.tx * side;
    const excess = Math.abs(p.lat) - limit;
    car.x -= nx * excess; car.z -= nz * excess;
    car.lat = limit * side;
    const vn = car.vx * nx + car.vz * nz;
    if (vn > 0) {
      car.vx -= nx * vn * 1.25; car.vz -= nz * vn * 1.25;
      const keep = 1 - Math.min(0.35, vn * 0.018);
      car.vx *= keep; car.vz *= keep;
      car.hit = Math.min(1, car.hit + vn * 0.08);
    }
    /* turn the nose back along the road so the player never sticks to a wall */
    const dir = Math.sin(car.h) * p.tx + Math.cos(car.h) * p.tz >= 0 ? 1 : -1;
    let d = Math.atan2(p.tx * dir, p.tz * dir) - car.h;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    car.h += d * 0.08;
  }

  /* Each car is two circles (front and rear). Returns impact speed. */
  function collide(a, b) {
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 36) return 0;
    let worst = null;
    for (const i of [-1.2, 1.2]) for (const j of [-1.2, 1.2]) {
      const dx = (b.x + Math.sin(b.h) * j) - (a.x + Math.sin(a.h) * i);
      const dz = (b.z + Math.cos(b.h) * j) - (a.z + Math.cos(a.h) * i);
      const d = Math.hypot(dx, dz), over = 2.2 - d;
      if (over > 0 && (!worst || over > worst.over)) worst = { over, nx: d ? dx / d : 1, nz: d ? dz / d : 0 };
    }
    if (!worst) return 0;
    const { over, nx, nz } = worst;
    /* the heavier car gives way less; equal weights split it evenly */
    const ma = (a.stats && a.stats.mass) || 1, mb = (b.stats && b.stats.mass) || 1;
    const ka = 2 * mb / (ma + mb), kb = 2 * ma / (ma + mb);
    a.x -= nx * over / 2 * ka; a.z -= nz * over / 2 * ka;
    b.x += nx * over / 2 * kb; b.z += nz * over / 2 * kb;
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (rel <= 0) return 0;
    const j = rel * 0.65;
    a.vx -= nx * j * ka; a.vz -= nz * j * ka;
    b.vx += nx * j * kb; b.vz += nz * j * kb;
    const hit = Math.min(1, rel * 0.08);
    a.hit = Math.max(a.hit, hit); b.hit = Math.max(b.hit, hit);
    return rel;
  }

  TR.Physics = { createCar, step, collide, constrain, clamp };
})(typeof window !== 'undefined' ? window : globalThis);
