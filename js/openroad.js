/* Branching open road: every road ends in a junction with Left, Straight and Right roads.
   No rendering code, so it can be tested in Node. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const FLAT = 110;           /* every branch is level and only diverging for this distance */
  const TURN = 0.95;          /* radians a side road turns away from the main heading */
  TR.COMMIT = 105;            /* distance into a branch at which the choice is locked in */

  TR.Segment = class {
    constructor(env, pose, turn, rand, id) {
      const e = TR.ROADS[env];
      Object.assign(this, { env, id, halfWidth: e.halfWidth });
      const L = e.length + Math.round(rand() * 80), n = Math.ceil(L / 3);
      this.length = L; this.step = L / n; this.samples = [];
      const phase = rand() < 0.5 ? -1 : 1;
      const heading = s => {
        const u = clamp((s - FLAT) / (L - FLAT - 60), 0, 1);
        return pose.h + turn * smooth(s / FLAT) + phase * e.wiggle * Math.sin(2 * Math.PI * e.cycles * u) * Math.sin(Math.PI * u);
      };
      const height = s => {
        const u = clamp((s - FLAT) / (L - FLAT - 60), 0, 1);
        return pose.y + e.rise * smooth(u) + e.hill * Math.sin(Math.PI * 2 * u) ** 2;
      };
      let x = pose.x, z = pose.z;
      for (let i = 0; i <= n; i++) {
        const s = i * this.step, h = heading(s);
        this.samples.push({ x, z, y: height(s), h, tx: Math.sin(h), tz: Math.cos(h) });
        const m = heading(s + this.step / 2);
        x += Math.sin(m) * this.step; z += Math.cos(m) * this.step;
      }
      this.hazards = this.makeHazards(e, rand);
      this.coins = TR.score.layCoins(L, this.halfWidth, rand, FLAT + 15, 70);
    }

    makeHazards(e, rand) {
      /* make the most that any setting can ask for; `rank` decides which are switched on */
      const out = [], n = Math.round(e.hazards * (e.hazard === 'traffic' ? 1.8 : 1.4));
      for (let i = 0; i < n; i++) {
        const s = 170 + (i + rand() * 0.5) * (this.length - 320) / n;
        const side = rand() < 0.5 ? -1 : 1, rank = rand();
        if (e.hazard === 'traffic') {
          out.push({ type: 'traffic', rank, s, lat: side * this.halfWidth * 0.45, speed: 20 + rand() * 14, r: 1.1, len: 4.6 });
        } else {
          out.push({ type: e.hazard, rank, s, lat: side * (1.5 + rand() * (this.halfWidth - 3.5)), speed: 0, r: e.hazard === 'sand' ? 2.6 : 1.1, len: e.hazard === 'sand' ? 8 : 2 });
        }
      }
      /* light traffic on the other roads too, so there is something to overtake everywhere */
      if (e.hazard !== 'traffic') for (let i = 0; i < 5; i++) {
        const s = 150 + (i + rand() * 0.5) * (this.length - 320) / 5;
        out.push({ type: 'traffic', rank: rand(), s, lat: (i % 2 ? 1 : -1) * this.halfWidth * 0.45, speed: 16 + rand() * 10, r: 1.1, len: 4.6 });
      }
      return out;
    }

    at(s, lat = 0) {
      const f = clamp(s / this.step, 0, this.samples.length - 1.001), i = Math.floor(f), u = f - i;
      const a = this.samples[i], b = this.samples[i + 1];
      let tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u;
      const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      return {
        x: a.x + (b.x - a.x) * u - tz * lat, z: a.z + (b.z - a.z) * u + tx * lat,
        y: a.y + (b.y - a.y) * u, tx, tz, h: Math.atan2(tx, tz), slope: (b.y - a.y) / this.step
      };
    }

    project(x, z, hint) {
      const N = this.samples.length;
      let best = 0, bd = Infinity;
      const from = hint == null ? 0 : Math.max(0, hint - 15), to = hint == null ? N - 1 : Math.min(N - 1, hint + 15);
      for (let i = from; i <= to; i++) {
        const p = this.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      const p = this.samples[best];
      const along = best * this.step + (x - p.x) * p.tx + (z - p.z) * p.tz;
      const lat = (x - p.x) * -p.tz + (z - p.z) * p.tx;
      return { i: best, along, s: clamp(along, 0, this.length), lat, tx: p.tx, tz: p.tz };
    }
  };

  TR.OpenRoad = class {
    constructor(stats, { seed = 7, assist = true, trip = 5, theme = null } = {}) {
      this.seed = seed % 2147483646 + 1;
      this.rand = () => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
      this.ids = 0;
      this.assist = assist; this.trip = trip;
      this.theme = TR.THEMES && TR.THEMES[theme] ? theme : null;
      this.rules = { traffic: 1, hazards: 1, keep: 0.4, penalty: 150 };
      this.current = this.segment(this.theme ? this.theme + '1' : 'mist', { x: 0, y: 0, z: 0, h: 0 }, 0);
      this.current.hazards = [-1, 1, -1].map((side, i) => ({ type: 'traffic', rank: 0.1 * i, s: 110 + i * 120, lat: side * this.current.halfWidth * 0.45, speed: 17 + i * 2, r: 1.1, len: 4.6 }));
      this.current.coins = TR.score.layCoins(this.current.length, this.current.halfWidth, this.rand, 45, 70);
      this.old = [];
      this.fork = false; this.branch = 0; this.intent = 0; this.lastSteer = 0;
      this.time = 0; this.roadTime = 0; this.crashes = 0; this.roads = 0; this.score = 0; this.distance = 0;
      this.countdown = 3.2; this.lastCount = 4;
      this.children = this.spawn(this.current);
      this.car = TR.Physics.createCar(stats);
      const p = this.current.at(12);
      Object.assign(this.car, { x: p.x, z: p.z, h: p.h, y: p.y, slope: 0, s: 12 });
    }

    segment(env, pose, turn) { return new TR.Segment(env, pose, turn, this.rand, ++this.ids); }

    spawn(seg) {
      /* a selected road branches into its own three routes; the mixed trip never uses those */
      const envs = Object.keys(TR.ROADS).filter(k => this.theme ? TR.ROADS[k].theme === this.theme : !TR.ROADS[k].theme && k !== seg.env);
      for (let i = envs.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [envs[i], envs[j]] = [envs[j], envs[i]];
      }
      const end = seg.samples[seg.samples.length - 1], out = {};
      /* heading decreases when turning right */
      [-1, 0, 1].forEach((d, i) => { out[d] = this.segment(envs[i], end, -d * TURN); });
      return out;
    }

    active() { return [this.current, ...Object.values(this.children), ...this.old]; }
    get onSegment() { return this.fork ? this.children[this.branch] : this.current; }
    get toJunction() { return this.fork ? 0 : this.current.length - this.car.s; }
    get nearJunction() { return this.fork || this.toJunction < 240; }

    /* Called by the physics step: keeps the car on whichever road it is driving. */
    constrain(car) {
      const cur = this.current, end = cur.samples[cur.samples.length - 1];
      const past = (car.x - end.x) * end.tx + (car.z - end.z) * end.tz;
      if (!this.fork && past >= 0 && car.s > cur.length - 40) { this.fork = true; this.hints = {}; this.branch = this.intent; }
      else if (this.fork && past < 0) { this.fork = false; car.idx = null; }

      if (!this.fork) {
        const p = cur.project(car.x, car.z, car.idx);
        if (p.along < 0) {             /* no driving back past the last junction */
          car.x -= p.tx * p.along; car.z -= p.tz * p.along;
          car.vx *= 0.5; car.vz *= 0.5;
        }
        return this.corridor(car, cur, p);
      }
      /* junction: all three roads are drivable; the one under the car wins */
      let best = null;
      for (const d of [-1, 0, 1]) {
        const p = this.children[d].project(car.x, car.z, this.hints[d]);
        this.hints[d] = p.i;
        const score = Math.abs(p.lat) - (d === this.intent ? 1.5 : 0);
        if (!best || score < best.score) best = { d, p, score };
      }
      this.branch = best.d;
      this.corridor(car, this.children[best.d], best.p);
      if (best.p.along > TR.COMMIT) this.commit(best.d);
    }

    corridor(car, seg, p) {
      const limit = seg.halfWidth + 0.6, q = seg.at(p.s);
      car.idx = p.i; car.s = p.s; car.lat = p.lat; car.y = q.y; car.slope = q.slope;
      if (Math.abs(p.lat) <= limit) return;
      const side = Math.sign(p.lat), nx = -p.tz * side, nz = p.tx * side, excess = Math.abs(p.lat) - limit;
      car.x -= nx * excess; car.z -= nz * excess; car.lat = limit * side;
      const vn = car.vx * nx + car.vz * nz;
      if (vn > 0) {
        car.vx -= nx * vn * 1.2; car.vz -= nz * vn * 1.2;
        car.hit = Math.min(1, car.hit + vn * 0.06);
      }
      const dir = Math.sin(car.h) * p.tx + Math.cos(car.h) * p.tz >= 0 ? 1 : -1;
      let d = Math.atan2(p.tx * dir, p.tz * dir) - car.h;
      car.h += Math.atan2(Math.sin(d), Math.cos(d)) * 0.08;
    }

    commit(d) {
      const done = this.current, next = this.children[d];
      const par = done.length / 36;
      const bonus = 500 + Math.max(0, Math.round((par - this.roadTime) * 40)) + (this.crashes ? 0 : 300);
      this.score += bonus; this.roads++;
      this.events.push({ type: 'road', env: next.env, dir: d, bonus, clean: !this.crashes, roads: this.roads });
      if (this.roads === this.trip) this.events.push({ type: 'finish' });
      this.old = [done, ...Object.values(this.children).filter(s => s !== next)];
      this.current = next;
      this.children = this.spawn(next);
      this.fork = false; this.intent = 0; this.branch = 0; this.roadTime = 0; this.crashes = 0;
    }

    /* Point `dist` metres ahead along the road the driver has chosen. */
    ahead(dist) {
      if (this.fork) return this.children[this.intent].at(this.car.s + dist);
      const s = this.car.s + dist;
      return s <= this.current.length ? this.current.at(s) : this.children[this.intent].at(s - this.current.length);
    }

    autoSteer() {
      const c = this.car, aim = this.ahead(9 + c.speed * 0.32);
      const d = Math.atan2(aim.x - c.x, aim.z - c.z) - c.h;
      return clamp(-Math.atan2(Math.sin(d), Math.cos(d)) * 3, -1, 1);
    }

    live(h) { return h.type === 'traffic' ? h.rank < this.rules.traffic / 1.8 : h.rank < this.rules.hazards / 1.4; }

    choose(d) { if (this.nearJunction) this.intent = d; }

    update(input, dt) {
      this.events = [];
      if (this.countdown > 0) {
        this.countdown -= dt;
        const n = Math.max(0, Math.ceil(this.countdown - 0.2));
        if (n !== this.lastCount) { this.lastCount = n; this.events.push({ type: 'count', n }); }
        if (this.countdown > 0.2) return this.events;
        this.countdown = 0;
      }
      this.time += dt; this.roadTime += dt;
      const car = this.car;
      /* each tap of left or right near a junction moves the chosen road one step */
      const tap = Math.abs(input.steer) > 0.5 ? Math.sign(input.steer) : 0;
      if (tap && tap !== this.lastSteer && this.nearJunction && !this.fork) this.intent = clamp(this.intent + tap, -1, 1);
      this.lastSteer = tap;

      const ctrl = { ...input, noDrift: false };
      if (input.aid) ctrl.steer = input.aid(this.autoSteer());
      else if (this.assist && Math.abs(input.steer) < 0.05) ctrl.steer = this.autoSteer();
      TR.Physics.step(car, ctrl, this, dt);
      /* once well into a branch, the road under the car is the chosen one */
      if (this.fork && car.s > 45) this.intent = this.branch;

      const seg = this.onSegment;
      const drag = Math.abs(car.lat) > seg.halfWidth - 0.8 && car.speed > 20 ? 0.5 : 0;
      const k = Math.max(0, 1 - drag * dt);
      car.vx *= k; car.vz *= k;
      if (car.speed > 3) {          /* hills slow the car going up and speed it up going down */
        const g = -9.8 * car.slope * 0.5 * dt;
        car.vx += Math.sin(car.h) * g; car.vz += Math.cos(car.h) * g;
      }
      this.distance += car.speed * dt;
      if (seg === this.current && !this.fork) this.hazards(dt);
      if (this.old.length && !this.fork && car.s > 260) this.old = [];
      return this.events;
    }

    hazards(dt) {
      const car = this.car;
      for (const h of this.current.hazards) {
        if (h.dead || !this.live(h)) continue;
        if (h.speed) { h.s += h.speed * dt; if (h.s > this.current.length - 30) h.dead = true; }
        const ds = h.s - car.s;
        if (Math.abs(ds) > h.len / 2 + 2 || Math.abs(h.lat - car.lat) > h.r + 0.95) continue;
        if (h.type === 'sand') {
          if (car.speed > 22) { car.vx *= 1 - 1.6 * dt; car.vz *= 1 - 1.6 * dt; car.hit = Math.max(car.hit, 0.5); }
          continue;
        }
        if (h.struck) continue;
        h.struck = true;
        if (h.type === 'traffic') h.lat += Math.sign(h.lat - car.lat || 1) * 2.2; else h.dead = true;
        car.vx *= this.rules.keep; car.vz *= this.rules.keep; car.hit = 1;
        this.crashes++; this.score = Math.max(0, this.score - this.rules.penalty);
        this.events.push({ type: 'crash', power: 14 });
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
