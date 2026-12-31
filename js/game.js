/* Ties everything together: menu showroom, race loop, camera, saved settings. */
(function (root) {
  const TR = root.TR = root.TR || {};

  TR.start = function () {
    const ui = TR.ui, $ = ui.$, STEP = 1 / 60;
    const S = TR.settings, profile = TR.createProfile();
    let save = blank(), settingsPanel, settingsFrom = 'menu';

    function blank() {
      return { car: 0, paint: null, rimBy: {}, rim: TR.RIMS[0], glow: false, env: 'city', laps: 1, settings: S.defaults(), progress: { trips: 0, bestScore: 0, km: 0, races: 0, wins: 0, best: {}, coins: 0, points: 0, topScore: 0 } };
    }
    /* each account has its own saved garage, settings and progress */
    function load() {
      let data = profile.loadData();
      if (!data) {
        try { data = JSON.parse(localStorage.getItem('trionce-save')); localStorage.removeItem('trionce-save'); } catch (e) { data = null; }
      }
      save = Object.assign(blank(), data || {});
      save.settings = S.clean(save.settings);
      /* older saves had the car steering by itself: switch that off once; it can be turned back on in Settings */
      if (data && !data.manualSteer) Object.assign(save.settings.steering, { auto: false, assist: false });
      save.manualSteer = true;
      save.progress = Object.assign(blank().progress, save.progress);
      if (!TR.CARS[save.car]) save.car = 0;
      save.rimBy = Object.assign({}, save.rimBy);
      if (!TR.ENVIRONMENTS[save.env]) save.env = 'city';
    }
    const persist = () => profile.saveData(save);
    const cfg = () => save.settings;
    /* the chosen car with the player's paint; `i` lets the selection screen preview another one */
    const playerStats = (i = save.car) => ({ ...TR.CARS[i], color: (i === save.car ? save.paint : null) ?? TR.CARS[i].color });
    /* premium cars keep their own wheels unless the player picks a rim colour for them */
    const rimOf = s => s.premium ? (save.rimBy[s.id] ?? s.rim) : save.rim;
    const look = s => ({ style: s.style, accent: s.accent, ring: s.ring, rim: rimOf(s), underglow: save.glow });

    const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 2400);
    const raceScene = new THREE.Scene(), showScene = new THREE.Scene();
    const racePipe = TR.createPipeline(renderer, raceScene, camera);
    const showPipe = TR.createPipeline(renderer, showScene, camera);
    showPipe.setNight(true);

    let state = 'menu', track, world, race, road, mode = 'road', models = [], smoke, sparks, headlight;
    const view = { yaw: 0, zoom: 1, drag: null, idle: 0, garage: false, pick: null, swap: 1, dir: 1 };
    let camH = 0, acc = 0, last = performance.now(), clock = 0, shake = 0, finishTimer = 0, result = null;
    let lastHit = 0, tiltCheck = 0, hz = 0, lastRaf = 0;
    let run = null, session = null, coinView = null, onlineRun = null, cached = [], period = 'daily', boardFrom = 'menu';
    const online = TR.createOnline(), rank = TR.rankUI;
    const frames = [], shaper = S.createShaper(), due = S.createLimiter();
    const input = TR.createInput({ onPause: escape, isDriving: () => state === 'race', onAction: action });

    /* ---------- showroom (menu background) ---------- */
    const show = buildShowroom();

    function buildShowroom() {
      showScene.background = new THREE.Color(0x05070f);
      showScene.fog = new THREE.Fog(0x05070f, 18, 70);
      const pmrem = new THREE.PMREMGenerator(renderer);
      showScene.environment = pmrem.fromScene(new TR.addons.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      const key = new THREE.DirectionalLight(0xffffff, 2);
      key.position.set(5, 8, 4); key.castShadow = true;
      showScene.add(key, new THREE.HemisphereLight(0x4466ff, 0x220011, 0.8));
      const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0x0b0e18, metalness: 0.8, roughness: 0.3 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; showScene.add(floor);
      const rings = [[3.6, 0x19b8ff], [5.2, 0xff2035], [8, 0x19b8ff]].map(([r, c]) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 120), new THREE.MeshBasicMaterial({ color: c }));
        m.rotation.x = Math.PI / 2; m.position.y = 0.03; showScene.add(m); return m;
      });
      /* skyline of glowing pillars */
      const pillars = [];
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * Math.PI * 2, h = 3 + ((i * 37) % 13);
        const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), new THREE.MeshStandardMaterial({ color: 0x0c1122, emissive: i % 3 ? 0x0a2a66 : 0x5a0a20, emissiveIntensity: 0.9 }));
        m.position.set(Math.cos(a) * 24, h / 2, Math.sin(a) * 24); showScene.add(m); pillars.push(m);
      }
      const streaks = new TR.Particles(showScene, { max: 220, size: 0.22, additive: true });
      return { rings, streaks, key, floor, car: null };
    }

    function refreshShowCar() {
      if (show.car) { showScene.remove(show.car); TR.disposeTree(show.car); }
      const stats = playerStats(view.pick ?? save.car);
      show.car = TR.createCarModel(stats.color, look(stats));
      showScene.add(show.car);
    }

    function updateShowroom(dt) {
      view.idle += dt;
      if (!view.drag && view.idle > 2.5) view.yaw += dt * 0.25;
      const portrait = camera.aspect < 1, picking = carsOpen();
      let d = (portrait ? 12.5 : 7.8) * view.zoom;
      if (picking) {
        /* centre the car in the free area above (or beside) the cards, sized to fit it */
        const box = $('carstage').getBoundingClientRect(), w = innerWidth, h = innerHeight;
        if (box.width > 0 && box.height > 0) {
          camera.setViewOffset(w, h, w / 2 - (box.left + box.width / 2), h / 2 - (box.top + box.height * 0.58), w, h);
          d = Math.max(6.6, Math.min(17, Math.max(5.6 * h / (0.81 * box.width), 2.3 * h / (0.81 * box.height * 0.7)))) * view.zoom;
        }
      }
      camera.position.set(Math.sin(view.yaw) * d, picking ? 1.2 + d * 0.16 : 2.3, Math.cos(view.yaw) * d);
      /* in the garage the car sits above the control panel */
      camera.lookAt(0, picking ? 0.7 : view.garage ? (portrait ? -1.3 : -0.45) : 0.7, 0);
      setFov(44);
      /* a new car drives in from the side it was picked from */
      if (show.car) {
        view.swap = Math.min(1, view.swap + dt / 0.55);
        const left = (1 - view.swap) ** 3 * view.dir;
        show.car.position.set(Math.cos(view.yaw) * left * 9, 0, -Math.sin(view.yaw) * left * 9);
        show.car.rotation.y = -left * 1.4;
      }
      for (let i = 0; i < 2; i++) {
        const t = Math.random() * 6.28, r = 5 + Math.random() * 14;
        show.streaks.emit(Math.cos(t) * r, 0.1, Math.sin(t) * r, 0, 0.6 + Math.random() * 1.6, 0, Math.random() < 0.7 ? 0x2bb8ff : 0xff3048, 3);
      }
      show.streaks.update(dt);
      show.rings.forEach((r, i) => { r.scale.setScalar(1 + Math.sin(clock * 2 + i) * 0.015); });
    }

    /* ---------- car selection ---------- */
    const carsOpen = () => !$('cars').classList.contains('hidden');
    /* premium cars first, then the original ones */
    const order = TR.CARS.map((c, i) => i).sort((a, b) => !!TR.CARS[b].premium - !!TR.CARS[a].premium);
    const cards = [];
    const score = (v, low, range) => Math.round(Math.max(0.08, Math.min(1, (v - low) / range)) * 100);
    const statRows = s => [['Top speed', score(s.top, 55, 23)], ['Acceleration', score(s.accel, 14, 15)],
      ['Handling', score(s.handling, 1.4, 1)], ['Braking', score(s.brake || 1, 0.7, 0.55)]]
      .map(([n, v]) => `<div class="stat"><span>${n}</span><em><i style="width:${v}%"></i></em><b>${v}</b></div>`).join('');

    function buildCards() {
      for (const i of order) {
        const c = TR.CARS[i];
        const pic = c.photo
          ? `<img class="pic ${c.fit === 'cover' ? 'cover' : c.id === 'crimson' ? 'dark' : ''}" src="${c.photo}" alt="${c.kind}">`
          : `<i class="pic" style="--paint:${hex(c.color)}"></i>`;
        const b = button($('carlist'), `${pic}<span>${c.name}</span><small>${c.kind || c.about}</small>`, false, () => preview(i), 'card');
        b.setAttribute('role', 'radio');
        cards[i] = b;
      }
    }

    function renderCars() {
      if (view.pick === null) return;
      const s = TR.CARS[view.pick];
      cards.forEach((b, i) => {
        b.classList.toggle('viewing', i === view.pick);
        b.classList.toggle('selected', i === save.car);
        b.setAttribute('aria-checked', String(i === save.car));
      });
      $('carname').textContent = s.name;
      $('carkind').textContent = s.kind || 'Classic';
      $('carabout').textContent = `${s.about}. Top speed ${Math.round(s.top * 3.6)} km/h.`;
      $('carstats').innerHTML = statRows(s);
      $('car-select').textContent = view.pick === save.car ? '\u2713 Selected' : 'Select Car';
      $('car-select').classList.toggle('done', view.pick === save.car);
    }

    /* keep the previewed card in sight without scrolling the page */
    function revealCard() {
      const list = $('carlist'), b = cards[view.pick];
      if (!b || !list.scrollTo) return;
      const a = list.getBoundingClientRect(), r = b.getBoundingClientRect();
      /* leave the list alone while the card is already in view, so all four premium cars stay on screen */
      if (r.left >= a.left && r.right <= a.right && r.top >= a.top && r.bottom <= a.bottom) return;
      list.scrollTo({ left: list.scrollLeft + r.left - a.left - (a.width - r.width) / 2,
        top: list.scrollTop + r.top - a.top - (a.height - r.height) / 2, behavior: 'smooth' });
    }

    function preview(i, dir) {
      if (i === view.pick) return;
      view.dir = dir || (order.indexOf(i) > order.indexOf(view.pick) ? 1 : -1);
      view.pick = i; view.swap = 0; view.idle = 3;
      refreshShowCar(); renderCars(); revealCard();
      const title = $('cartitle');
      title.classList.remove('swap'); void title.offsetWidth; title.classList.add('swap');
    }

    function openCars() {
      view.garage = false; view.pick = save.car; view.yaw = 0.8; view.idle = 3; view.zoom = 1; view.swap = 0; view.dir = 1;
      ui.show('cars'); refreshShowCar(); renderCars(); revealCard();
    }

    /* make the previewed car the one that is driven */
    function chooseCar() {
      if (view.pick === null || view.pick === save.car) return;
      save.car = view.pick; save.paint = null;
      persist(); renderMenus(); renderCars();
    }

    function closeCars() {
      if (view.pick === null) return;
      view.pick = null; view.swap = 1; view.zoom = 1;
      camera.clearViewOffset();
      TR.audio.stopRev();
    }

    /* ---------- race and open road ---------- */
    function clearVisuals() {
      if (!world) return;
      for (const m of models) { raceScene.remove(m); TR.disposeTree(m); }
      for (const p of [smoke, sparks]) { raceScene.remove(p.points); TR.disposeTree(p.points); }
      if (headlight) { raceScene.remove(headlight, headlight.target); headlight = null; }
      coinView.dispose();
      world.dispose();
      world = null; coinView = null; models = [];
    }

    function clearRace() { clearVisuals(); race = road = session = run = null; }

    function buildVisuals() {
      const stats = playerStats();
      if (road) {
        world = new TR.OpenWorld(raceScene, renderer, road);
        world.update(road.car, clock, 0, true);
        models = [TR.createCarModel(stats.color, look(stats))];
        view.night = false;
        racePipe.setNight(false);
      } else {
        world = TR.buildWorld(raceScene, renderer, track, save.env);
        models = race.cars.map((c, i) => TR.createCarModel(c.color, c.isPlayer ? look(stats)
          : { style: ['gt', 'wedge', 'muscle', 'hyper'][i % 4], accent: 0x22d3ee, plate: c.name.toUpperCase() }));
        if (world.env.night) {
          headlight = new THREE.SpotLight(0xdde8ff, 260, 70, 0.55, 0.6, 1.6);
          raceScene.add(headlight, headlight.target);
        }
        racePipe.setNight(world.env.night);
        if (race.player.lap === race.laps && race.player.cp === race.gateCount) world.setGateText('FINISH');
      }
      models.forEach(m => raceScene.add(m));
      smoke = new TR.Particles(raceScene, { max: 260, size: 1.6, additive: false });
      sparks = new TR.Particles(raceScene, { max: 600, size: 0.45, additive: true });
      coinView = new TR.CoinView(raceScene);
    }

    /* push the current settings into the running car, road rules and HUD */
    function applyDriving() {
      const c = cfg(), rules = S.difficulty(c);
      input.setMode(c.steering.mode);
      shaper.reset();
      TR.audio.set(c.sound);
      const hud = $('hud').classList;
      for (const m of ['buttons', 'tilt', 'keyboard']) hud.toggle('mode-' + m, c.steering.mode === m);
      hud.toggle('manual', c.gameplay.gearbox === 'manual');
      tiltCheck = 0;
      const car = road ? road.car : race && race.player;
      if (car) car.tune = S.tune(c);
      if (road) Object.assign(road.rules, { traffic: S.traffic(c), hazards: rules.hazards, keep: rules.keep, penalty: rules.penalty });
      if (race) race.setDifficulty(rules.rivals);
    }

    function applyGraphics() {
      TR.gfx = S.gfx(cfg().graphics);
      renderer.shadowMap.enabled = TR.gfx.shadow > 0;
      const k = show.key;
      k.castShadow = TR.gfx.shadow > 0;
      k.shadow.mapSize.set(TR.gfx.shadow || 512, TR.gfx.shadow || 512);
      if (k.shadow.map) { k.shadow.map.dispose(); k.shadow.map = null; }
      show.floor.material.envMapIntensity = TR.gfx.refl;
      show.floor.material.needsUpdate = true;
      resize();
      refreshShowCar();
      if (race || road) { clearVisuals(); buildVisuals(); }
    }

    /* ---------- score runs and leaderboard ---------- */
    const BOARD_KEY = 'trionce-board', HITS = { easy: 5, normal: 4, hard: 3 };
    function readBoard() {
      try { return Object.assign(TR.board.blank(), JSON.parse(localStorage.getItem(BOARD_KEY))); } catch (e) { return TR.board.blank(); }
    }
    function writeBoard(b) { try { localStorage.setItem(BOARD_KEY, JSON.stringify(b)); } catch (e) { /* storage full or blocked */ } }
    const tokenKey = () => 'trionce-token-' + profile.user.username;

    /* each run has its own id, so it can only ever be submitted once */
    function beginRun() {
      run = TR.score.createRun(mode, HITS[cfg().gameplay.difficulty]);
      session = TR.createSession({ run, road, race, penalty: S.difficulty(cfg()).penalty, seed: Date.now() % 1e6 });
      onlineRun = online.start();
      const me = profile.user.username.toLowerCase();
      cached = TR.board.table(readBoard(), 'all').filter(r => r.user.toLowerCase() !== me);
      const mine = run;
      online.board('all').then(rows => { if (rows && run === mine) cached = rows.filter(r => r.user.toLowerCase() !== me); });
    }

    function liveRank(total) {
      const points = save.progress.points + (run.submitted ? 0 : total);
      return { points, rank: points ? 1 + cached.filter(r => r.score > points).length : 0, tier: TR.score.tier(points).name };
    }

    function updateHud() {
      const totals = run.totals(), r = liveRank(totals.total);
      rank.hud(totals, r.rank, r.tier);
      if (road) $('pos').textContent = Math.max(0, run.maxHits - run.hits);
    }

    /* finished, wrecked or ended by the player: rank it once and keep the records */
    function endRun(reason, ev) {
      if (!run || run.submitted) return null;
      run.submitted = true;
      const totals = run.totals(), pr = save.progress, user = profile.user.username;
      const newBest = totals.total > pr.topScore;
      pr.topScore = Math.max(pr.topScore, totals.total);
      pr.points += totals.total;
      pr.km += totals.distance / 1000;
      if (road) { pr.bestScore = Math.max(pr.bestScore, road.score); if (reason === 'finish') pr.trips++; }
      else if (reason === 'finish') {
        pr.races++;
        if (ev.position === 1) pr.wins++;
        const key = save.env + '-' + race.laps;
        pr.best[key] = Math.min(pr.best[key] || Infinity, ev.time);
      }
      persist();
      const board = readBoard();
      TR.board.submit(board, { id: run.id, user, score: totals.total, coins: totals.coins, distance: totals.distance });
      writeBoard(board);
      const local = TR.board.table(board, 'all').find(r => r.user.toLowerCase() === user.toLowerCase());
      const ord = n => ['1st', '2nd', '3rd'][n - 1] || n + 'th';
      const data = {
        reason, mode, totals, counts: { ...run.counts }, penalty: run.penalty, newBest, rank: local.rank, tier: local.tier,
        place: road ? `${road.roads}` : reason === 'finish' ? `${ord(ev.position)} of ${race.cars.length}` : 'DNF',
        time: (road || race).time,
        message: online.connected ? 'Sending your score to the server\u2026' : 'Ranked on this device.'
      };
      submitOnline(run, totals, data);
      return data;
    }

    async function submitOnline(mine, totals, data) {
      if (!online.connected) return;
      const id = await onlineRun;
      const reply = await online.finish(id, { distance: totals.distance, coins: totals.coins, gold: totals.gold, bonus: totals.bonusScore, counts: mine.counts });
      if (reply && !reply.error) Object.assign(data, { rank: reply.rank, tier: reply.tier, message: 'Ranked on the server leaderboard.' });
      else data.message = 'Ranked on this device only. ' + (reply ? reply.error : 'The server could not be reached.');
      if (result && result.data === data) {
        $('r-rank').textContent = '#' + data.rank;
        $('r-tier').replaceChildren(rank.badge(data.tier));
        $('finishmsg').textContent = data.message;
      }
    }

    function showResults(data) {
      $('poscaption').textContent = data.mode === 'road' ? 'ROADS' : 'POSITION';
      $('finalpos').textContent = data.place;
      $('finaltime').textContent = ui.fmt(data.time);
      rank.results(data);
      ui.show('finish');
    }

    /* leaving a run unfinished keeps the coins and distance but does not rank it */
    function abandon() {
      if (!run || run.submitted) return;
      run.submitted = true;
      save.progress.km += run.distance / 1000;
      persist();
    }

    function openBoard(from) {
      boardFrom = from;
      ui.show('board');
      renderBoard();
    }

    async function renderBoard() {
      const wanted = period, view = { period, me: profile.user.username, points: save.progress.points };
      const local = () => rank.board({ ...view, rows: TR.board.table(readBoard(), wanted),
        source: 'Scores from players on this device. Run the included server for a shared leaderboard.' });
      if (!online.connected) return local();
      rank.board({ ...view, rows: null, source: '' });
      const rows = await online.board(wanted);
      if (wanted !== period) return;
      if (rows) rank.board({ ...view, rows, source: 'Shared server leaderboard. Scores are checked by the server.' });
      else local();
    }

    function startRace(kind = mode) {
      mode = kind;
      TR.audio.init();
      if (view.pick !== null) { closeCars(); refreshShowCar(); }
      TR.audio.setEngine(TR.CARS[save.car].engine);
      if (cfg().steering.mode === 'tilt') input.requestTilt();
      document.activeElement && document.activeElement.blur();
      input.reset();
      view.garage = false;
      state = 'loading';
      ui.show('loading'); ui.hud(false);
      /* let the loading screen paint before the heavy build */
      setTimeout(() => {
        abandon();
        clearRace();
        const stats = playerStats(), rules = S.difficulty(cfg());
        if (mode === 'road') {
          road = new TR.OpenRoad(stats, { seed: Date.now() % 1e6, assist: false, theme: save.road });
        } else {
          track = new TR.Track(TR.ENVIRONMENTS[save.env]);
          race = new TR.Race(track, { car: stats, laps: save.laps, difficulty: rules.rivals });
        }
        applyDriving();
        beginRun();
        buildVisuals();
        renderer.toneMappingExposure = 1;
        camH = player().h; acc = 0; shake = 0; result = null; finishTimer = 0; lastHit = 0;
        ui.setMode(mode);
        if (race) { ui.prepareMap(track); ui.update(race); } else ui.updateRoad(road);
        updateHud();
        ui.show(null); ui.hud(true); ui.countdown(3);
        state = 'race';
      }, 60);
    }

    const player = () => road ? road.car : race.player;

    function toMenu() {
      abandon();
      state = 'menu';
      input.reset();
      view.garage = false; view.zoom = 1;
      silence();
      clearRace();
      ui.hud(false); ui.countdown(null); renderMenus(); ui.show('menu');
    }

    function togglePause() {
      if (state === 'race' && !result) { state = 'paused'; input.reset(); silence(); ui.show('pause'); }
      else if (state === 'paused') { state = 'race'; input.reset(); ui.show(null); document.activeElement && document.activeElement.blur(); }
    }

    function silence() { TR.audio.engine(0, 1, false, false); TR.audio.tyre(0); }

    function escape() {
      if (carsOpen()) { closeCars(); refreshShowCar(); ui.show('menu'); }
      else if (!$('roads').classList.contains('hidden')) ui.show('menu');
      else if (!$('board').classList.contains('hidden')) ui.show(boardFrom);
      else if (!$('settings').classList.contains('hidden')) closeSettings();
      else togglePause();
    }

    function action(name) {
      const car = player();
      if (name === 'camera') {
        const views = ['chase', 'third', 'first'];
        cfg().gameplay.camera = views[(views.indexOf(cfg().gameplay.camera) + 1) % 3];
        persist();
      } else if (cfg().gameplay.gearbox === 'manual') {
        car.gear = Math.max(1, Math.min(6, (car.gear || 1) + (name === 'up' ? 1 : -1)));
      }
    }

    /* join the shared leaderboard when the game is served by its server */
    async function connect() {
      const problem = await online.join(profile.user.username, profile.netKey());
      let token = null;
      try {
        token = localStorage.getItem(tokenKey());
        if (online.token) localStorage.setItem(tokenKey(), online.token);
      } catch (e) { /* blocked storage */ }
      if (!online.token && token) online.resume(token);
      else if (problem) $('playerstats').textContent = problem;
    }

    function openProfile() {
      profile.open();
      load();
      state = 'menu';
      applyDriving(); applyGraphics(); renderMenus();
      ui.show('menu');
    }
    function openSettings(from) {
      settingsFrom = from;
      settingsPanel.open(cfg()); ui.show('settings');
    }
    function closeSettings() { ui.show(settingsFrom); }
    function applySettings(next) {
      const graphics = JSON.stringify(cfg().graphics);
      save.settings = S.clean(next);
      persist();
      TR.audio.init();
      if (view.pick !== null) { closeCars(); refreshShowCar(); }
      TR.audio.setEngine(TR.CARS[save.car].engine);
      if (cfg().steering.mode === 'tilt') input.requestTilt();
      applyDriving();
      if (JSON.stringify(cfg().graphics) !== graphics) applyGraphics();
      renderMenus();
      if (state === 'paused') draw(1 / 60);      /* refresh the frozen view behind the panel */
    }

    function handle(ev) {
      if (ev.type === 'count') {
        ui.countdown(ev.n);
        TR.audio.beep(ev.n ? 440 : 880, ev.n ? 0.15 : 0.4);
        if (!ev.n) setTimeout(() => ui.countdown(null), 900);
      } else if (ev.type === 'checkpoint') {
        ui.toast(`CHECKPOINT ${ev.n}/${ev.of}`, ui.fmt(ev.time), 'blue');
        TR.audio.beep(988, 0.25, 'triangle');
        if (ev.n === ev.of && race.player.lap === race.laps) world.setGateText('FINISH');
      } else if (ev.type === 'lap') {
        ui.toast(ev.lap === ev.of ? 'FINAL LAP' : `LAP ${ev.lap}/${ev.of}`);
        TR.audio.beep(660, 0.3);
      } else if (ev.type === 'road') {
        const e = TR.ROADS[ev.env];
        ui.toast(e.name.toUpperCase(), `${e.goal}  +${ev.bonus}${ev.clean ? ' clean run' : ''}`, 'blue');
        TR.audio.beep(988, 0.25, 'triangle');
      } else if (ev.type === 'crash') {
        shake = Math.min(1, ev.power * 0.06);
      } else if (ev.type === 'finish') {
        finishRun('finish', ev);
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => TR.audio.beep(f, 0.3, 'triangle'), i * 140));
      }
    }

    function finishRun(reason, ev) {
      const data = endRun(reason, ev);
      if (!data) return;
      result = { reason, data }; finishTimer = 1.2;
      input.reset();
    }

    /* what the player did this step: coins, overtakes, damage */
    function award(ev) {
      const p = player();
      if (ev.type === 'coin') {
        save.progress.coins += ev.value;           /* coins are yours the moment you touch them */
        persist();
        TR.audio.coin(ev.gold);
        rank.pop(ev.gold ? '+5 GOLD COIN' : '+1', ev.gold ? 'gold big' : 'gold');
        for (let i = 0; i < (ev.gold ? 24 : 8); i++) sparks.emit(p.x, (p.y || 0) + 1, p.z, p.vx * 0.6 + (Math.random() - 0.5) * 9, Math.random() * 6, p.vz * 0.6 + (Math.random() - 0.5) * 9, 0xffd34d, 0.5, 1, 12);
      } else if (ev.type === 'overtake') {
        const label = { normal: 'OVERTAKE', close: 'CLOSE', perfect: 'PERFECT' }[ev.kind];
        rank.pop(`+${ev.points} ${label}`, ev.kind);
        if (ev.bonus) rank.pop(`COMBO x${ev.combo}  +${ev.bonus}`, 'combo');
        TR.audio.beep(ev.kind === 'perfect' ? 1175 : ev.kind === 'close' ? 932 : 740, 0.12, 'triangle');
      } else if (ev.type === 'damage') {
        rank.pop(ev.left ? `DAMAGE! ${ev.left} left` : 'WRECKED', 'damage');
      } else if (ev.type === 'wreck') {
        finishRun('wreck');
      }
    }

    function emitEffects() {
      for (const c of race ? race.cars : [road.car]) {
        const fx = Math.sin(c.h), fz = Math.cos(c.h);
        const at = (side, back) => [c.x - fz * side - fx * back, c.z + fx * side - fz * back];
        if (c.drifting || (c.hit > 0.4 && c.speed > 10)) {
          for (const s of [-1, 1]) {
            const [x, z] = at(s, 1.5);
            smoke.emit(x, (c.y || 0) + 0.3, z, (Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3, 0xcfd3d8, 0.9, 0.35);
          }
        }
        if (c.nitroOn) {
          for (let i = 0; i < 3; i++) {
            const [x, z] = at((Math.random() - 0.5) * 1.2, 2.7);
            sparks.emit(x, (c.y || 0) + 0.45, z, c.vx * 0.6 + (Math.random() - 0.5) * 3, Math.random() * 1.5, c.vz * 0.6 + (Math.random() - 0.5) * 3,
              i ? 0x1c8cff : 0xbfe8ff, 0.3);
          }
        }
        if (c.hit > 0.6) sparks.emit(c.x, (c.y || 0) + 0.6, c.z, c.vx * 0.5 + (Math.random() - 0.5) * 12, Math.random() * 6, c.vz * 0.5 + (Math.random() - 0.5) * 12, 0xffa522, 0.5, 1, 18);
      }
      /* finish fireworks */
      if (result && result.reason === 'finish' && race) {
        for (let i = 0; i < 5; i++) {
          const p = track.at(2, (i % 2 ? 1 : -1) * (track.halfWidth + 1));
          sparks.emit(p.x, 1, p.z, (Math.random() - 0.5) * 6, 10 + Math.random() * 10, (Math.random() - 0.5) * 6, [0xffd34d, 0xffffff, 0xff8a1f][i % 3], 1.3, 1, 16);
        }
      }
    }

    function updateRace(dt) {
      const raw = input.read(), c = cfg();
      acc += dt;
      while (acc >= STEP) {
        const p = player();
        const controls = shaper.shape(raw, c, STEP, p.nitro);
        controls.aid = auto => S.aid(controls.steer, auto, c);
        const driven = result && (road || result.reason === 'wreck') ? { steer: 0, throttle: false, brake: result.reason === 'wreck' && p.speed > 2, nitro: false } : controls;
        const events = (road || race).update(driven, STEP);
        const earned = result ? [] : session.step(events, STEP);    /* scoring stops when the run does */
        events.forEach(handle);
        earned.forEach(award);
        if (p.hit > lastHit + 0.15) TR.audio.crash(p.hit * 10);
        lastHit = p.hit;
        emitEffects();
        acc -= STEP;
      }
      draw(dt);
      const p = player();
      const edge = road ? road.onSegment.halfWidth - 0.8 : track.halfWidth - 1.6;
      const sliding = p.drifting || p.locked || p.spin > 0.12 || (Math.abs(p.lat) > edge && p.speed > 12);
      TR.audio.engine(p.speed, p.gear, p.nitroOn, !result);
      TR.audio.tyre(sliding && !result ? Math.min(1, p.speed / 30) : 0);
      /* a phone or frame that never reports tilt falls back to buttons */
      if (c.steering.mode === 'tilt' && !input.tiltSeen && tiltCheck >= 0) {
        tiltCheck += dt;
        if (tiltCheck > 4) {
          tiltCheck = -1;
          input.setMode('buttons');
          $('hud').classList.remove('mode-tilt'); $('hud').classList.add('mode-buttons');
          ui.toast('TILT NOT AVAILABLE', 'Using buttons instead');
        }
      }
      if (result && finishTimer > 0) {
        finishTimer -= dt;
        if (finishTimer <= 0) {
          state = 'finished'; ui.hud(false); silence();
          showResults(result.data);
        }
      }
    }

    function camera3d(p, dt) {
      const c = cfg().gameplay, rate = 1.5 + c.camsens * 0.09;
      let d = p.h - camH;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      camH += d * (1 - Math.exp(-rate * (c.camera === 'chase' ? 1 : 2) * dt));
      const k = Math.min(1, p.speed / 75);
      shake = Math.max(0, shake - dt * 2.5);
      const jitter = () => (Math.random() - 0.5) * (shake * 0.5 + (p.nitroOn ? 0.05 : 0));
      const y = p.y || 0, slope = p.slope || 0;
      models[0].visible = c.camera !== 'first';
      if (c.camera === 'first') {
        const fx = Math.sin(camH), fz = Math.cos(camH);
        camera.position.set(p.x + Math.sin(p.h) * 0.4 + jitter() * 0.4, y + 1.2 + jitter() * 0.4, p.z + Math.cos(p.h) * 0.4);
        camera.lookAt(p.x + fx * 20, y + slope * 20 + 0.9, p.z + fz * 20);
        setFov(70 + k * 12 + (p.nitroOn ? 7 : 0), dt);
        return;
      }
      const chase = c.camera === 'chase';
      const dist = (chase ? 8.2 : 6.2) + k * 0.6 + (p.nitroOn ? 0.8 : 0), height = chase ? 3.5 : 2.5;
      camera.position.set(p.x - Math.sin(camH) * dist + jitter(), y - slope * dist + height + jitter(), p.z - Math.cos(camH) * dist + jitter());
      camera.lookAt(p.x + Math.sin(camH) * 7, y + slope * 7 + 1.25, p.z + Math.cos(camH) * 7);
      setFov(60 + k * 12 + (p.nitroOn ? 7 : 0), dt);
    }

    /* update everything visible and render one frame */
    function draw(dt) {
      const p = player();
      (race ? race.cars : [p]).forEach((c, i) => TR.animateCar(models[i], c, dt, clock));
      smoke.update(dt); sparks.update(dt);
      if (road) {
        world.update(p, clock, dt);
        const night = world.look.night > 0.5;
        if (night !== view.night) { view.night = night; racePipe.setNight(night); }
      } else {
        world.update(clock, p, p.lap > race.laps ? -1 : p.cp);
        if (headlight) {
          headlight.position.set(p.x + Math.sin(p.h) * 2, 1.4, p.z + Math.cos(p.h) * 2);
          headlight.target.position.set(p.x + Math.sin(p.h) * 25, 0, p.z + Math.cos(p.h) * 25);
        }
      }
      coinView.update(session.visibleCoins(), clock);
      updateHud();
      camera3d(p, dt);
      if (road) ui.updateRoad(road); else ui.update(race);
      const blur = cfg().graphics.blur ? Math.max(0, (p.speed - 45) / 40) * 0.07 + (p.nitroOn ? 0.035 : 0) : 0;
      racePipe.render(blur);
    }

    function setFov(target, dt) {
      if (camera.aspect < 1) target += 14;
      camera.fov += (target - camera.fov) * (dt ? 1 - Math.exp(-5 * dt) : 1);
      camera.updateProjectionMatrix();
    }

    function resize() {
      const w = innerWidth, h = innerHeight, gr = cfg().graphics;
      const ratio = Math.min(devicePixelRatio || 1, gr.res);
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      for (const pipe of [racePipe, showPipe]) { pipe.resize(w, h, ratio); pipe.setQuality(Number(gr.aa), gr.preset !== 'low'); }
    }

    function frame(now) {
      requestAnimationFrame(frame);
      /* measure the display refresh rate for the settings screen */
      if (frames.length < 40) {
        if (lastRaf) frames.push(now - lastRaf);
        lastRaf = now;
        if (frames.length === 40) hz = Math.round(1000 / [...frames].sort((a, b) => a - b)[20]);
      }
      if (!due(now, Number(cfg().graphics.fps))) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (state === 'paused' || state === 'loading') return;
      clock += dt;
      if (race || road) updateRace(dt);
      else { updateShowroom(dt); showPipe.render(0); }
    }

    /* ---------- menus ---------- */
    function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }
    function button(parent, label, selected, onClick, cls = '') {
      const b = document.createElement('button');
      b.className = cls + (selected ? ' selected' : '');
      b.innerHTML = label;
      b.addEventListener('click', onClick);
      parent.appendChild(b);
      return b;
    }

    function renderMenus() {
      const stats = playerStats();
      $('btn-roads').textContent = TR.THEMES[save.road] ? 'Road: ' + TR.THEMES[save.road].name.replace(/ Road$/, '') : 'Select Road';
      $('btn-cars').textContent = 'Car: ' + stats.name;
      const pr = save.progress;
      $('playername').textContent = profile.user ? profile.user.username : '';
      $('playerstats').textContent = `${TR.score.tier(pr.points).name} level \u00b7 ${rank.num(pr.points)} points \u00b7 ${rank.num(pr.coins)} coins \u00b7 best ${rank.num(pr.topScore)} \u00b7 ${pr.km.toFixed(1)} km`;
      $('garagestats').innerHTML = `<h3>${stats.name}</h3>` + statRows(stats);

      $('paints').innerHTML = '';
      TR.PAINTS.forEach(c => button($('paints'), '', c === stats.color, () => { save.paint = c; changed(); }, 'swatch').style.background = hex(c));
      $('rims').innerHTML = '';
      const rims = stats.premium && !TR.RIMS.includes(stats.rim) ? [stats.rim, ...TR.RIMS] : TR.RIMS;
      rims.forEach(c => button($('rims'), '', c === rimOf(stats), () => {
        if (stats.premium) save.rimBy[stats.id] = c; else save.rim = c;
        changed();
      }, 'swatch').style.background = hex(c));
      $('underglow').textContent = 'Underglow: ' + (save.glow ? 'On' : 'Off');

      $('envlist').innerHTML = '';
      Object.entries(TR.ENVIRONMENTS).forEach(([id, e]) => button($('envlist'),
        `<i style="background:linear-gradient(${e.sky[0]},${e.sky[2]})"></i>${e.name}`, id === save.env,
        () => { save.env = id; changed(false); }, 'card'));
      $('laps').innerHTML = '';
      [1, 2, 3].forEach(n => button($('laps'), n + (n > 1 ? ' laps' : ' lap'), n === save.laps, () => { save.laps = n; changed(false); }, 'chip'));
      $('diffs').innerHTML = '';
      [['Easy', 'easy'], ['Normal', 'normal'], ['Hard', 'hard']].forEach(([n, v]) => button($('diffs'), n, v === cfg().gameplay.difficulty, () => { cfg().gameplay.difficulty = v; changed(false); }, 'chip'));
    }

    function changed(carToo = true) {
      persist(); renderMenus();
      if (carToo) refreshShowCar();
    }

    /* phones: use the whole screen in landscape where the browser allows it */
    function goFullscreen() {
      if (!matchMedia('(pointer: coarse)').matches || !document.documentElement.requestFullscreen) return;
      document.documentElement.requestFullscreen()
        .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
        .catch(() => { /* not supported: the game still works in the page */ });
    }

    const on = (id, fn) => $(id).addEventListener('click', () => { TR.audio.init(); TR.audio.beep(520, 0.06, 'triangle'); fn(); });
    on('btn-start', () => { goFullscreen(); startRace('road'); });
    on('btn-circuit', () => { view.garage = false; ui.show('tracks'); });
    on('btn-go', () => { goFullscreen(); startRace('circuit'); });
    on('btn-cars', openCars);
    const roads = TR.createRoadSelect({
      renderer, camera, after: resize,
      choose: id => { save.road = id; persist(); renderMenus(); },
      select: () => ui.show('menu'),
      race: () => { goFullscreen(); startRace('road'); }
    });
    on('btn-roads', () => { view.garage = false; ui.show('roads'); roads.open(save.road); });
    on('roads-back', () => ui.show('menu'));
    on('btn-garage', () => { view.garage = false; ui.show('garage'); });
    const stepCar = d => preview(order[(order.indexOf(view.pick) + d + order.length) % order.length], d);
    on('car-prev', () => stepCar(-1));
    on('car-next', () => stepCar(1));
    on('cars-back', () => { closeCars(); refreshShowCar(); ui.show('menu'); });
    on('car-select', () => { chooseCar(); TR.audio.setEngine(TR.CARS[save.car].engine); TR.audio.rev(); });
    on('car-race', () => { chooseCar(); goFullscreen(); startRace('road'); });
    addEventListener('keydown', e => {
      if (state !== 'menu' || !carsOpen()) return;
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); stepCar(e.code === 'ArrowLeft' ? -1 : 1); }
    });
    on('btn-settings', () => openSettings('menu'));
    on('btn-pause-settings', () => openSettings('pause'));
    on('shift-up', () => action('up'));
    on('shift-down', () => action('down'));
    document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => ui.show('menu')));
    document.querySelectorAll('[data-choice]').forEach(b => b.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (road) road.choose(Number(b.dataset.choice));
    }));
    /* drag to turn the car in the showroom, wheel to zoom */
    addEventListener('pointerdown', e => {
      if (state === 'menu' && !e.target.closest('button, input, select, label, #carpanel, .sheet, #settings, #board, #roads')) view.drag = { x: e.clientX, id: e.pointerId };
    });
    addEventListener('pointermove', e => {
      if (!view.drag || e.pointerId !== view.drag.id) return;
      view.yaw -= (e.clientX - view.drag.x) * 0.01; view.drag.x = e.clientX; view.idle = 0;
    });
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { view.drag = null; });
    addEventListener('wheel', e => {
      if (state === 'menu' && (view.garage || (carsOpen() && !e.target.closest('#carpanel')))) view.zoom = Math.max(0.7, Math.min(1.5, view.zoom + Math.sign(e.deltaY) * 0.08));
    }, { passive: true });
    on('underglow', () => { save.glow = !save.glow; changed(); });
    on('btn-pause', togglePause);
    on('btn-resume', togglePause);
    on('btn-restart', () => startRace());
    on('btn-quit', toMenu);
    on('btn-endrun', () => {
      if (!run || state !== 'paused') return;
      const data = endRun('quit');
      result = { reason: 'quit', data }; finishTimer = 0;
      state = 'finished'; ui.hud(false); showResults(data);
    });
    on('btn-board', () => { view.garage = false; openBoard('menu'); });
    on('btn-finish-board', () => openBoard('finish'));
    on('board-back', () => ui.show(boardFrom));
    for (const b of $('board-tabs').children) b.addEventListener('click', () => { period = b.dataset.period; renderBoard(); });
    addEventListener('pagehide', abandon);
    on('btn-again', () => startRace());
    on('btn-continue', () => { if (!road) return; beginRun(); result = null; state = 'race'; ui.show(null); ui.hud(true); });
    on('btn-menu', toMenu);
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'race') togglePause(); });

    settingsPanel = TR.createSettingsPanel({
      onApply: applySettings, onClose: closeSettings,
      note: tab => tab === 'Graphics' ? (hz ? `Your display refreshes at about ${hz} Hz. A limit above that has no effect.` : '')
        : tab === 'Steering' ? 'Tilt needs a phone or tablet with motion access. If none is detected, the buttons are used.' : ''
    });
    addEventListener('pointerdown', () => TR.audio.init(), { once: true });
    buildCards(); refreshShowCar(); resize();
    requestAnimationFrame(frame);
    openProfile();
    connect();
    TR.debug = { get save() { return save; }, get profile() { return profile; }, get camera() { return camera; }, get state() { return state; }, get race() { return race; }, get road() { return road; }, get view() { return view; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
