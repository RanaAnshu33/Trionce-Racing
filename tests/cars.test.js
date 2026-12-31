const assert = require('assert'), fs = require('fs'), path = require('path');
for (const f of ['config', 'physics']) require('../js/' + f + '.js');
const TR = globalThis.TR, P = TR.Physics;
const cars = TR.CARS.filter(c => c.premium);
assert.strictEqual(cars.length, 4);
for (const k of ['id', 'name', 'photo', 'style', 'top', 'accel', 'handling', 'brake', 'engine']) assert.strictEqual(new Set(cars.map(c => c[k])).size, 4, k + ' differs per car');
for (const c of cars) assert(fs.existsSync(path.join(__dirname, '..', c.photo)), c.photo);

const road = { constrain() {} };
function drive(stats, input, seconds, speed = 0) {
  const c = Object.assign(P.createCar(stats), { vz: speed });
  for (let i = 0; i < seconds * 60; i++) P.step(c, input, road, 1 / 60);
  return c;
}
const table = cars.map(s => ({
  name: s.name,
  after4s: +drive(s, { throttle: true, steer: 0 }, 4).speed.toFixed(1),
  top: +drive(s, { throttle: true, steer: 0 }, 60).speed.toFixed(1),
  stop: +drive(s, { brake: true, steer: 0 }, 1, 50).speed.toFixed(1),
  turn: +Math.abs(drive(s, { throttle: true, steer: 1 }, 1.5, 30).h).toFixed(2),
  drift: +Math.abs(drive(s, { brake: true, steer: 1 }, 1, 45).h).toFixed(2)
}));
console.table(table);
for (const k of ['after4s', 'top', 'stop', 'turn']) assert.strictEqual(new Set(table.map(r => r[k])).size, 4, 'driving differs: ' + k);

/* a heavy SUV is moved less than a light car in contact */
const [light, suv] = [cars[0], cars[1]];
const a = Object.assign(P.createCar(light), { x: 0, z: 0, vz: 20 }), b = Object.assign(P.createCar(suv), { x: 0, z: 4, vz: 0 });
P.collide(a, b);
assert(20 - a.vz > b.vz, 'light car loses more speed than the SUV gains');
assert(Math.abs(a.stats.mass * 20 - (a.stats.mass * a.vz + b.stats.mass * b.vz)) < 1e-9, 'momentum kept');
console.log('Premium car tests passed.');
