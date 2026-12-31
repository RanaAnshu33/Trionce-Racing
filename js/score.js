/* Scoring rules, overtake detection and coin layout. No rendering code; shared with the server. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const OVERTAKE = { normal: 50, close: 100, perfect: 150 };
  const COMBO_SECONDS = 6;
  const TIERS = [['Bronze', 0, '#c8814a'], ['Silver', 2000, '#c9d3df'], ['Gold', 6000, '#ffc933'], ['Platinum', 15000, '#7fe7e0'], ['Diamond', 40000, '#8fb7ff']];
  const FINISH_BONUS = position => [1000, 600, 400][position - 1] || 100;

  const tier = points => {
    let i = 0;
    while (i + 1 < TIERS.length && points >= TIERS[i + 1][1]) i++;
    return { name: TIERS[i][0], color: TIERS[i][2], next: TIERS[i + 1] ? { name: TIERS[i + 1][0], at: TIERS[i + 1][1] } : null };
  };
  const distancePoints = metres => Math.floor(metres / 100) * 10;
  const overtakePoints = n => n.normal * OVERTAKE.normal + n.close * OVERTAKE.close + n.perfect * OVERTAKE.perfect;

  function createRun(mode, maxHits, id) {
    return {
      id: id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
      mode, maxHits, distance: 0, coins: 0, gold: 0, hits: 0, submitted: false,
      counts: { normal: 0, close: 0, perfect: 0 }, combo: 0, lastPass: -1e9, extra: 0, penalty: 0,
      move(metres) { this.distance += metres; },
      coin(c) { this.coins += c.gold ? 5 : 1; if (c.gold) this.gold++; },
      overtake(kind, time) {
        this.counts[kind]++;
        this.combo = time - this.lastPass <= COMBO_SECONDS ? this.combo + 1 : 1;
        this.lastPass = time;
        const bonus = Math.min(200, 25 * (this.combo - 1));
        this.extra += bonus;
        return { points: OVERTAKE[kind], combo: this.combo, bonus };
      },
      bonus(points) { this.extra += points; },
      crash(penalty) { this.hits++; this.combo = 0; this.lastPass = -1e9; this.penalty += penalty; return this.hits >= this.maxHits; },
      totals() {
        const distanceScore = distancePoints(this.distance), overtakeScore = overtakePoints(this.counts);
        const bonusScore = Math.max(0, this.extra - this.penalty);
        const overtakes = this.counts.normal + this.counts.close + this.counts.perfect;
        return { distance: Math.floor(this.distance), overtakes, coins: this.coins, gold: this.gold, distanceScore, overtakeScore, bonusScore, total: distanceScore + overtakeScore + bonusScore };
      }
    };
  }

  /* An overtake is a vehicle that was clearly ahead, was driven alongside without contact,
     and is now clearly behind. Each vehicle can be scored once per run. */
  function createTracker() {
    const seen = new Map();
    return {
      /* gap: metres the other vehicle is ahead; side: distance between the two centre lines */
      update(id, gap, side, closing, touched) {
        let v = seen.get(id);
        if (!v) seen.set(id, v = { armed: false, side: 1e9, last: gap, done: false, spoiled: false });
        const jumped = Math.abs(gap - v.last) > 12;      /* a teleport or lap wrap is not a pass */
        v.last = gap;
        if (v.done) return null;
        if (jumped) { v.armed = false; return null; }
        if (touched) v.spoiled = true;
        if (gap > 5) { v.armed = true; v.side = 1e9; v.spoiled = !!touched; return null; }
        if (!v.armed) return null;
        if (gap > -5) v.side = Math.min(v.side, side);
        if (gap > -5 || closing <= 0) return null;
        v.armed = false;
        if (v.spoiled || v.side > 14) return null;
        v.done = true;
        return v.side < 2.8 ? 'perfect' : v.side < 4 ? 'close' : 'normal';
      }
    };
  }

  /* Coin lines along a road. `rand` makes each route's arrangement its own. */
  function layCoins(length, halfWidth, rand, from = 90, to = 90) {
    const coins = [], lane = halfWidth * 0.55, lanes = [-lane, 0, lane];
    for (let s = from; s < length - to; s += 55 + rand() * 45) {
      const pick = () => lanes[Math.floor(rand() * 3)];
      if (rand() < 0.07) { coins.push({ s, lat: pick(), gold: true }); continue; }
      const shape = Math.floor(rand() * 3), a = pick(), b = pick(), n = 4 + Math.floor(rand() * 4);
      for (let i = 0; i < n && s + i * 5 < length - to; i++) {
        const u = i / (n - 1);
        const lat = shape === 0 ? a : shape === 1 ? a + (b - a) * u : a * 0.4 + Math.sin(u * Math.PI * 2) * lane * 0.8;
        coins.push({ s: s + i * 5, lat, gold: false });
      }
      s += n * 5;
    }
    return coins;
  }

  /* Coins between the car's last and current road position are picked up. */
  function collect(coins, from, to, lat) {
    const lo = Math.min(from, to) - 1.6, hi = Math.max(from, to) + 1.6, got = [];
    if (hi - lo > 25) return got;
    for (const c of coins) if (!c.taken && c.s >= lo && c.s <= hi && Math.abs(c.lat - lat) < 1.8) { c.taken = true; got.push(c); }
    return got;
  }

  TR.score = { OVERTAKE, TIERS, FINISH_BONUS, tier, distancePoints, overtakePoints, createRun, createTracker, layCoins, collect };
})(typeof window !== 'undefined' ? window : globalThis);
