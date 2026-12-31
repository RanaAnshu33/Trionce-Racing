/* Closed-loop track maths. No rendering code, so it can be tested in Node. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const STEP = 2;

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
  }

  TR.Track = class {
    constructor(env) {
      this.halfWidth = env.halfWidth;
      const P = env.points, n = P.length, dense = [];
      for (let i = 0; i < n; i++) {
        const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n];
        for (let k = 0; k < 80; k++) {
          const t = k / 80;
          dense.push([catmull(a[0], b[0], c[0], d[0], t), catmull(a[1], b[1], c[1], d[1], t)]);
        }
      }
      dense.push(dense[0]);
      const cum = [0];
      for (let i = 1; i < dense.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
      }
      this.length = cum[cum.length - 1];
      this.count = Math.round(this.length / STEP);
      this.step = this.length / this.count;
      this.samples = [];
      for (let i = 0, j = 0; i < this.count; i++) {
        const s = i * this.step;
        while (cum[j + 1] < s) j++;
        const u = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
        this.samples.push({
          x: dense[j][0] + (dense[j + 1][0] - dense[j][0]) * u,
          z: dense[j][1] + (dense[j + 1][1] - dense[j][1]) * u
        });
      }
      for (let i = 0; i < this.count; i++) {
        const a = this.samples[(i - 1 + this.count) % this.count], b = this.samples[(i + 1) % this.count];
        const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
        this.samples[i].tx = dx / l;
        this.samples[i].tz = dz / l;
      }
    }

    wrap(s) { return ((s % this.length) + this.length) % this.length; }

    /* Position, tangent and heading at distance s, shifted `lat` metres to the right. */
    at(s, lat = 0) {
      const f = this.wrap(s) / this.step, i = Math.floor(f) % this.count, u = f - Math.floor(f);
      const a = this.samples[i], b = this.samples[(i + 1) % this.count];
      let tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u;
      const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      return {
        x: a.x + (b.x - a.x) * u - tz * lat,
        z: a.z + (b.z - a.z) * u + tx * lat,
        tx, tz, h: Math.atan2(tx, tz)
      };
    }

    /* Nearest point on the track, searching around the previous index. */
    project(x, z, hint) {
      const N = this.count;
      let best = -1, bd = Infinity;
      const from = hint == null ? 0 : hint - 25, to = hint == null ? N - 1 : hint + 25;
      for (let k = from; k <= to; k++) {
        const i = ((k % N) + N) % N, p = this.samples[i];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      const p = this.samples[best];
      const along = (x - p.x) * p.tx + (z - p.z) * p.tz;
      const lat = (x - p.x) * -p.tz + (z - p.z) * p.tx;
      return { i: best, s: this.wrap(best * this.step + along), lat, tx: p.tx, tz: p.tz };
    }

    curvature(s) {
      const a = this.at(s - 6), b = this.at(s + 6);
      let d = b.h - a.h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      return Math.abs(d) / 12;
    }

    distanceTo(x, z) {
      let bd = Infinity;
      for (let i = 0; i < this.count; i += 3) {
        const p = this.samples[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) bd = d;
      }
      return Math.sqrt(bd);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
