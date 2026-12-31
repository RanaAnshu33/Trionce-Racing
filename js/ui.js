/* Screens, HUD, minimap and notifications. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const $ = id => document.getElementById(id);
  const fmt = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`;

  const SCREENS = ['settings', 'menu', 'cars', 'garage', 'tracks', 'pause', 'finish', 'board', 'roads', 'loading'];
  let toastTimer, map = null;

  TR.ui = {
    $, fmt,
    show(name) {
      SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== name));
    },
    hud(visible) { $('hud').classList.toggle('hidden', !visible); },

    toast(text, sub = '', kind = '') {
      const el = $('toast');
      el.innerHTML = '';
      const b = document.createElement('b'), s = document.createElement('span');
      b.textContent = text; s.textContent = sub;
      el.append(b, s);
      el.className = 'show ' + kind;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.className = ''; }, 1600);
    },
    countdown(n) {
      const el = $('countdown');
      el.textContent = n === null ? '' : n || 'GO!';
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    },

    prepareMap(track) {
      const xs = track.samples.map(p => -p.x), ys = track.samples.map(p => -p.z);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const size = 200, k = 140 / Math.max(maxX - minX, maxY - minY);
      const tx = x => size / 2 + (-x - (minX + maxX) / 2) * k;
      const ty = z => size / 2 + (-z - (minY + maxY) / 2) * k;
      map = { track, tx, ty };
    },

    drawMap(race) {
      if (!map) return;
      const g = $('minimap').getContext('2d'), { track, tx, ty } = map;
      g.clearRect(0, 0, 200, 200);
      g.lineJoin = 'round';
      g.beginPath();
      track.samples.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](tx(p.x), ty(p.z)));
      g.closePath();
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 11; g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke();
      for (const c of race.cars.slice(1)) {
        g.fillStyle = '#' + c.color.toString(16).padStart(6, '0');
        g.beginPath(); g.arc(tx(c.x), ty(c.z), 5, 0, 7); g.fill();
      }
      const p = race.player;
      g.save();
      g.translate(tx(p.x), ty(p.z));
      g.rotate(Math.atan2(-Math.sin(p.h), Math.cos(p.h)));
      g.fillStyle = '#ff1f2d'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -12); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath();
      g.fill(); g.stroke();
      g.restore();
    },

    setMode(mode) {
      const road = mode === 'road';
      $('hud').classList.toggle('road', road);
      $('poslabel').textContent = road ? 'HITS LEFT' : 'POS.';
      $('laplabel').textContent = road ? 'ROAD' : 'LAP';
      $('chooser').classList.add('hidden');
    },

    gauges(p) {
      const kmh = Math.round(p.speed * 3.6);
      $('speed').textContent = kmh;
      $('gear').textContent = p.vx * Math.sin(p.h) + p.vz * Math.cos(p.h) < -0.5 ? 'R' : p.gear || 1;
      $('speedbar').style.width = Math.min(100, kmh / 3.2) + '%';
      $('nos').style.setProperty('--nos', (p.nitro * 360) + 'deg');
      $('nos').classList.toggle('active', p.nitroOn);
      $('driftlabel').classList.toggle('hidden', !p.drifting);
    },

    updateRoad(road) {
      const p = road.car, seg = road.onSegment;
      this.gauges(p);
      $('lap').textContent = `${Math.min(road.roads + 1, road.trip)}/${road.trip}`;
      $('time').textContent = fmt(road.time);
      $('routename').textContent = TR.ROADS[seg.env].name;
      $('routeinfo').textContent = road.fork ? 'Junction: steer into a road' : `Junction in ${Math.max(0, Math.round(road.toJunction / 10) * 10)} m`;
      $('progressfill').style.width = Math.min(100, p.s / seg.length * 100) + '%';
      $('wrongway').classList.add('hidden');
      $('chooser').classList.toggle('hidden', !road.nearJunction);
      if (road.nearJunction) for (const b of $('chooser').children) {
        const d = Number(b.dataset.choice), name = TR.ROADS[road.children[d].env].name;
        if (b.lastChild.textContent !== name) b.lastChild.textContent = name;
        b.classList.toggle('selected', d === road.intent);
      }
      this.drawRoadMap(road);
    },

    /* heading-up map of the roads around the car */
    drawRoadMap(road) {
      const g = $('minimap').getContext('2d'), p = road.car, sin = Math.sin(p.h), cos = Math.cos(p.h);
      g.clearRect(0, 0, 200, 200);
      g.save();
      g.beginPath(); g.arc(100, 100, 98, 0, 7); g.clip();
      for (const seg of road.active()) {
        g.beginPath();
        seg.samples.forEach((q, i) => {
          if (i % 4 && i !== seg.samples.length - 1) return;
          const dx = q.x - p.x, dz = q.z - p.z;
          const x = 100 - (dx * cos - dz * sin) * 0.32, y = 135 - (dx * sin + dz * cos) * 0.32;
          g[i ? 'lineTo' : 'moveTo'](x, y);
        });
        const chosen = seg === road.current || (road.nearJunction && seg === road.children[road.intent]);
        g.strokeStyle = chosen ? '#5fe0ff' : 'rgba(255,255,255,0.55)'; g.lineWidth = chosen ? 7 : 4; g.stroke();
      }
      g.fillStyle = '#ff1f2d'; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(100, 123); g.lineTo(109, 144); g.lineTo(100, 139); g.lineTo(91, 144); g.closePath(); g.fill(); g.stroke();
      g.restore();
    },

    update(race) {
      const p = race.player;
      this.gauges(p);
      $('pos').textContent = `${race.position}/${race.cars.length}`;
      $('lap').textContent = `${p.lap}/${race.laps}`;
      $('time').textContent = fmt(race.time);
      $('progressfill').style.width = Math.max(0, Math.min(100, p.progress / (race.laps * race.track.length) * 100)) + '%';
      $('wrongway').classList.toggle('hidden', !race.wrongWay());
      this.drawMap(race);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
