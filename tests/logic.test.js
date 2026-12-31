/* Run with: node tests/logic.test.js */
const assert = require('assert');
['config', 'track', 'physics', 'race'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR, dt = 1 / 60;
const idle = { steer: 0, throttle: false, brake: false, nitro: false };

for (const [id, env] of Object.entries(TR.ENVIRONMENTS)) {
  const track = new TR.Track(env);
  let maxK = 0;
  for (let s = 0; s < track.length; s += 4) maxK = Math.max(maxK, track.curvature(s));
  /* no two distant parts of the road may overlap */
  let gap = Infinity;
  for (let i = 0; i < track.count; i += 4) for (let j = i + 4; j < track.count; j += 4) {
    const along = Math.min(j - i, track.count - (j - i)) * track.step;
    if (along < 160) continue;
    const a = track.samples[i], b = track.samples[j];
    gap = Math.min(gap, Math.hypot(a.x - b.x, a.z - b.z));
  }
  assert(gap > env.halfWidth * 2 + 10, id + ' road overlaps: ' + gap);
  assert(1 / maxK > 30, id + ' corner too tight: ' + 1 / maxK);

  for (const laps of [1, 3]) {
    const race = new TR.Race(track, { car: TR.CARS[0], laps });
    const events = [];
    let steps = 0;
    while (!race.player.finished && steps++ < 60 * 600) {
      const bot = race.aiInput(race.player);
      events.push(...race.update({ ...bot, noDrift: false, brake: bot.brake }, dt));
      for (const c of race.cars) {
        assert(Number.isFinite(c.x + c.z + c.h + c.speed), 'NaN state');
        assert(Math.abs(c.lat) <= track.halfWidth, 'left the road');
      }
    }
    assert(race.player.finished, id + ' could not be finished');
    assert.strictEqual(events.filter(e => e.type === 'checkpoint').length, 3 * laps);
    assert.strictEqual(events.filter(e => e.type === 'lap').length, laps - 1);
    assert.strictEqual(events.filter(e => e.type === 'finish').length, 1);
    for (let i = 0; i < 60 * 40; i++) race.update(idle, dt);
    const done = race.cars.filter(c => c.finished).length;
    console.log(`${id.padEnd(9)} laps=${laps} length=${track.length.toFixed(0)}m minRadius=${(1 / maxK).toFixed(0)}m time=${race.player.finishTime.toFixed(1)}s pos=${race.position} finishers=${done}/6`);
  }
}

/* handling checks */
const track = new TR.Track(TR.ENVIRONMENTS.city);
const car = () => Object.assign(TR.Physics.createCar(TR.CARS[0]), { x: 0, z: 40, h: 0 });
const run = (c, input, secs) => { for (let i = 0; i < secs * 60; i++) TR.Physics.step(c, { ...idle, ...input }, track, dt); return c; };

let c = run(car(), { throttle: true }, 3);
assert(c.speed > 40, 'acceleration ' + c.speed);
const cruising = c.speed;
run(c, { brake: true }, 0.8);
assert(c.speed < cruising - 20, 'braking');
c = run(car(), { throttle: true }, 1.5);
const h0 = c.h; run(c, { throttle: true, steer: 1 }, 0.3);
assert(c.h < h0 && c.lat > 0, 'right steer must move right');
const a = run(car(), { throttle: true }, 2.5), b = run(car(), { throttle: true, nitro: true }, 2.5);
assert(b.speed > a.speed + 8 && b.nitro < 0.4, 'nitro');
c = run(car(), { throttle: true }, 2); run(c, { brake: true, steer: 1 }, 0.4);
assert(c.drifting, 'drift');
c = run(car(), { throttle: true, steer: -1 }, 6);
assert(Math.abs(c.lat) <= track.halfWidth - 1.29, 'wall');
const rear = car(), front = car(); front.z += 4; rear.vz = 30;
assert(TR.Physics.collide(rear, front) > 0 && front.vz > rear.vz, 'collision');
console.log('All logic tests passed.');
