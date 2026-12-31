/* The four selectable roads: branching, driveability, open corridors. */
const assert = require('assert');
['config', 'roads', 'score', 'physics', 'openroad', 'openworld'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR, dt = 1 / 60;
global.THREE = {}; require('../js/roadScenery.js');

for (const theme of Object.keys(TR.THEMES)) {
  const taken = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    const road = new TR.OpenRoad(TR.CARS[seed % TR.CARS.length], { seed: seed * 733, theme });
    let want = [-1, 0, 1][seed % 3], expected = road.children[want], count = 0;
    for (let i = 0; i < 60 * 500 && count < 5; i++) {
      if (road.nearJunction && !road.fork) road.choose(want);
      const events = road.update({ steer: 0, throttle: road.car.speed < 40, brake: false, nitro: false }, dt);
      assert(Math.abs(road.car.lat) <= road.onSegment.halfWidth + 0.61, theme + ' left the road');
      assert(road.active().every(s => TR.ROADS[s.env].theme === theme), theme + ' left its landscape');
      if (events.some(e => e.type === 'road')) {
        assert.strictEqual(road.current, expected, `${theme}: chose ${want}, got another road`);
        taken.add(want); count++;
        assert.strictEqual(new Set(Object.values(road.children).map(s => s.env)).size, 3, 'three different routes');
        want = [-1, 0, 1][(seed + count) % 3]; expected = road.children[want];
      }
    }
    assert.strictEqual(count, 5, `${theme} seed ${seed} stuck after ${count} roads`);
  }
  assert.strictEqual(taken.size, 3, theme);

  /* the ground never covers a road */
  let bad = 0, checked = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const road = new TR.OpenRoad(TR.CARS[0], { seed: seed * 313, theme });
    for (let hop = 0; hop < 3; hop++) {
      const w = Object.assign(Object.create(TR.OpenWorld.prototype), { road });
      w.index();
      for (const seg of road.active()) for (let s = 0; s < seg.length; s += 9) for (const f of [-0.95, 0, 0.95]) {
        const p = seg.at(s, f * seg.halfWidth);
        checked++;
        if (w.ground(p.x, p.z, p.y, seg.env).y > p.y - 0.02) bad++;
      }
      road.events = []; road.commit([-1, 0, 1][(seed + hop) % 3]);
    }
  }
  console.log(theme.padEnd(9), `3 routes, L/S/R reached, ${checked} road points, ${bad} covered by ground`);
  assert.strictEqual(bad, 0);
}

/* the original mixed trip still never uses the new roads */
const mixed = new TR.OpenRoad(TR.CARS[0], { seed: 9 });
assert.strictEqual(mixed.current.env, 'mist');
for (let i = 0; i < 40; i++) { assert(mixed.active().every(s => !TR.ROADS[s.env].theme)); mixed.events = []; mixed.commit([-1, 0, 1][i % 3]); }
console.log('Selectable road tests passed.');
