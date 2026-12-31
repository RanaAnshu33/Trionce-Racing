/* Follows one run in the live game: distance, coin pickups, overtakes, bonuses and crashes.
   No rendering code, so it is tested against the real driving physics in Node. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const HARD_HIT = 12;                 /* circuit collisions softer than this do not damage the car */
  const ROAD_BONUS = 100, CLEAN_BONUS = 50;

  TR.createSession = ({ run, road, race, penalty, seed = 1 }) => {
    const car = road ? road.car : race.player;
    const tracker = TR.score.createTracker();
    let coins = null, lap = 1, segment = null, lastS = car.s, px = car.x, pz = car.z, time = 0, crashAt = -10;
    if (race) {
      let n = seed % 2147483646 + 1;
      coins = TR.score.layCoins(race.track.length, race.track.halfWidth, () => (n = (n * 16807) % 2147483647) / 2147483647, 30, 30);
      lap = car.lap;
    }

    function pass(out, id, gap, side, closing, touched) {
      const kind = tracker.update(id, gap, side, closing, touched);
      if (kind) out.push({ type: 'overtake', kind, ...run.overtake(kind, time) });
    }

    /* call after every physics step with the events that step produced */
    function step(events, dt) {
      const out = [];
      const moved = Math.hypot(car.x - px, car.z - pz);
      px = car.x; pz = car.z;
      if ((road || race).countdown > 0) { lastS = car.s; return out; }
      time += dt;
      const forward = car.vx * Math.sin(car.h) + car.vz * Math.cos(car.h) > 0.3;
      if (forward && moved < 6) run.move(moved);

      let wreck = false, finished = false;
      for (const ev of events) {
        if (ev.type === 'road') { ev.bonus = ROAD_BONUS + (ev.clean ? CLEAN_BONUS : 0); run.bonus(ev.bonus); }
        else if (ev.type === 'finish') { finished = true; if (race) run.bonus(TR.score.FINISH_BONUS(ev.position)); }
        else if (ev.type === 'crash' && (road || (ev.power > HARD_HIT && time - crashAt > 2))) {
          crashAt = time;
          if (run.crash(penalty)) wreck = true;
          out.push({ type: 'damage', left: Math.max(0, run.maxHits - run.hits) });
        }
      }

      let list = coins;
      if (road) {
        const seg = road.onSegment;
        if (seg !== segment) { segment = seg; lastS = car.s; }
        list = seg.coins;
      } else if (car.lap > lap) {          /* coins come back every lap */
        lap = car.lap;
        coins.forEach(c => { c.taken = false; });
      }
      for (const c of TR.score.collect(list, lastS, car.s, car.lat)) {
        run.coin(c);
        out.push({ type: 'coin', gold: c.gold, value: c.gold ? 5 : 1, at: c });
      }
      lastS = car.s;

      if (road) {
        if (!road.fork) road.current.hazards.forEach((h, i) => {
          if (h.type !== 'traffic' || h.dead || !road.live(h)) return;
          pass(out, road.current.id + ':' + i, h.s - car.s, Math.abs(h.lat - car.lat), car.speed - h.speed, !!h.struck);
        });
      } else {
        race.cars.slice(1).forEach((o, i) => pass(out, 'rival' + i, o.progress - car.progress, Math.abs(o.lat - car.lat),
          car.speed - o.speed, o.touched != null && race.time - o.touched < 1.5));
      }
      if (wreck && !finished) out.push({ type: 'wreck' });
      return out;
    }

    /* coins close enough to draw, with their world positions */
    function visibleCoins() {
      const out = [];
      const add = (c, p) => { if (!c.pos) c.pos = p(); out.push(c); };
      if (race) {
        const L = race.track.length;
        for (const c of coins) {
          if (c.taken) continue;
          const d = ((c.s - car.s) % L + L) % L;
          if (d < 220 || d > L - 20) add(c, () => { const q = race.track.at(c.s, c.lat); return { x: q.x, y: 0, z: q.z }; });
        }
        return out;
      }
      for (const c of road.current.coins) if (!c.taken && c.s > car.s - 20 && c.s < car.s + 220) add(c, () => road.current.at(c.s, c.lat));
      if (road.nearJunction) for (const seg of Object.values(road.children)) for (const c of seg.coins) if (!c.taken && c.s < 250) add(c, () => seg.at(c.s, c.lat));
      return out;
    }

    return { run, step, visibleCoins };
  };
})(typeof window !== 'undefined' ? window : globalThis);
