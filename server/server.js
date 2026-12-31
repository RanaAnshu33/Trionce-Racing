/* Trionce Racing server: serves the game and keeps a shared leaderboard. No packages needed.
   Run:  node server/server.js      then open http://localhost:8080
   Put it behind HTTPS before exposing it to the internet: each player's secret key is sent in the request. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
require('../js/score.js'); require('../js/leaderboard.js');
const TR = globalThis.TR;
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg' };
const MAX_SPEED = 100;          /* m/s, a little above the fastest car on nitro */

function createServer({ file = path.join(__dirname, 'data.json'), now = () => Date.now() } = {}) {
  let db = { users: {}, board: TR.board.blank() };
  try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const tokens = new Map(), runs = new Map(), attempts = new Map();
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(db)); fs.renameSync(file + '.tmp', file); };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const hash = (secret, salt) => crypto.scryptSync(secret, salt, 32).toString('hex');
  const fail = (status, error) => Object.assign(new Error(error), { status });
  const whole = v => Number.isInteger(v) && v >= 0 && v <= 1e7;

  function who(body) {
    const user = tokens.get(body.token);
    if (!user) throw fail(401, 'Please log in again.');
    return user;
  }

  /* Reject anything the game could not have produced in the time the run was open. */
  function check(stats, seconds) {
    const n = stats && stats.counts;
    const values = n && [stats.distance, stats.coins, stats.gold, stats.bonus, n.normal, n.close, n.perfect];
    if (!values || !values.every(whole)) throw fail(400, 'Malformed result.');
    const passes = n.normal + n.close + n.perfect;
    if (stats.distance > seconds * MAX_SPEED + 50) throw fail(422, 'Distance is impossible for the time played.');
    if (passes > stats.distance / 25 + 6) throw fail(422, 'Too many overtakes for the distance.');
    if (stats.coins > stats.distance / 3 + 25 || stats.gold * 5 > stats.coins) throw fail(422, 'Too many coins for the distance.');
    if (stats.bonus > 1500 + stats.distance * 4 + passes * 200) throw fail(422, 'Bonus is too high.');
  }

  const api = {
    'GET /api/health': () => ({ ok: true }),
    'POST /api/session': (body, ip) => {
      const { name: username, key: secret } = body;
      if (!/^[A-Za-z0-9_]{3,16}$/.test(username || '') || typeof secret !== 'string' || secret.length < 8 || secret.length > 100) throw fail(400, 'Invalid driver name or key.');
      const tries = attempts.get(ip) || { n: 0, at: now() };
      if (now() - tries.at > 60000) { tries.n = 0; tries.at = now(); }
      if (++tries.n > 30) throw fail(429, 'Too many attempts. Wait a minute.');
      attempts.set(ip, tries);
      const key = username.toLowerCase();
      if (!has(db.users, key)) {
        const salt = crypto.randomBytes(16).toString('hex');
        db.users[key] = { username, salt, hash: hash(secret, salt) };
        save();
      }
      const u = db.users[key];
      if (!crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(hash(secret, u.salt), 'hex'))) throw fail(403, 'That driver name belongs to another device on this server.');
      const token = crypto.randomBytes(24).toString('hex');
      tokens.set(token, u.username);
      return { token };
    },
    'POST /api/run/start': body => {
      const user = who(body), runId = crypto.randomBytes(16).toString('hex');
      runs.set(user, { runId, at: now() });         /* one open run per player */
      return { runId };
    },
    'POST /api/run/finish': body => {
      const user = who(body), run = runs.get(user);
      if (db.board.seen.includes(body.runId)) throw fail(409, 'This run was already submitted.');
      if (!run || run.runId !== body.runId) throw fail(404, 'Unknown run.');
      check(body.stats, (now() - run.at) / 1000);
      runs.delete(user);
      const s = body.stats;                          /* the score is computed here, not taken from the client */
      const score = TR.score.distancePoints(s.distance) + TR.score.overtakePoints(s.counts) + s.bonus;
      TR.board.submit(db.board, { id: run.runId, user, score, coins: s.coins, distance: s.distance }, now());
      save();
      const mine = TR.board.table(db.board, 'all', now()).find(r => r.user === user);
      return { score, rank: mine.rank, tier: mine.tier };
    },
    'GET /api/leaderboard': (body, ip, url) => {
      const period = ['daily', 'weekly', 'all'].includes(url.searchParams.get('period')) ? url.searchParams.get('period') : 'all';
      return { rows: TR.board.table(db.board, period, now()).slice(0, 100) };
    }
  };

  function serveFile(res, pathname) {
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    /* only the game's own files are public; never the data file */
    if (!/^(index\.html|trionce-racing-full\.html|css\/[\w-]+\.css|js\/[\w-]+\.js|assets\/cars\/[\w-]+\.jpg)$/.test(name)) { res.writeHead(404); return res.end('Not found'); }
    fs.readFile(path.join(ROOT, name), (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  }

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) return serveFile(res, url.pathname);
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 4096) req.destroy(); });
    req.on('end', () => {
      try {
        const handler = api[req.method + ' ' + url.pathname];
        if (!handler) throw fail(404, 'Not found.');
        if (req.method === 'POST' && !/^application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'JSON only.');
        send(200, handler(raw ? JSON.parse(raw) || {} : {}, req.socket.remoteAddress, url));
      } catch (e) {
        send(e.status || (e instanceof SyntaxError ? 400 : 500), { error: e.status ? e.message : 'Request failed.' });
      }
    });
  });
}

module.exports = { createServer };
if (require.main === module) {
  const port = process.env.PORT || 8080;
  createServer().listen(port, () => console.log(`Trionce Racing running at http://localhost:${port}`));
}
