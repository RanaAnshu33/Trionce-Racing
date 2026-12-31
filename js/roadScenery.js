/* 3D scenery for the four selectable roads: city, tunnel, desert and foggy mountain. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const P = TR.OpenWorld.prototype;
  const WALL = 5.5;                      /* tunnel wall distance beyond the road edge */

  function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  /* shared materials and shapes, made the first time a theme needs them and freed with the world */
  function kit(w) {
    if (w.kit) return w.kit;
    const keep = r => (w.own.push(r), r);
    const std = (color, extra = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra }));
    const glow = color => keep(new THREE.MeshBasicMaterial({ color }));
    const tex = (width, height, draw) => keep(TR.canvasTex(width, height, draw));
    const facade = (wall, frame, lit, seed) => {
      const t = tex(256, 512, (g, width, height) => {
        const r = seeded(seed);
        g.fillStyle = wall; g.fillRect(0, 0, width, height);
        for (let y = 20; y < height - 60; y += 44) for (let x = 14; x < width - 20; x += 40) {
          g.fillStyle = frame; g.fillRect(x - 3, y - 3, 28, 36);
          g.fillStyle = r() < 0.2 ? lit : r() < 0.5 ? '#3d4d63' : '#26303f'; g.fillRect(x, y, 22, 30);
        }
        g.fillStyle = '#20242c'; g.fillRect(0, height - 48, width, 48);
      });
      return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }));
    };
    const tiles = tex(512, 256, (g, width, height) => {
      const r = seeded(97);
      g.fillStyle = '#3d3424'; g.fillRect(0, 0, width, height);
      for (let y = 0; y < height; y += 20) for (let x = 0; x < width; x += 32) {
        const v = Math.floor(r() * 22);
        g.fillStyle = y > height - 62 ? `rgb(${44 + v},${42 + v},${38 + v})` : `rgb(${140 + v},${112 + v},${62 + v})`;
        g.fillRect(x + 1, y + 1, 30, 18);
      }
    });
    tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
    const stripes = tex(128, 16, g => { g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 128, 16); g.fillStyle = '#121212'; g.fillRect(0, 0, 64, 16); });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    const chevron = tex(128, 128, g => {
      g.fillStyle = '#f5b400'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#111'; g.beginPath(); g.moveTo(34, 14); g.lineTo(100, 64); g.lineTo(34, 114); g.lineTo(34, 86); g.lineTo(64, 64); g.lineTo(34, 42); g.closePath(); g.fill();
    });
    const limit = tex(128, 128, g => {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
      g.strokeStyle = '#d3121a'; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke();
      g.fillStyle = '#111'; g.font = 'bold 56px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('100', 64, 68);
    });
    const jag = (geo, amount, seed) => {
      const pos = geo.attributes.position, r = seeded(seed), moved = new Map();
      for (let i = 0; i < pos.count; i++) {
        const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map(v => Math.round(v * 100)).join();
        if (!moved.has(key)) moved.set(key, 1 + (r() - 0.5) * amount);      /* shared corners move together */
        const k = moved.get(key);
        pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k);
      }
      geo.computeVertexNormals();
      return geo;
    };
    w.kit = {
      box: keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
      post: keep(new THREE.CylinderGeometry(0.12, 0.16, 1, 8).translate(0, 0.5, 0)),
      rock: keep(jag(new THREE.CylinderGeometry(0.34, 1, 1, 11, 4).translate(0, 0.5, 0), 0.55, 11)),
      face: keep(new THREE.PlaneGeometry(1, 1).rotateY(Math.PI)),
      facades: [facade('#8a4a36', '#d8cbb4', '#ffdca0', 3), facade('#b7a88c', '#e8e0cc', '#fff0c0', 5), facade('#465a74', '#9fb0c4', '#d8ecff', 7)],
      roof: std(0x3b3d44), concrete: std(0x9a9ca0), pavement: std(0x85878c), kerb: std(0xc9cbce),
      metal: std(0x4a505a, { metalness: 0.8, roughness: 0.35 }), white: glow(0xf4f7ff), paint: std(0xe9ecef),
      red: glow(0x55110f), amber: glow(0x574006), green: glow(0x2bff77), lamp: glow(0xfff3d0), tube: glow(0xffdfa6),
      wall: keep(new THREE.MeshStandardMaterial({ map: tiles, side: THREE.DoubleSide, roughness: 0.55, emissive: 0xffffff, emissiveMap: tiles, emissiveIntensity: 0.16 })),
      vault: std(0x1c1b1a, { side: THREE.DoubleSide }), shoulder: std(0x2c2a27, { side: THREE.DoubleSide }),
      kerbStripe: keep(new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.5 })),
      sandstone: std(0x9d6741, { flatShading: true }), darkrock: std(0x3a3c40, { flatShading: true }), slope: std(0x2b2e33, { flatShading: true }),
      wood: std(0x5a4632), wire: keep(new THREE.MeshBasicMaterial({ color: 0x1b1b1d, side: THREE.DoubleSide })),
      guard: std(0xdfe3e8, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }), yellow: std(0xf2c414, { emissive: 0x6b5200 }),
      chevron: keep(new THREE.MeshBasicMaterial({ map: chevron })), limit: keep(new THREE.MeshBasicMaterial({ map: limit, transparent: true })),
      mist: keep(new THREE.PointsMaterial({ color: 0xc3cad1, size: 46, map: keep(TR.glowTexture()), transparent: true, opacity: 0.34, depthWrite: false }))
    };
    return w.kit;
  }

  /* many copies of one shape, each with its own size */
  function place(group, geo, mat, list, shadow) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.r || 0, 0); o.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
      o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = !!shadow;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  /* true when nothing of any live road is within `radius` of the point */
  function open(w, x, z, radius) {
    for (const other of w.road.active()) for (let i = 0; i < other.samples.length; i += 3) {
      const p = other.samples[i];
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < (other.halfWidth + radius) ** 2) return false;
    }
    return true;
  }

  /* a point beside the road, turned to follow it */
  const beside = (seg, s, lat, extra) => { const p = seg.at(s, lat); return { x: p.x, y: p.y, z: p.z, r: p.h, ...extra }; };

  /* a surface running along the road through [lateral, height] points; `skip` leaves gaps */
  function strip(seg, profile, mat, skip, lift = 0) {
    const pos = [], uv = [], idx = [];
    let n = 0;
    for (let e = 0; e < profile.length - 1; e++) {
      const [a, ya] = profile[e], [b, yb] = profile[e + 1];
      for (let i = 0; i < seg.samples.length - 1; i++) {
        if (skip && skip(seg.samples[i], seg.samples[i + 1], (a + b) / 2)) continue;
        for (const j of [i, i + 1]) {
          const p = seg.samples[j], v = j * seg.step / 12;
          pos.push(p.x - p.tz * a, p.y + ya + lift, p.z + p.tx * a, p.x - p.tz * b, p.y + yb + lift, p.z + p.tx * b);
          uv.push(v, e / (profile.length - 1), v, (e + 1) / (profile.length - 1));
        }
        idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
        n += 4;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
    return m;
  }

  /* where a tunnel wall would cut into another branch, leave it open */
  function junctionMouth(w, seg) {
    const others = w.road.active().filter(s => s !== seg);
    return (a, b, lat) => {
      const x = (a.x + b.x) / 2 - (a.tz + b.tz) / 2 * lat, z = (a.z + b.z) / 2 + (a.tx + b.tx) / 2 * lat;
      return others.some(o => o.samples.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (o.halfWidth + 3.5) ** 2));
    };
  }

  const build = {
    city(w, seg, g, k, rand) {
      const hw = seg.halfWidth, buildings = [[], [], []], roofs = [], step = 17 / Math.max(0.6, TR.gfx.detail);
      for (let s = 8; s < seg.length; s += step) for (const side of [-1, 1]) for (const [off, low, high] of [[hw + 13, 14, 34], [hw + 34, 30, 62]]) {
        const depth = 12 + rand() * 4, width = step - 1.5, height = low + rand() * (high - low), kind = Math.floor(rand() * 3);
        const b = beside(seg, s, side * off, { sx: depth, sy: height, sz: width });
        if (!open(w, b.x, b.z, Math.hypot(depth, width) / 2 + 1)) continue;
        b.y -= 0.3;
        buildings[kind].push(b);
        roofs.push({ ...b, y: b.y + height, sx: depth + 0.8, sy: 0.9, sz: width + 0.8 });
      }
      buildings.forEach((list, i) => place(g, k.box, k.facades[i], list, true));
      place(g, k.box, k.roof, roofs);
      /* pavements, left open at the junction mouth so they never cross another branch */
      const mouth = (a, b, lat) => {
        const x = a.x - a.tz * lat, z = a.z + a.tx * lat;
        return w.road.active().some(o => o !== seg && o.samples.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (o.halfWidth + 3) ** 2));
      };
      for (const side of [-1, 1]) {
        g.add(strip(seg, [[side * (hw + 0.6), 0], [side * (hw + 0.6), 0.22], [side * (hw + 5.5), 0.22]], k.pavement, mouth));
        g.add(strip(seg, [[side * (hw + 0.6), 0.23], [side * (hw + 1), 0.23]], k.kerb, mouth));
      }
      const posts = [], arms = [], lamps = [];
      for (let s = 24; s < seg.length; s += 30) for (const side of [-1, 1]) {
        const base = beside(seg, s, side * (hw + 1.4), { sy: 8 });
        if (!open(w, base.x, base.z, 1)) continue;
        posts.push(base);
        arms.push(beside(seg, s, side * (hw + 0.2), { sx: 2.6, sy: 0.14, sz: 0.14 })); arms[arms.length - 1].y += 7.9;
        const head = beside(seg, s, side * (hw - 0.9), { sx: 0.9, sy: 0.18, sz: 0.45 }); head.y += 7.8; lamps.push(head);
      }
      /* traffic lights and zebra crossings (lights show green: the race never stops) */
      const bars = [], cases = [], greens = [], ambers = [], reds = [];
      for (const s of [190, 420]) {
        if (s > seg.length - 100) continue;
        for (const side of [-1, 1]) {
          posts.push(beside(seg, s, side * (hw + 0.9), { sy: 6.4 }));
          const arm = beside(seg, s, side * (hw * 0.6), { sx: hw * 0.75, sy: 0.18, sz: 0.18 }); arm.y += 6.3; arms.push(arm);
          const lat = side * hw * 0.3;
          const c = beside(seg, s, lat, { sx: 0.55, sy: 1.5, sz: 0.4 }); c.y += 5.3; cases.push(c);
          for (const [list, up] of [[reds, 6.45], [ambers, 6], [greens, 5.55]]) {
            const l = beside(seg, s - 0.25, lat, { sx: 0.3, sy: 0.3, sz: 0.1 }); l.y += up - 0.15; list.push(l);
          }
        }
        for (let lat = -hw + 1.2; lat < hw - 0.5; lat += 1.8) { const b = beside(seg, s + 3, lat, { sx: 0.9, sy: 0.02, sz: 3.6 }); b.y += 0.05; bars.push(b); }
      }
      place(g, k.post, k.metal, posts, true);
      place(g, k.box, k.metal, arms);
      place(g, k.box, k.lamp, lamps);
      place(g, k.box, k.roof, cases);
      place(g, k.box, k.green, greens); place(g, k.box, k.amber, ambers); place(g, k.box, k.red, reds);
      place(g, k.box, k.paint, bars);
    },

    tunnel(w, seg, g, k) {
      const hw = seg.halfWidth, skip = junctionMouth(w, seg), lift = (seg.id % 3) * 0.02;
      for (const side of [-1, 1]) {
        g.add(strip(seg, [[side * (hw + WALL), 0], [side * (hw + WALL), 3.5], [side * (hw + WALL), 7]], k.wall, skip, lift));
        g.add(strip(seg, [[side * (hw + WALL), 7], [side * (hw + 2), 11.5]], k.vault, skip, lift));
        g.add(strip(seg, [[side * (hw + 0.7), 0.02], [side * (hw + 0.7), 0.55], [side * (hw + 1.1), 0.55]], k.kerbStripe, skip));
        g.add(strip(seg, [[side * (hw + 1.1), 0.5], [side * (hw + WALL), 0.5]], k.shoulder, skip));
      }
      g.add(strip(seg, [[-(hw + 2), 11.5], [0, 11.5], [hw + 2, 11.5]], k.vault, null, lift));
      const lamps = [], houses = [], ribs = [];
      for (let s = 8; s < seg.length; s += 13) for (const side of [-1, 1]) {
        const l = beside(seg, s, side * (hw + WALL - 0.35), { sx: 0.35, sy: 0.45, sz: 2.2 }); l.y += 6.5;
        if (!open(w, l.x, l.z, 3)) continue;
        lamps.push(l);
        houses.push({ ...l, y: l.y + 0.45, sx: 0.7, sy: 0.18, sz: 2.6 });
      }
      for (let s = 40; s < seg.length; s += 60) { const b = beside(seg, s, 0, { sx: hw * 2 + 4, sy: 0.35, sz: 0.8 }); b.y += 11.1; ribs.push(b); }
      place(g, k.box, k.tube, lamps);
      place(g, k.box, k.metal, houses);
      place(g, k.box, k.roof, ribs);
    },

    desert(w, seg, g, k, rand) {
      const hw = seg.halfWidth, peaks = [], stones = [], poles = [], cross = [], signs = [], limits = [], signPosts = [];
      for (let s = 20; s < seg.length; s += 55 / Math.max(0.6, TR.gfx.detail)) for (const side of [-1, 1]) {
        const radius = 18 + rand() * 30, p = beside(seg, s + rand() * 30, side * (hw + 45 + radius + rand() * 60), {});
        if (!open(w, p.x, p.z, radius * 1.3 + 8)) continue;
        peaks.push({ ...p, y: p.y - 4, r: rand() * 6.28, sx: radius, sy: 14 + rand() * 34, sz: radius * (0.7 + rand() * 0.6) });
      }
      for (let s = 10; s < seg.length; s += 14 / TR.gfx.detail) for (const side of [-1, 1]) {
        const size = 0.6 + rand() * rand() * 3.4, p = beside(seg, s, side * (hw + 7 + rand() * 30), {});
        if (open(w, p.x, p.z, size + 2)) stones.push({ ...p, y: p.y - 0.4, r: rand() * 6.28, sx: size, sy: size * 0.9, sz: size });
      }
      for (let s = 6; s < seg.length; s += 32) {
        const p = beside(seg, s, -(hw + 5), { sx: 1.5, sy: 8.2, sz: 1.5 });
        if (!open(w, p.x, p.z, 1)) continue;
        poles.push(p);
        cross.push({ ...p, y: p.y + 7.7, sx: 2.2, sy: 0.16, sz: 0.16 });
      }
      for (const lat of [-(hw + 4.2), -(hw + 5.8)]) g.add(strip(seg, [[lat, 7.78], [lat, 7.84]], k.wire, (a, b) => !open(w, a.x - a.tz * lat, a.z + a.tx * lat, 0.5)));
      /* arrow boards on the outside of each bend, speed limits on the way in */
      for (let s = 150; s < seg.length - 90; s += 26) {
        let turn = seg.at(s + 20).h - seg.at(s - 20).h;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        if (Math.abs(turn) < 0.14) continue;
        const outside = turn > 0 ? -1 : 1;              /* heading grows when the road bends left */
        const p = beside(seg, s, outside * (hw + 2.4), { sx: turn > 0 ? -1.3 : 1.3, sy: 1.3, sz: 1 });
        if (!open(w, p.x, p.z, 1)) continue;
        signPosts.push({ ...p, sy: 1.6, sx: 0.6, sz: 0.6 }); signs.push({ ...p, y: p.y + 2.1 });
      }
      for (const s of [120, seg.length - 230]) {
        const p = beside(seg, s, hw + 2.2, { sx: 1.6, sy: 1.6, sz: 1 });
        signPosts.push({ ...p, sy: 2.2, sx: 0.6, sz: 0.6 }); limits.push({ ...p, y: p.y + 2.9 });
      }
      place(g, k.rock, k.sandstone, peaks);
      place(g, k.rock, k.sandstone, stones, true);
      place(g, k.post, k.wood, poles, true);
      place(g, k.box, k.wood, cross);
      place(g, k.post, k.metal, signPosts);
      place(g, k.face, k.chevron, signs);
      place(g, k.face, k.limit, limits);
    },

    mountain(w, seg, g, k, rand) {
      const hw = seg.halfWidth, posts = [], caps = [], studs = [], cliffs = [], stones = [], mist = [];
      /* a guard rail both sides, broken only at the junction mouth */
      for (const side of [-1, 1]) g.add(strip(seg, [[side * (hw + 0.9), 0.55], [side * (hw + 0.9), 0.95]], k.guard,
        (a, b) => !open(w, a.x - a.tz * side * (hw + 0.9), a.z + a.tx * side * (hw + 0.9), 0.4)));
      for (let s = 6; s < seg.length; s += 9) for (const side of [-1, 1]) {
        const p = beside(seg, s, side * (hw + 0.95), { sx: 0.9, sy: 1.25, sz: 0.9 });
        if (!open(w, p.x, p.z, 0.4)) continue;
        posts.push(p);
        caps.push({ ...p, y: p.y + 1.02, sx: 0.28, sy: 0.18, sz: 0.28 });
        const stud = beside(seg, s + 4.5, side * (hw - 0.55), { sx: 0.16, sy: 0.05, sz: 0.3 }); stud.y += 0.05; studs.push(stud);
      }
      /* rock wall climbing on the left, dark peaks across the valley on the right */
      for (let s = 30; s < seg.length; s += 16 / Math.max(0.6, TR.gfx.detail)) {
        const radius = 7 + rand() * 9, p = beside(seg, s, -(hw + 12 + radius + rand() * 9), {});
        if (open(w, p.x, p.z, radius * 1.3 + 2)) cliffs.push({ ...p, y: p.y - 6, r: rand() * 6.28, sx: radius, sy: 14 + rand() * 24, sz: radius });
      }
      for (let s = 40; s < seg.length; s += 90) {
        const radius = 30 + rand() * 30, p = beside(seg, s, hw + 90 + rand() * 60, {});
        if (open(w, p.x, p.z, radius * 1.3 + 25)) cliffs.push({ ...p, y: p.y - 40, r: rand() * 6.28, sx: radius, sy: 40 + rand() * 30, sz: radius });
      }
      for (let s = 12; s < seg.length; s += 11) {
        const size = 0.3 + rand() * 1.3, p = beside(seg, s, -(hw + 3 + rand() * 5), {});
        if (open(w, p.x, p.z, size + 1.6)) stones.push({ ...p, y: p.y - 0.3, r: rand() * 6.28, sx: size, sy: size, sz: size });
      }
      for (let s = 20; s < seg.length; s += 26) { const p = seg.at(s, hw + 30 + rand() * 45); mist.push(p.x, p.y - 8 - rand() * 14, p.z); }
      place(g, k.post, k.yellow, posts);
      place(g, k.box, k.white, caps);
      place(g, k.box, k.tube, studs);
      place(g, k.rock, k.slope, cliffs, true);
      place(g, k.rock, k.darkrock, stones, true);
      const clouds = new THREE.BufferGeometry();
      clouds.setAttribute('position', new THREE.Float32BufferAttribute(mist, 3));
      g.add(new THREE.Points(clouds, k.mist));
    }
  };

  /* extra ground shaping: a slope rises on the left of the mountain road and a valley drops away on the right */
  P.themeGround = function (x, z, hit, d, baseY, theme) {
    const hw = hit ? hit.hw : 7, flat = hw + 8.5;
    const u = Math.max(0, Math.min(1, (d - flat) / (45 - flat))), t = u * u * (3 - 2 * u);
    const bumps = Math.sin(x * 0.041 + Math.sin(z * 0.017) * 2) * Math.cos(z * 0.033);
    const level = hit ? hit.y : baseY;
    if (theme === 'mountain') {
      const left = hit && (x - hit.x) * -hit.tz + (z - hit.z) * hit.tx < 0;
      const target = left ? level + 16 : (hit ? hit.y : baseY) - 34;
      return level - 0.35 + t * (target - level + bumps * 5);
    }
    const [amp, off] = { city: [0, -0.1], tunnel: [0, -0.1], desert: [6, 0.6] }[theme];
    return level - 0.35 + (hit ? t * (baseY - hit.y) : 0) + t * (bumps * amp + off);
  };

  P.buildTheme = function (seg, g) {
    const theme = TR.ROADS[seg.env].theme;
    build[theme](this, seg, g, kit(this), seeded(seg.id * 977 + 13));
  };

  /* asphalt and lane markings for each selectable road */
  P.themeAsphalt = function (theme) {
    const rand = seeded(theme.length * 191 + 5);
    const t = TR.canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = { city: '#33363c', tunnel: '#17161a', desert: '#3c3a39', mountain: '#2a2e33' }[theme];
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 22000; i++) {
        const v = 28 + rand() * 80;
        g.fillStyle = `rgba(${v},${v},${v + 6},0.4)`;
        g.fillRect(rand() * w, rand() * h, 2 + rand() * 2, 2 + rand() * 3);
      }
      if (theme === 'tunnel' || theme === 'mountain') for (let i = 0; i < 110; i++) {
        g.fillStyle = `rgba(160,180,205,${0.03 + rand() * 0.08})`;
        g.beginPath(); g.ellipse(rand() * w, rand() * h, 8 + rand() * 30, 40 + rand() * 170, 0, 0, 7); g.fill();
      }
      g.fillStyle = '#e6e9ec';
      if (theme !== 'mountain') { g.fillRect(22, 0, 12, h); g.fillRect(w - 34, 0, 12, h); }
      const dashes = x => g.fillRect(x - 5, 80, 10, h * 0.45);
      if (theme === 'mountain') g.fillRect(w / 2 - 11, 0, 22, h);
      else if (theme === 'tunnel') for (const x of [w / 3, w * 2 / 3]) dashes(x);
      else {
        g.fillStyle = '#f2bf22'; g.fillRect(w / 2 - 16, 0, 11, h); g.fillRect(w / 2 + 5, 0, 11, h);
        g.fillStyle = '#e6e9ec';
        for (const x of theme === 'city' ? [w / 6, w / 3, w * 2 / 3, w * 5 / 6] : [w / 4, w * 3 / 4]) dashes(x);
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  };
})(typeof window !== 'undefined' ? window : globalThis);
