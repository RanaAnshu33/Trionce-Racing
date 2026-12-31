/* Scoring, overtakes, coins, leaderboards, and the server's validation. */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
['config', 'score', 'leaderboard', 'physics', 'openroad', 'track', 'race'].forEach(f => require('../js/' + f + '.js'));
const { createServer } = require('../server/server.js');
const TR = globalThis.TR, S = TR.score, B = TR.board, dt = 1 / 60;

assert.deepStrictEqual([0, 99, 100, 250, 1999].map(S.distancePoints), [0, 0, 10, 20, 190]);
assert.deepStrictEqual([0, 2000, 6000, 15000, 40000].map(p => S.tier(p).name), ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond']);

/* overtakes: drive past a slower car at a given side distance */
function pass(side, { touch = false, from = 30, closing = 10 } = {}) {
  const t = S.createTracker(), out = [];
  for (let gap = from; gap > -30; gap -= closing * dt) out.push(t.update('a', gap, side, closing, touch && Math.abs(gap) < 2));
  for (let gap = 30; gap > -30; gap -= closing * dt) out.push(t.update('a', gap, side, closing, false));
  return out.filter(Boolean);
}
assert.deepStrictEqual(pass(2.4), ['perfect']);
assert.deepStrictEqual(pass(3.5), ['close']);
assert.deepStrictEqual(pass(7), ['normal']);
assert.deepStrictEqual(pass(2.4, { touch: true }).length, 1, 'only the later clean pass may count');
const never = S.createTracker();
assert.strictEqual(never.update('b', -20, 3, 5, false), null, 'car that started behind');
never.update('c', 20, 3, 5, false);
assert.strictEqual(never.update('c', -20, 3, 5, false), null, 'teleport is not a pass');

const run = S.createRun('road', 3);
run.move(1234);
assert.deepStrictEqual(run.overtake('normal', 10), { points: 50, combo: 1, bonus: 0 });
assert.deepStrictEqual(run.overtake('close', 13), { points: 100, combo: 2, bonus: 25 });
assert.deepStrictEqual(run.overtake('perfect', 15), { points: 150, combo: 3, bonus: 50 });
assert.strictEqual(run.overtake('normal', 40).combo, 1, 'combo expires');
run.coin({ gold: false }); run.coin({ gold: true });
const t = run.totals();
assert.deepStrictEqual([t.distanceScore, t.overtakeScore, t.bonusScore, t.total, t.coins, t.overtakes], [120, 350, 75, 545, 6, 4]);
assert(!run.crash(150) && !run.crash(150) && run.crash(150), 'third crash wrecks a 3-hit car');

/* coins: on every road, different per route, collectible by driving over them */
const road = new TR.OpenRoad(TR.CARS[0], { seed: 5 });
const all = [road.current, ...Object.values(road.children)];
assert(all.every(s => s.coins.length > 10), 'every road has coins');
assert.strictEqual(new Set(all.map(s => JSON.stringify(s.coins))).size, all.length, 'routes differ');
let gold = 0, total = 0;
for (let i = 0; i < 200; i++) for (const c of new TR.Segment('forest', { x: 0, y: 0, z: 0, h: 0 }, 0, road.rand, i).coins) { total++; gold += c.gold; }
assert(gold > 0 && gold / total < 0.04, 'gold is rare: ' + gold / total);
const coins = [{ s: 100, lat: 2 }, { s: 103, lat: -4 }];
assert.strictEqual(S.collect(coins, 98.6, 100.1, 2.5).length, 1);
assert.strictEqual(S.collect(coins, 98.6, 100.1, 2.5).length, 0, 'taken once');
assert.strictEqual(S.collect(coins, 102, 104, 2).length, 0, 'wrong lane');

/* leaderboard periods */
const board = B.blank(), now = new Date(2026, 11, 30, 12).getTime(), DAY = 86400000;
B.submit(board, { id: '1', user: 'Ann', score: 900, coins: 1, distance: 10 }, now - 20 * DAY);
B.submit(board, { id: '2', user: 'Bob', score: 500, coins: 2, distance: 20 }, now - 2 * DAY);
B.submit(board, { id: '3', user: 'Cat', score: 300, coins: 3, distance: 30 }, now);
assert(!B.submit(board, { id: '3', user: 'Cat', score: 300, coins: 3, distance: 30 }, now), 'duplicate');
const names = p => B.table(board, p, now).map(r => r.user);
assert.deepStrictEqual([names('all'), names('weekly'), names('daily')], [['Ann', 'Bob', 'Cat'], ['Bob', 'Cat'], ['Cat']]);

(async () => {
  const file = path.join(os.tmpdir(), 'trionce-test-' + process.pid + '.json');
  let clock = now;
  const server = createServer({ file, now: () => clock }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (p, body) => {
    const r = await fetch(base + p, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await r.text();
    try { return { status: r.status, ...JSON.parse(text) }; } catch (e) { return { status: r.status, text }; }
  };
  const player = { name: 'Racer', key: 'Secret123' };
  const { token } = await call('/api/session', player);
  assert(token);
  assert.strictEqual((await call('/api/session', { ...player, key: 'Other1234' })).status, 403);
  const stats = { distance: 1000, coins: 20, gold: 1, bonus: 300, counts: { normal: 2, close: 1, perfect: 1 } };
  assert.strictEqual((await call('/api/run/finish', { token: 'nope', runId: 'x', stats })).status, 401);
  const start = async () => (await call('/api/run/start', { token })).runId;
  let runId = await start();
  clock += 2000;
  assert.strictEqual((await call('/api/run/finish', { token, runId, stats })).status, 422, 'too fast');
  clock += 60000;
  for (const bad of [{ coins: 900 }, { bonus: 99999 }, { distance: -5 }, { gold: 9 }, { counts: { normal: 500, close: 0, perfect: 0 } }]) {
    assert([400, 422].includes((await call('/api/run/finish', { token, runId, stats: { ...stats, ...bad } })).status), JSON.stringify(bad));
  }
  const ok = await call('/api/run/finish', { token, runId, stats: { ...stats, total: 999999 } });
  assert.deepStrictEqual([ok.status, ok.score, ok.rank], [200, 100 + 350 + 300, 1], 'server computes the score');
  assert.strictEqual((await call('/api/run/finish', { token, runId, stats })).status, 409, 'duplicate submission');
  assert.strictEqual((await call('/api/leaderboard?period=daily')).rows[0].score, 750);
  for (const p of ['/server/data.json', '/server/server.js', '/../etc/passwd', '/js/..%2fserver%2fdata.json']) assert.strictEqual((await call(p)).status, 404, p);
  assert.strictEqual((await call('/js/score.js')).status, 200);
  assert(!fs.readFileSync(file, 'utf8').includes('Secret123'), 'plain key on disk');
  server.close(); fs.unlinkSync(file);
  console.log('Scoring, leaderboard and server tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
