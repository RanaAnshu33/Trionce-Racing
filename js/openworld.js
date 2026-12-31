/* 3D view of the branching road: asphalt, terrain, scenery, signs and blending atmosphere. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const smooth = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const CELL = 45;
  const noise = (x, z) => Math.sin(x * 0.041 + Math.sin(z * 0.017) * 2) * Math.cos(z * 0.033) * 0.6 + Math.sin(x * 0.011 - z * 0.014) * 0.4;
  const RELIEF = { mist: [9, -5], neon: [0, -0.1], peak: [24, 10], forest: [5, 1], desert: [7, 1], highway: [3, -1] };

  function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function sign(w, h, draw) {
    const tex = TR.canvasTex(w, h, draw);
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  }

  TR.OpenWorld = class {
    constructor(scene, renderer, road) {
      Object.assign(this, { scene, road, segments: new Map(), signKey: '', signs: null, terrainKey: '' });
      this.group = new THREE.Group(); scene.add(this.group);
      const own = this.own = [];       /* shared resources, freed in dispose() */
      const keep = r => (own.push(r), r);
      const std = (color, extra = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra }));
      const basic = color => keep(new THREE.MeshBasicMaterial({ color }));

      /* reflections for the car paint and wet road */
      const sky = TR.canvasTex(512, 256, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        [[0, '#4a6390'], [0.45, '#c3d2e6'], [0.52, '#6d7480'], [1, '#15171c']].forEach(c => grad.addColorStop(c[0], c[1]));
        g.fillStyle = grad; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) g.fillRect(i * 90 + 20, 70, 34, 8);
      });
      sky.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envRT = pmrem.fromEquirectangular(sky); pmrem.dispose(); sky.dispose();
      scene.environment = TR.gfx.refl ? this.envRT.texture : null;
      scene.background = null;
      scene.fog = new THREE.Fog(0x8797a9, 40, 300);

      this.dome = new THREE.Mesh(keep(new THREE.SphereGeometry(900, 32, 16)), keep(new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vP; void main(){ float t = smoothstep(0.0, 0.45, normalize(vP).y); gl_FragColor = vec4(mix(horizon, top, t), 1.0); \n#include <colorspace_fragment>\n }'
      })));
      this.dome.renderOrder = -2;
      this.stars = new THREE.Points(keep(new THREE.BufferGeometry()), keep(new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false })));
      const pts = [], rand = seeded(5);
      for (let i = 0; i < 700; i++) {
        const a = rand() * 6.283, e = 0.12 + rand() * 1.3;
        pts.push(Math.cos(a) * Math.cos(e) * 850, Math.sin(e) * 850, Math.sin(a) * Math.cos(e) * 850);
      }
      this.stars.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));

      /* hazy ridge line on the horizon */
      const ridge = [], idx = [];
      for (let i = 0; i <= 90; i++) {
        const a = i / 90 * Math.PI * 2, h = 26 + 20 * Math.abs(Math.sin(i * 1.7)) + 26 * Math.abs(Math.sin(i * 0.31));
        ridge.push(Math.cos(a) * 700, -60, Math.sin(a) * 700, Math.cos(a) * 700, i === 90 ? 26 : h, Math.sin(a) * 700);
        if (i < 90) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const rg = keep(new THREE.BufferGeometry());
      rg.setAttribute('position', new THREE.Float32BufferAttribute(ridge, 3)); rg.setIndex(idx);
      this.ridge = new THREE.Mesh(rg, keep(new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide, depthWrite: false })));
      this.ridge.renderOrder = -1;

      this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x3a3430, 1);
      const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
      sun.castShadow = TR.gfx.shadow > 0; sun.shadow.mapSize.set(TR.gfx.shadow || 512, TR.gfx.shadow || 512); sun.shadow.bias = -0.0004;
      Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 240 });
      this.headlight = new THREE.SpotLight(0xdde8ff, 0, 80, 0.55, 0.6, 1.5);
      this.group.add(this.dome, this.stars, this.ridge, this.hemi, sun, sun.target, this.headlight, this.headlight.target);

      this.terrain = new THREE.Mesh(new THREE.PlaneGeometry(720, 720, 120, 120).rotateX(-Math.PI / 2),
        keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
      this.terrain.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(121 * 121 * 3), 3));
      this.terrain.receiveShadow = true; this.terrain.frustumCulled = false;
      this.group.add(this.terrain);

      /* wet asphalt with lane markings */
      this.roadMats = {};          /* made when a road first appears */

      /* shared scenery pieces */
      const geo = g => keep(g);
      this.geo = {
        pole: geo(new THREE.BoxGeometry(0.16, 1.7, 0.1).translate(0, 0.85, 0)),
        cap: geo(new THREE.BoxGeometry(0.17, 0.16, 0.11).translate(0, 1.5, 0)),
        grass: geo(new THREE.ConeGeometry(0.45, 0.6, 5).translate(0, 0.25, 0)),
        trunk: geo(new THREE.CylinderGeometry(0.25, 0.38, 3.2, 6).translate(0, 1.6, 0)),
        pine: geo(new THREE.ConeGeometry(2.3, 6.5, 8).translate(0, 5.6, 0)),
        crown: geo(new THREE.IcosahedronGeometry(2.8, 1).translate(0, 5, 0)),
        rock: geo(new THREE.DodecahedronGeometry(1.2)),
        boulder: geo(new THREE.ConeGeometry(7, 16, 7).translate(0, 7, 0)),
        cactus: geo(new THREE.CylinderGeometry(0.35, 0.4, 4, 8).translate(0, 2, 0)),
        arm: geo(new THREE.BoxGeometry(2, 0.45, 0.45).translate(0, 2.4, 0)),
        mesa: geo(new THREE.CylinderGeometry(9, 14, 20, 9).translate(0, 8, 0)),
        tower: geo(new THREE.BoxGeometry(14, 40, 14).translate(0, 18, 0)),
        lamp: geo(new THREE.CylinderGeometry(0.12, 0.18, 8, 6).translate(0, 4, 0)),
        bulb: geo(new THREE.BoxGeometry(1.4, 0.18, 0.4).translate(0, 8, 0)),
        band: geo(new THREE.BoxGeometry(14.2, 0.35, 14.2).translate(0, 22, 0)),
        log: geo(new THREE.CylinderGeometry(0.45, 0.45, 3.2, 8).rotateZ(Math.PI / 2).translate(0, 0.45, 0)),
        drift: geo(new THREE.SphereGeometry(2.7, 14, 6, 0, 6.283, 0, Math.PI / 2).scale(1, 0.14, 1.6)),
        hazardRock: geo(new THREE.DodecahedronGeometry(1.0).translate(0, 0.5, 0))
      };
      const windows = keep(TR.canvasTex(128, 512, (g, w, h) => {
        const r = seeded(31);
        g.fillStyle = '#0a0c16'; g.fillRect(0, 0, w, h);
        for (let y = 6; y < h; y += 18) for (let x = 6; x < w; x += 20) {
          g.fillStyle = r() < 0.45 ? ['#ffd98a', '#7fd8ff', '#ff6ad5'][Math.floor(r() * 3)] : '#151a2a';
          g.fillRect(x, y, 13, 10);
        }
      }));
      this.mat = {
        orange: std(0xff9a0d, { emissive: 0x7a3c00, roughness: 0.5 }), white: basic(0xf4f7ff),
        grass: std(0x9a7f3f, { flatShading: true }), trunk: std(0x4d3522), pine: std(0x1d5130, { flatShading: true }),
        leaf: std(0x3f8a2e, { flatShading: true }), rock: std(0x6d675f, { flatShading: true }),
        cactus: std(0x3c7a3a), mesa: std(0xa9603a, { flatShading: true }), pole: std(0x565d69, { metalness: 0.8, roughness: 0.35 }),
        tower: keep(new THREE.MeshStandardMaterial({ map: windows, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.5 })),
        pink: basic(0xff2bd0), cyan: basic(0x19d8ff), amber: basic(0xffc24d), sand: std(0xd3a86c),
        rail: std(0xaab2bc, { metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide })
      };
      this.color = new THREE.Color(); this.tmp = new THREE.Color();
      this.look = null;
    }

    asphalt(env) {
      const e = TR.ROADS[env], lanes = env === 'mist' || env === 'peak' ? 2 : 4, rand = seeded(env.length * 131 + 7);
      const t = TR.canvasTex(1024, 1024, (g, w, h) => {
        g.fillStyle = { mist: '#272d35', neon: '#1d1e29', highway: '#1c2029', desert: '#6a5f55', forest: '#3d4044', peak: '#424349' }[env];
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 22000; i++) {
          const v = 30 + rand() * 90;
          g.fillStyle = `rgba(${v},${v},${v + 8},0.4)`;
          g.fillRect(rand() * w, rand() * h, 2 + rand() * 2, 2 + rand() * 3);
        }
        /* wet streaks along the tyre tracks */
        if (env === 'mist' || env === 'neon' || env === 'highway') for (let i = 0; i < 90; i++) {
          g.fillStyle = `rgba(150,175,205,${0.03 + rand() * 0.07})`;
          g.beginPath(); g.ellipse((0.18 + 0.64 * Math.round(rand())) * w + (rand() - 0.5) * 120, rand() * h, 8 + rand() * 34, 50 + rand() * 180, 0, 0, 7); g.fill();
        }
        const edge = env === 'neon' ? '#19d8ff' : '#dfe3e6';
        if (env !== 'mist') { g.fillStyle = edge; g.fillRect(24, 0, 14, h); g.fillRect(w - 38, 0, 14, h); }
        g.fillStyle = env === 'neon' ? '#ff4ad8' : env === 'desert' ? '#ffd23f' : '#eef1f4';
        if (env === 'mist') g.fillRect(w / 2 - 10, 0, 20, h);
        else for (let l = 1; l < lanes; l++) g.fillRect(l * w / lanes - 6, 80, 12, h * 0.45);
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      return t;
    }

    roadMat(env) {
      const theme = TR.ROADS[env].theme, key = theme || env;
      if (this.roadMats[key]) return this.roadMats[key];
      const tex = theme ? this.themeAsphalt(theme) : this.asphalt(env);
      const wet = theme ? { tunnel: [0.14, 0.6, 1.5], city: [0.55, 0.15, 1], desert: [0.75, 0.03, 0.6], mountain: [0.24, 0.45, 1.4] }[theme]
        : [{ mist: 0.24, neon: 0.22, highway: 0.3, forest: 0.6, peak: 0.6, desert: 0.8 }[env], { mist: 0.45, neon: 0.55, highway: 0.45, forest: 0.1, peak: 0.1, desert: 0.02 }[env], env === 'mist' ? 1.5 : 1];
      const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, envMapIntensity: wet[2] * TR.gfx.refl, roughness: wet[0] + (1 - TR.gfx.refl) * 0.3, metalness: wet[1] });
      this.own.push(tex, mat);
      return (this.roadMats[key] = mat);
    }

    ribbon(seg, a, ya, b, yb, mat) {
      const pos = [], uv = [], idx = [];
      seg.samples.forEach((p, i) => {
        pos.push(p.x - p.tz * a, p.y + ya, p.z + p.tx * a, p.x - p.tz * b, p.y + yb, p.z + p.tx * b);
        const v = i * seg.step / 24;
        uv.push(0, v, 1, v);
        if (i < seg.samples.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
      return m;
    }

    /* Spatial hash of all live road samples, used by terrain and scenery placement. */
    index() {
      this.hash = new Map();
      for (const seg of this.road.active()) for (const p of seg.samples) {
        const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL);
        if (!this.hash.has(k)) this.hash.set(k, []);
        this.hash.get(k).push({ x: p.x, y: p.y, z: p.z, tx: p.tx, tz: p.tz, env: seg.env, hw: seg.halfWidth });
      }
    }

    near(x, z, visit) {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const list = this.hash.get((cx + i) + ',' + (cz + j));
        if (list) for (const p of list) visit(p, Math.hypot(p.x - x, p.z - z));
      }
    }

    clear(x, z, margin) {
      let ok = true;
      this.near(x, z, (p, d) => { if (d < p.hw + margin) ok = false; });
      return ok;
    }

    ground(x, z, baseY, env) {
      let d = CELL, hit = null;
      this.near(x, z, (p, dist) => { if (dist < d) { d = dist; hit = p; } });
      const e = hit ? hit.env : env, hw = hit ? hit.hw : 8, flat = hw + 7;
      const theme = TR.ROADS[e].theme;
      if (theme) return { y: this.themeGround(x, z, hit, d, baseY, theme), env: e, d, hw };
      const t = smooth((d - flat) / (CELL - flat));
      const base = hit ? hit.y + (baseY - hit.y) * t : baseY;
      const [amp, off] = RELIEF[e];
      return { y: base - 0.35 + t * (noise(x, z) * amp + off), env: e, d, hw };
    }

    buildTerrain(cx, cz, baseY, env) {
      const pos = this.terrain.geometry.attributes.position, col = this.terrain.geometry.attributes.color;
      this.terrain.position.set(cx, 0, cz);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + cx, z = pos.getZ(i) + cz, g = this.ground(x, z, baseY, env);
        pos.setY(i, g.y);
        const e = TR.ROADS[g.env];
        this.color.setHex(e.ground).lerp(this.tmp.setHex(e.verge), 1 - smooth((g.d - g.hw - 4) / 14));
        const shade = 0.88 + 0.24 * noise(x * 3.1, z * 2.7);
        col.setXYZ(i, this.color.r * shade, this.color.g * shade, this.color.b * shade);
      }
      pos.needsUpdate = col.needsUpdate = true;
      this.terrain.geometry.computeVertexNormals();
    }

    instances(group, geo, mat, list, shadow) {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
      list.forEach((it, i) => {
        o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.r || 0, 0);
        o.scale.setScalar(it.k || 1);
        o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      });
      mesh.castShadow = !!shadow;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }

    buildSegment(seg) {
      const g = new THREE.Group(), hw = seg.halfWidth, rand = seeded(seg.id * 977 + 13), M = this.mat, G = this.geo;
      g.add(this.ribbon(seg, -hw, 0.02 + (seg.id % 3) * 0.008, hw, 0.02 + (seg.id % 3) * 0.008, this.roadMat(seg.env)));

      /* objects placed beside the road, never on another branch */
      const along = (spacing, min, max, from = 0, keep = false) => {
        if (!keep) spacing /= TR.gfx.detail;      /* environment detail setting */
        const out = [];
        for (let s = from; s < seg.length; s += spacing) for (const side of [-1, 1]) {
          const off = hw + min + rand() * (max - min);
          const p = seg.at(s + rand() * spacing * 0.5, side * off);
          if (!this.clear(p.x, p.z, Math.min(min, 6) - 0.4)) continue;
          const y = off < hw + 6 ? p.y - 0.1 : this.ground(p.x, p.z, p.y, seg.env).y;
          out.push({ x: p.x, y, z: p.z, r: p.h, k: 0.7 + rand() * 0.7, side });
        }
        return out;
      };
      const fixed = list => list.map(o => ({ ...o, k: 1 }));
      const rails = () => {
        for (const side of [-1, 1]) {
          const r = this.ribbon(seg, side * (hw + 0.8), 0.55, side * (hw + 0.8), 0.95, M.rail);
          /* leave the junction mouth open */
          r.geometry.setDrawRange(Math.ceil(90 / seg.step) * 6, Infinity);
          g.add(r);
        }
      };

      const theme = TR.ROADS[seg.env].theme;
      if (theme) this.buildTheme(seg, g);
      if (seg.env === 'mist' || seg.env === 'peak') {
        const poles = fixed(along(16, 0.7, 0.7, 0, true));
        this.instances(g, G.pole, M.orange, poles);
        this.instances(g, G.cap, M.white, poles);
      }
      if (seg.env === 'mist') {
        this.instances(g, G.grass, M.grass, along(2.6, 1.3, 9));
        this.instances(g, G.rock, M.rock, along(30, 6, 40));
      } else if (seg.env === 'peak') {
        rails();
        this.instances(g, G.boulder, M.rock, along(20, 12, 55), true);
        this.instances(g, G.rock, M.rock, along(9, 2.5, 10), true);
      } else if (seg.env === 'forest') {
        const a = along(9, 4, 16), b = along(11, 17, 55);
        this.instances(g, G.trunk, M.trunk, [...a, ...b], true);
        this.instances(g, G.pine, M.pine, a, true);
        this.instances(g, G.crown, M.leaf, b, true);
        this.instances(g, G.grass, M.leaf, along(4, 1.5, 6));
      } else if (seg.env === 'desert') {
        const c = along(28, 4, 30);
        this.instances(g, G.cactus, M.cactus, c, true);
        this.instances(g, G.arm, M.cactus, c, true);
        this.instances(g, G.rock, M.mesa, along(19, 3, 25), true);
        this.instances(g, G.mesa, M.mesa, along(110, 50, 130));
      } else if (!theme) {
        const lamps = fixed(along(34, 1.6, 1.6, 40));
        this.instances(g, G.lamp, M.pole, lamps);
        this.instances(g, G.bulb, seg.env === 'neon' ? M.cyan : M.amber, lamps);
        if (seg.env === 'neon') {
          const t = along(24, 18, 40, 30);
          this.instances(g, G.tower, M.tower, t);
          this.instances(g, G.band, M.pink, t.filter((_, i) => i % 3 === 0));
          this.instances(g, G.band, M.cyan, t.filter((_, i) => i % 3 === 1));
        } else {
          rails();
          for (const side of [-1, 1]) g.add(this.ribbon(seg, side * (hw - 0.1), 0.06, side * (hw + 0.25), 0.06, side < 0 ? M.pink : M.cyan));
          this.instances(g, G.tower, M.tower, along(60, 70, 130));
        }
      }

      /* hazards */
      seg.meshes = new Map();
      for (const h of seg.hazards) {
        let m;
        if (h.type === 'traffic') {
          const styles = ['gt', 'wedge', 'muscle'], colors = [0x2563eb, 0xf5b400, 0xe8eaf0, 0x14b8a6, 0xb91c1c];
          m = TR.createCarModel(colors[Math.floor(rand() * 5)], { style: styles[Math.floor(rand() * 3)], plate: 'ROAD' });
        } else {
          const [geo, mat] = { rock: [G.hazardRock, M.rock], log: [G.log, M.trunk], sand: [G.drift, M.sand] }[h.type];
          m = new THREE.Mesh(geo, mat); m.castShadow = true;
        }
        seg.meshes.set(h, m); g.add(m);
      }
      /* name board at the mouth of the branch */
      if (seg.id > 1) {
        const p = seg.at(75, hw + 2.5);
        const board = this.board(TR.ROADS[seg.env].name.toUpperCase());
        board.position.set(p.x, p.y, p.z); board.rotation.y = p.h; g.add(board);
      }
      this.group.add(g);
      return g;
    }

    board(text) {
      const g = new THREE.Group();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.3), sign(512, 144, (c, w, h) => {
        c.fillStyle = '#10468c'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16);
        c.fillStyle = '#fff'; c.font = 'bold 50px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2, w - 40);
      }));
      face.position.y = 2.8; face.rotation.y = Math.PI;
      const post = new THREE.Mesh(this.geo.lamp, this.mat.pole);
      post.scale.y = 0.27;
      g.add(post, face);
      return g;
    }

    /* Overhead direction sign and painted arrows ahead of the next junction. */
    buildSigns() {
      const seg = this.road.current, kids = this.road.children, hw = seg.halfWidth, g = new THREE.Group();
      const names = [-1, 0, 1].map(d => TR.ROADS[kids[d].env].name.toUpperCase());
      const panel = sign(1536, 320, c => {
        ['\u2190', '\u2191', '\u2192'].forEach((arrow, i) => {
          const x = i * 512;
          c.fillStyle = '#0e5b3a'; c.fillRect(x + 8, 8, 496, 304);
          c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(x + 22, 22, 468, 276);
          c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.font = 'bold 170px Arial'; c.fillText(arrow, x + 256, 122);
          c.font = 'bold 48px Arial'; c.fillText(names[i], x + 256, 250, 450);
        });
      });
      const w = hw * 2 + 3, p = seg.at(seg.length - 70);
      const gantry = new THREE.Group();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 320 / 1536), panel);
      face.position.y = 6 + w * 160 / 1536; face.rotation.y = Math.PI; gantry.add(face);
      for (const x of [-w / 2 - 0.3, w / 2 + 0.3]) {
        const post = new THREE.Mesh(this.geo.lamp, this.mat.pole);
        post.position.x = x; post.scale.set(2, (6 + w * 320 / 1536) / 8, 2); gantry.add(post);
      }
      gantry.position.set(p.x, p.y, p.z); gantry.rotation.y = p.h; g.add(gantry);
      const arrows = sign(512, 256, c => {
        c.fillStyle = '#f4f6f8'; c.font = 'bold 190px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
        ['\u2196', '\u2191', '\u2197'].forEach((a, i) => c.fillText(a, 90 + i * 166, 128));
      });
      arrows.depthWrite = false;
      for (const back of [190, 130, 30]) {
        const q = seg.at(seg.length - back), holder = new THREE.Group();
        const m = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.7, 8), arrows);
        m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, Math.PI, 0); holder.add(m);
        holder.position.set(q.x, q.y + 0.07, q.z); holder.rotation.order = 'YXZ'; holder.rotation.set(-Math.atan(q.slope), q.h, 0);
        g.add(holder);
      }
      this.group.add(g);
      return g;
    }

    drop(group) {
      this.group.remove(group);
      const shared = new Set(this.own);
      group.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) if (!shared.has(m)) { if (m.map && !shared.has(m.map)) m.map.dispose(); m.dispose(); }
      });
    }

    sync(all) {
      const road = this.road, live = road.active();
      const key = live.map(s => s.id).join();
      const car = road.car;
      for (const [seg, g] of this.segments) if (!live.includes(seg)) { this.drop(g); this.segments.delete(seg); }
      if (key !== this.key) { this.key = key; this.index(); this.terrainKey = ''; }
      /* build at most one new road per frame so there is no visible stall */
      for (const seg of live) if (!this.segments.has(seg)) { this.segments.set(seg, this.buildSegment(seg)); if (!all) break; }
      const signKey = road.current.id;
      if (signKey !== this.signKey) {
        if (this.signs) this.drop(this.signs);
        this.signs = this.buildSigns(); this.signKey = signKey;
      }
      const cx = Math.round(car.x / 48) * 48, cz = Math.round(car.z / 48) * 48, tk = cx + ',' + cz;
      if (tk !== this.terrainKey) { this.terrainKey = tk; this.buildTerrain(cx, cz, car.y, road.onSegment.env); }
    }

    /* Fade sky, fog and light towards the road being driven. */
    atmosphere(env, dt) {
      const e = TR.ROADS[env], k = this.look ? 1 - Math.exp(-0.9 * dt) : 1;
      if (!this.look) this.look = { night: e.night, far: e.far, hemi: e.hemi, sunI: e.sunI, top: new THREE.Color(e.top), horizon: new THREE.Color(e.horizon), fog: new THREE.Color(e.fog), sun: new THREE.Color(e.sun) };
      const L = this.look;
      for (const n of ['night', 'far', 'hemi', 'sunI']) L[n] += (e[n] - L[n]) * k;
      for (const n of ['top', 'horizon', 'fog', 'sun']) L[n].lerp(this.tmp.setHex(e[n]), k);
      this.scene.fog.color.copy(L.fog); this.scene.fog.near = e.near || 25 + (1 - L.night) * 25; this.scene.fog.far = L.far;
      this.stars.visible = this.ridge.visible = e.theme !== 'tunnel';      /* no sky underground */
      this.dome.material.uniforms.top.value.copy(L.top);
      this.dome.material.uniforms.horizon.value.copy(L.fog).lerp(L.horizon, 0.45);
      this.ridge.material.color.copy(L.fog).multiplyScalar(0.82);
      this.hemi.intensity = L.hemi; this.sun.color.copy(L.sun); this.sun.intensity = L.sunI;
      this.stars.material.opacity = Math.max(0, L.night * 1.2 - 0.2);
      this.headlight.intensity = 320 * L.night;
    }

    update(car, t, dt, all) {
      this.sync(all);
      this.atmosphere(this.road.onSegment.env, dt);
      for (const [seg] of this.segments) for (const [h, m] of seg.meshes) {
        /* draw only what is near: each traffic car has many parts */
        m.visible = !h.dead && this.road.live(h) && (seg !== this.road.current || Math.abs(h.s - car.s) < 230) && !(seg !== this.road.current && h.s > 260);
        const p = seg.at(h.s, h.lat);
        m.position.set(p.x, p.y + 0.02, p.z); m.rotation.order = 'YXZ'; m.rotation.y = p.h;
        if (h.speed && !h.dead) m.userData.wheels.forEach(w => { w.userData.spin.rotation.x += h.speed / 0.42 * dt; });
      }
      this.dome.position.set(car.x, car.y, car.z);
      this.stars.position.copy(this.dome.position);
      this.ridge.position.set(car.x, car.y - 12, car.z);
      this.sun.position.set(car.x + 40, car.y + 70, car.z - 30);
      this.sun.target.position.set(car.x, car.y, car.z);
      const fx = Math.sin(car.h), fz = Math.cos(car.h);
      this.headlight.position.set(car.x + fx * 2, car.y + 1.4, car.z + fz * 2);
      this.headlight.target.position.set(car.x + fx * 25, car.y, car.z + fz * 25);
    }

    dispose() {
      for (const g of this.segments.values()) this.drop(g);
      if (this.signs) this.drop(this.signs);
      this.scene.remove(this.group);
      this.terrain.geometry.dispose();
      this.own.forEach(r => r.dispose());
      this.sun.shadow.map && this.sun.shadow.map.dispose();
      this.envRT.dispose();
      this.scene.environment = this.scene.fog = this.scene.background = null;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
