/* The ground must never poke through any road the player can see or drive. */
const assert = require('assert');
['config', 'score', 'track', 'physics', 'openroad', 'openworld'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR;
let checked = 0, bad = 0, worst = 0;
for (let seed = 1; seed <= 40; seed++) {
  const road = new TR.OpenRoad(TR.CARS[0], { seed: seed * 313 });
  for (let hop = 0; hop < 3; hop++) {
    const view = { road };
    TR.OpenWorld.prototype.index.call(view);
    const w = Object.assign(Object.create(TR.OpenWorld.prototype), view);
    for (const seg of road.active()) for (let s = 0; s < seg.length; s += 9) for (const f of [-0.95, 0, 0.95]) {
      const p = seg.at(s, f * seg.halfWidth), g = w.ground(p.x, p.z, p.y, seg.env);
      checked++;
      if (g.y > p.y - 0.02) { bad++; worst = Math.max(worst, g.y - p.y); }
    }
    road.events = []; road.commit([-1, 0, 1][(seed + hop) % 3]);
  }
}
console.log(`terrain: ${checked} road points, ${bad} covered (worst ${worst.toFixed(2)} m)`);
assert.strictEqual(bad, 0);
