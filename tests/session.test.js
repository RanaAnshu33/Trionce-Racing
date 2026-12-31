/* Real gameplay: drive the actual physics with a simple driver and check what gets counted. */
const assert = require('assert');
['config', 'score', 'leaderboard', 'settings', 'physics', 'openroad', 'track', 'race', 'session'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR, S = TR.score, dt = 1 / 60;
const idle = { steer: 0, throttle: false, brake: false, nitro: false };

/* steer towards a lane, choosing coins and dodging traffic */
function steerTo(car, q) {
  let d = Math.atan2(q.x - car.x, q.z - car.z) - car.h;
  return Math.max(-1, Math.min(1, -Math.atan2(Math.sin(d), Math.cos(d)) * 3));
}

function roadRun(seed, seconds, maxHits = 99) {
  const road = new TR.OpenRoad(TR.CARS[0], { seed, assist: false });
  const run = S.createRun('road', maxHits), session = TR.createSession({ run, road, penalty: 150 });
  const seen = { coin: 0, overtake: 0, damage: 0, wreck: 0, value: 0 }, kinds = {};
  let odometer = 0, x = road.car.x, z = road.car.z, during = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const car = road.car, seg = road.onSegment;
    const coin = seg.coins.find(c => !c.taken && c.s > car.s + 3);
    let lat = coin ? coin.lat : 0;
    const near = seg.hazards.find(h => !h.dead && road.live(h) && h.s > car.s - 6 && h.s < car.s + 45 && Math.abs(h.lat - lat) < 3.2);
    if (near) lat = near.lat + (near.lat > 0 ? -3.4 : 3.4);
    const aim = road.ahead(12 + car.speed * 0.25), ctrl = { steer: steerTo(car, { x: aim.x - aim.tz * lat, z: aim.z + aim.tx * lat }), throttle: car.speed < 38, brake: false, nitro: false };
    const events = road.update(ctrl, dt);
    for (const e of session.step(events, dt)) { seen[e.type]++; if (e.type === 'coin') seen.value += e.value; if (e.kind) kinds[e.kind] = (kinds[e.kind] || 0) + 1; }
    odometer += Math.hypot(car.x - x, car.z - z); x = car.x; z = car.z;
    if (road.countdown > 0) during = run.distance;
    if (seen.wreck) break;
  }
  return { run, road, seen, kinds, odometer, during };
}

const a = roadRun(11, 150);
const t = a.run.totals();
console.log('road', JSON.stringify({ ...t, hits: a.run.hits, roads: a.road.roads, kinds: a.kinds }));
assert.strictEqual(a.during, 0, 'nothing counts during the countdown');
assert(Math.abs(a.run.distance - a.odometer) < a.odometer * 0.01, 'distance matches the path driven');
assert(t.distance > 3000 && a.road.roads >= 3);
assert.strictEqual(t.distanceScore, Math.floor(t.distance / 100) * 10);
assert(t.coins > 50 && t.coins === a.seen.value, 'coins collected by driving');
assert(t.overtakes >= 5 && t.overtakes === a.seen.overtake, 'overtakes detected');
assert(t.bonusScore > 0);
assert.strictEqual(t.total, t.distanceScore + t.overtakeScore + t.bonusScore);

/* standing still earns nothing, and reversing is not distance */
{
  const road = new TR.OpenRoad(TR.CARS[0], { seed: 3, assist: false }), run = S.createRun('road', 3), s = TR.createSession({ run, road, penalty: 1 });
  for (let i = 0; i < 600; i++) s.step(road.update(idle, dt), dt);
  assert(run.distance < 0.5 && run.coins === 0);
}

/* driving into everything wrecks the car */
{
  const road = new TR.OpenRoad(TR.CARS[0], { seed: 4, assist: false }), run = S.createRun('road', 3), s = TR.createSession({ run, road, penalty: 150 });
  let wrecked = false;
  for (let i = 0; i < 60 * 90 && !wrecked; i++) {
    const car = road.car, h = road.current.hazards.find(h => h.type === 'traffic' && !h.struck && road.live(h) && h.s > car.s - 2);
    const aim = road.ahead(14), lat = h ? h.lat : 0;
    const events = road.update({ steer: steerTo(car, { x: aim.x - aim.tz * lat, z: aim.z + aim.tx * lat }), throttle: true, brake: false, nitro: false }, dt);
    wrecked = s.step(events, dt).some(e => e.type === 'wreck');
  }
  assert(wrecked && run.hits === 3, 'wreck after three hits, got ' + run.hits);
}

/* circuit: rivals are overtaken, coins are on the track and return each lap */
for (const env of Object.keys(TR.ENVIRONMENTS)) {
  const track = new TR.Track(TR.ENVIRONMENTS[env]), race = new TR.Race(track, { car: TR.CARS[2], laps: 2, difficulty: 0.82 });
  const run = S.createRun('circuit', 99), s = TR.createSession({ run, race, penalty: 100 });
  let done = false, lapCoins = [0, 0], finishBonus = false;
  for (let i = 0; i < 60 * 300 && !done; i++) {
    const car = race.player, lap = car.lap;
    const events = race.update({ ...idle, throttle: true, nitro: true, ...race.aiInput(car) }, dt);
    for (const e of s.step(events, dt)) if (e.type === 'coin') lapCoins[lap - 1]++;
    done = events.some(e => e.type === 'finish');
    if (i === 10) assert(s.visibleCoins().length > 0, 'coins visible on ' + env);
  }
  const r = run.totals();
  console.log(env.padEnd(9), JSON.stringify({ distance: r.distance, overtakes: r.overtakes, coins: r.coins, total: r.total, laps: lapCoins }));
  assert(done && Math.abs(r.distance - 2 * track.length) < track.length * 0.15, 'two laps of distance ' + r.distance);
  assert(r.overtakes <= 5 && r.coins > 0 && lapCoins[1] > 0 && r.bonusScore >= 100);
}
console.log('Gameplay scoring tests passed.');
