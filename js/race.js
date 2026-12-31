/* Race rules: grid, countdown, AI drivers, checkpoints, laps, positions. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const CHECKPOINTS = [0.25, 0.5, 0.75];

  TR.Race = class {
    constructor(track, { car, laps = 1, difficulty = 1, opponents = 5 }) {
      this.track = track;
      this.laps = laps;
      this.time = 0;
      this.countdown = 3.2;
      this.lastCount = 4;
      this.cars = [];
      const names = ['Nova', 'Blaze', 'Viper', 'Echo', 'Titan'];
      const colors = [0x1456d9, 0xf5b400, 0xf2f3f5, 0x16a34a, 0x7c3aed];
      for (let i = 0; i <= opponents; i++) {
        const isPlayer = i === 0;
        const stats = isPlayer ? car : {
          top: (61 + i * 1.3) * difficulty, accel: (17 + i * 0.7) * difficulty, handling: 2.5
        };
        const c = TR.Physics.createCar(stats);
        /* player starts front-centre; rivals behind and to the sides */
        /* the player starts at the back, with rivals to overtake */
        const grid = [[-32, 0], [-9, 0], [-12, -6], [-12, 6], [-22, -3.5], [-22, 3.5]][i];
        const p = track.at(grid[0], grid[1]);
        Object.assign(c, {
          x: p.x, z: p.z, h: p.h, isPlayer, progress: grid[0], lane: grid[1] * 0.8,
          name: isPlayer ? 'You' : names[i - 1], color: isPlayer ? car.color : colors[i - 1],
          lap: 1, cp: 0, finished: false, finishTime: 0
        });
        TR.Physics.constrain(c, track);
        this.cars.push(c);
      }
      this.player = this.cars[0];
      this.position = 1;
    }

    get gateCount() { return CHECKPOINTS.length; }
    checkpointDistances() { return CHECKPOINTS.map(f => f * this.track.length); }

    setDifficulty(m) {
      this.cars.forEach((c, i) => { if (i) c.stats = { top: (61 + i * 1.3) * m, accel: (17 + i * 0.7) * m, handling: 2.5 }; });
    }

    aiInput(c) {
      const t = this.track;
      for (const o of this.cars) {
        if (o === c) continue;
        const gap = o.progress - c.progress;
        if (gap > 0 && gap < 18 && Math.abs(o.lat - c.lane) < 2.6) {
          c.lane = o.lat > 0 ? o.lat - 4.5 : o.lat + 4.5;
        }
      }
      const edge = t.halfWidth - 3;
      c.lane = TR.Physics.clamp(c.lane, -edge, edge);
      const aim = t.at(c.s + 10 + c.speed * 0.38, c.lane);
      let d = Math.atan2(aim.x - c.x, aim.z - c.z) - c.h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      let k = 0;
      for (let a = 5; a <= 80; a += 15) k = Math.max(k, t.curvature(c.s + a));
      let target = k > 0 ? Math.sqrt(34 / k) : 999;
      /* gentle rubber banding keeps the race close */
      const gap = this.player.progress - c.progress;
      target = Math.min(target, c.stats.top * TR.Physics.clamp(1 + gap / 2500, 0.9, 1.08));
      return {
        steer: TR.Physics.clamp(-d * 3.2, -1, 1),
        throttle: c.speed < target,
        brake: c.speed > target + 6,
        nitro: false, noDrift: true
      };
    }

    /* Advance by dt. Returns a list of events for the UI. */
    update(input, dt) {
      const events = [];
      if (this.countdown > 0) {
        this.countdown -= dt;
        const n = Math.max(0, Math.ceil(this.countdown - 0.2));
        if (n !== this.lastCount) { this.lastCount = n; events.push({ type: 'count', n }); }
        if (this.countdown > 0.2) return events;
        this.countdown = 0;
      }
      this.time += dt;
      const L = this.track.length;
      for (const c of this.cars) {
        const auto = !c.isPlayer || c.finished;
        const prev = c.s;
        let ctrl = auto ? this.aiInput(c) : input;
        if (!auto && input.aid) ctrl = { ...input, steer: input.aid(this.aiInput(c).steer) };
        TR.Physics.step(c, ctrl, this.track, dt);
        if (c.finished && c.speed > 35) { c.vx *= 0.99; c.vz *= 0.99; }
        let ds = c.s - prev;
        if (ds > L / 2) ds -= L;
        if (ds < -L / 2) ds += L;
        c.progress += ds;
      }
      for (let i = 0; i < this.cars.length; i++) {
        for (let j = i + 1; j < this.cars.length; j++) {
          const hit = TR.Physics.collide(this.cars[i], this.cars[j]);
          if (hit > 0 && i === 0) this.cars[j].touched = this.time;
          if (hit > 3 && i === 0) events.push({ type: 'crash', power: hit });
        }
      }
      for (const c of this.cars) {
        if (c.finished) continue;
        const base = (c.lap - 1) * L;
        if (c.cp < CHECKPOINTS.length && c.progress >= base + CHECKPOINTS[c.cp] * L) {
          c.cp++;
          if (c.isPlayer) events.push({ type: 'checkpoint', n: c.cp, of: CHECKPOINTS.length, time: this.time });
        }
        if (c.cp === CHECKPOINTS.length && c.progress >= c.lap * L) {
          if (c.lap >= this.laps) {
            c.finished = true;
            c.finishTime = this.time;
          } else {
            c.lap++; c.cp = 0;
            if (c.isPlayer) events.push({ type: 'lap', lap: c.lap, of: this.laps });
          }
        }
      }
      this.position = this.standings().indexOf(this.player) + 1;
      if (this.player.finished && !this.reported) {
        this.reported = true;
        events.push({ type: 'finish', position: this.position, time: this.player.finishTime });
      }
      return events;
    }

    standings() {
      return [...this.cars].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        return b.progress - a.progress;
      });
    }

    wrongWay() {
      const c = this.player, t = this.track.at(c.s);
      return c.speed > 4 && (c.vx * t.tx + c.vz * t.tz) / c.speed < -0.3;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
