/* Run with: node tests/openroad.test.js */
const assert = require('assert');
['config', 'score', 'track', 'physics', 'openroad'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR, dt = 1 / 60;
const idle = { steer: 0, throttle: false, brake: false, nitro: false };

/* 1. tap-to-choose with steering assist: every choice must lead to that road */
let taken = new Set(), total = 0;
for (let seed = 1; seed <= 12; seed++) {
  const car = TR.CARS[seed % TR.CARS.length];
  const road = new TR.OpenRoad(car, { seed: seed * 977 });
  let want = [-1, 0, 1][seed % 3], expected = road.children[want], count = 0;
  for (let i = 0; i < 60 * 400 && count < 8; i++) {
    if (road.nearJunction && !road.fork) road.choose(want);
    const events = road.update({ ...idle, throttle: road.car.speed < 45 }, dt);
    assert(Number.isFinite(road.car.x + road.car.z + road.car.y + road.car.speed));
    assert(Math.abs(road.car.lat) <= road.onSegment.halfWidth + 0.61, 'left the road');
    if (events.some(e => e.type === 'road')) {
      assert.strictEqual(road.current, expected, `seed ${seed}: chose ${want}, got another road`);
      assert.strictEqual(new Set(Object.values(road.children).map(s => s.env)).size, 3);
      taken.add(want); count++; total++;
      want = [-1, 0, 1][(seed + count) % 3]; expected = road.children[want];
    }
  }
  assert.strictEqual(count, 8, `seed ${seed} stuck after ${count} roads`);
}
assert.strictEqual(taken.size, 3);

/* 2. assist off: the player steers into a side road by hand */
for (const want of [-1, 0, 1]) {
  const road = new TR.OpenRoad(TR.CARS[2], { seed: 41, assist: false });
  const target = road.children[want];
  for (let i = 0; i < 60 * 200 && road.roads === 0; i++) {
    /* a simple human-like driver using only the steering input */
    road.intent = want;
    const s = road.autoSteer();
    road.update({ ...idle, throttle: road.car.speed < 30, steer: Math.abs(s) > 0.12 ? s : 0 }, dt);
  }
  assert.strictEqual(road.current, target, 'manual steering to ' + want);
}
console.log(`Open road passed: ${total} junctions, left/straight/right all reached.`);
