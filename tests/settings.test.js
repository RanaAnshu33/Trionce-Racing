/* Every driving setting must change how the car behaves. Also the saved driver profile. */
const assert = require('assert');
['config', 'score', 'track', 'physics', 'race', 'openroad', 'settings', 'profile'].forEach(f => require('../js/' + f + '.js'));
const TR = globalThis.TR, S = TR.settings, dt = 1 / 60;
const flat = { halfWidth: 1e6, constrain() {} };
const make = (group, key, value) => { const s = S.defaults(); if (group) s[group][key] = value; return s; };

/* drive a scripted manoeuvre with one setting changed and record the result */
function run(settings, { speed = 0, input, secs = 1, gear }) {
  const c = TR.Physics.createCar(TR.CARS[2]);
  Object.assign(c, { tune: S.tune(settings), vz: speed, gear, nitro: 1 });
  let path = 0, slide = 0;
  for (let i = 0; i < secs / dt; i++) {
    TR.Physics.step(c, { steer: 0, throttle: false, brake: false, nitro: false, ...input }, flat, dt);
    path += c.speed * dt;
    slide += Math.abs(c.vx * -Math.cos(c.h) + c.vz * Math.sin(c.h)) * dt;
  }
  return { speed: c.speed, turned: Math.abs(c.h), path, slide, gear: c.gear };
}
function differs(label, group, key, a, b, scenario, metric, order) {
  const x = run(make(group, key, a), scenario)[metric], y = run(make(group, key, b), scenario)[metric];
  assert(order(x, y), `${label}: ${metric} ${x.toFixed(3)} vs ${y.toFixed(3)}`);
  console.log(`  ${label.padEnd(24)} ${metric.padEnd(6)} ${String(a).padEnd(6)}${x.toFixed(2).padStart(8)}   ${String(b).padEnd(6)}${y.toFixed(2).padStart(8)}`);
}
const less = (x, y) => x < y - 0.01, more = (x, y) => x > y + 0.01;
const turn = { speed: 30, input: { steer: 1, throttle: true } };
differs('steering sensitivity', 'steering', 'sensitivity', 0, 100, turn, 'turned', less);
differs('handling sensitivity', 'handling', 'handling', 0, 100, { speed: 60, input: { steer: 1, throttle: true } }, 'turned', less);
differs('steering response', 'handling', 'response', 0, 100, { ...turn, secs: 0.3 }, 'turned', less);
differs('acceleration response', 'handling', 'accel', 0, 100, { input: { throttle: true }, secs: 2 }, 'speed', less);
differs('brake sensitivity', 'handling', 'brake', 0, 100, { speed: 50, input: { brake: true }, secs: 0.8 }, 'speed', more);
differs('drift control', 'handling', 'drift', 0, 100, { speed: 45, input: { steer: 1, brake: true } }, 'slide', more);
differs('traction control', 'handling', 'traction', 0, 100, { speed: 8, input: { steer: 1, throttle: true } }, 'speed', less);
differs('ABS off/on (distance)', 'handling', 'abs', false, true, { speed: 50, input: { brake: true }, secs: 2.5 }, 'path', more);
differs('stability off/on', 'handling', 'stability', false, true, { speed: 55, input: { steer: 1, throttle: true } }, 'slide', more);
differs('manual, stuck in 1st', 'gameplay', 'gearbox', 'manual', 'auto', { input: { throttle: true }, secs: 6 }, 'speed', less);
assert(run(make('gameplay', 'gearbox', 'manual'), { speed: 2, gear: 5, input: { throttle: true }, secs: 0.5 }).speed <
  run(make('gameplay', 'gearbox', 'manual'), { speed: 2, gear: 1, input: { throttle: true }, secs: 0.5 }).speed, 'high gear lugs');

/* input shaping, assist, frame limiter, saved data */
const raw = { steer: 1, throttle: false, brake: false, nitro: false };
const first = smooth => S.createShaper().shape(raw, make('steering', 'smoothness', smooth), dt).steer;
assert(first(0) === 1 && first(100) < 0.1, 'smoothness');
const toggle = S.createShaper(), tg = make('gameplay', 'nitro', 'toggle'), press = n => toggle.shape({ ...raw, nitro: n }, tg, dt).nitro;
assert.deepStrictEqual([press(true), press(false), press(true), press(false)], [true, true, false, false], 'nitro toggle');
const auto = make(); auto.steering.auto = true;
assert.strictEqual(S.aid(0, 0.8, auto), 0.8, 'auto steering still works when switched on');
assert.strictEqual(S.aid(0, 0.8, make()), 0, 'by default the car never steers itself');
assert.strictEqual(S.aid(0.5, -0.8, make()), 0.5, 'by default the input is not changed');
const a = make(); a.steering.assist = true;
const strength = v => { a.steering.strength = v; return S.aid(0, 0.8, a); };
assert(strength('low') < strength('medium') && strength('medium') < strength('high'), 'assist strength');
for (const [hz, fps, want] of [[60, 30, 30], [60, 60, 60], [120, 90, 90], [144, 60, 60], [60, 90, 60]]) {
  const due = S.createLimiter(); let n = 0;
  for (let i = 0; i < hz * 10; i++) if (due(1000 + i * 1000 / hz, fps)) n++;
  assert(Math.abs(n / 10 - want) <= 1, `limiter ${hz}Hz ${fps}: ${n / 10}`);
}
assert.deepStrictEqual(S.clean({ handling: { brake: 999, abs: 'yes' }, sound: { master: 5 } }).handling, S.defaults().handling);
assert.strictEqual(S.clean({ sound: { master: 5 } }).sound.master, 5);

/* traffic density and difficulty */
const road = new TR.OpenRoad(TR.CARS[0], { seed: 9 });
const count = type => [...Array(300)].map((_, i) => new TR.Segment(type, { x: 0, y: 0, z: 0, h: 0 }, 0, road.rand, i).hazards.filter(h => road.live(h) && (h.type === 'traffic') === (type === 'neon')).length).reduce((x, y) => x + y) / 300;
road.rules.traffic = 0; assert.strictEqual(count('neon'), 0);
road.rules.traffic = 0.5; const low = count('neon'); road.rules.traffic = 1.8; assert(count('neon') > low * 2.5, 'traffic density');
road.rules.hazards = 0.6; const easy = count('peak'); road.rules.hazards = 1.4; assert(count('peak') > easy * 1.8, 'difficulty hazards');

/* profile: no sign-up, progress kept, older saved profiles carried over */
const mem = (m = {}) => ({ read: k => m[k] ? JSON.parse(m[k]) : null, write: (k, v) => { m[k] = JSON.stringify(v); }, m });
const fresh = mem(), start = TR.createProfile(fresh, mem());
const driver = start.open().username;
assert(/^Driver_[0-9a-f]{6}$/.test(driver), 'new driver name');
start.saveData({ n: 5 });
const again = TR.createProfile(fresh, mem());
assert.strictEqual(again.open().username, driver);
assert.strictEqual(again.loadData().n, 5);
assert.strictEqual(again.netKey(), TR.createProfile(fresh, mem()).open() && again.netKey());
const old = mem();
old.write('trionce-users', { a: { username: 'Slow' }, b: { username: 'OldHand' } });
old.write('trionce-data:a', { progress: { points: 10 } });
old.write('trionce-data:b', { progress: { points: 4321 } });
assert.strictEqual(TR.createProfile(old, mem()).open().username, 'OldHand', 'saved progress carried over');
console.log('Settings and profile tests passed.');
