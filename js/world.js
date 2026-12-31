/* Builds a 3D environment around a track: sky, road, barriers, gates, scenery. */
(function (root) {
  const TR = root.TR = root.TR || {};

  function seeded(seed) {
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  }

  function skyTexture(env, rand) {
    return TR.canvasTex(2048, 1024, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, env.sky[0]);
      grad.addColorStop(0.36, env.sky[1]);
      grad.addColorStop(0.5, env.sky[2]);
      grad.addColorStop(0.56, env.night ? '#15122b' : '#8b8f8a');
      grad.addColorStop(1, env.night ? '#06060c' : '#4d504b');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      if (env.night) {
        g.fillStyle = '#fff';
        for (let i = 0; i < 900; i++) {
          g.globalAlpha = 0.2 + rand() * 0.8;
          g.fillRect(rand() * w, rand() * h * 0.42, 1.5, 1.5);
        }
      } else {
        for (let i = 0; i < 70; i++) {
          const cx = rand() * w, cy = h * (0.18 + rand() * 0.26);
          for (let j = 0; j < 14; j++) {
            const x = cx + (rand() - 0.5) * 170, y = cy + (rand() - 0.5) * 34, r = 14 + rand() * 38;
            const c = g.createRadialGradient(x, y, 0, x, y, r);
            c.addColorStop(0, 'rgba(255,255,255,0.35)');
            c.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2);
          }
        }
      }
      g.globalAlpha = 1;
    });
  }

  function roadTexture(env, lanes, rand) {
    const t = TR.canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = env.night ? '#2a2c33' : '#4a4c51'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) {
        const v = 40 + rand() * 80;
        g.fillStyle = `rgba(${v},${v},${v + 4},0.55)`;
        g.fillRect(rand() * w, rand() * h, 2 + rand() * 2, 2 + rand() * 3);
      }
      /* darker tyre tracks in each lane */
      for (let l = 0; l < lanes; l++) for (const o of [0.3, 0.7]) {
        g.fillStyle = 'rgba(10,10,12,0.16)';
        g.fillRect((l + o) * w / lanes - 24, 0, 48, h);
      }
      g.fillStyle = '#e8e9e4';
      g.fillRect(26, 0, 14, h); g.fillRect(w - 40, 0, 14, h);
      for (let l = 1; l < lanes; l++) g.fillRect(l * w / lanes - 6, 80, 12, h * 0.42);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  /* Flat or vertical strip following the track. a and b are [lateral, height]. */
  function ribbon(track, a, b, mat, vScale) {
    const pos = [], uv = [], idx = [], n = track.count;
    const vTiles = Math.max(1, Math.round(track.length / vScale));
    for (let i = 0; i <= n; i++) {
      const s = i * track.step;
      [a, b].forEach(([lat, y], side) => {
        const p = track.at(s, lat);
        pos.push(p.x, y, p.z);
        uv.push(side, (i / n) * vTiles);
      });
      if (i < n) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  function instanced(group, geo, mat, list, shadows = false) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D();
    list.forEach((it, i) => {
      o.position.set(it.x, it.y || 0, it.z);
      o.rotation.set(0, it.r || 0, 0);
      o.scale.set(it.sx || 1, it.sy || 1, it.sz || 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = shadows;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  function windowTexture(base, night, rand) {
    const t = TR.canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = night ? '#0b0d16' : base; g.fillRect(0, 0, w, h);
      for (let y = 8; y < h; y += 24) for (let x = 8; x < w; x += 30) {
        const lit = rand() < 0.45;
        if (night) g.fillStyle = lit ? ['#ffd98a', '#8fd4ff', '#ff8ad8'][Math.floor(rand() * 3)] : '#141826';
        else g.fillStyle = `rgba(${150 + rand() * 90},${190 + rand() * 60},255,${0.35 + rand() * 0.45})`;
        g.fillRect(x, y, 22, 15);
      }
    });
    return t;
  }

  function buildings(group, track, env, rand, spots) {
    const colors = ['#40546b', '#5d6673', '#2f4a63', '#77716a'];
    colors.forEach((c, v) => {
      const tex = windowTexture(c, env.night, rand);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, metalness: 0.55, roughness: 0.3,
        emissive: env.night ? 0xffffff : 0x000000, emissiveMap: env.night ? tex : null, emissiveIntensity: 0.85
      });
      const height = [28, 46, 68, 96][v];
      const geo = new THREE.BoxGeometry(18, height, 18).translate(0, height / 2, 0);
      instanced(group, geo, mat, spots.filter((_, i) => i % 4 === v));
    });
  }

  function scatter(track, rand, spacing, minOff, maxOff, clear) {
    const out = [];
    spacing /= TR.gfx.detail;
    for (let s = 0; s < track.length; s += spacing) {
      for (const side of [-1, 1]) {
        const off = track.halfWidth + minOff + rand() * (maxOff - minOff);
        const p = track.at(s + rand() * spacing * 0.6, side * off);
        if (track.distanceTo(p.x, p.z) > track.halfWidth + clear) {
          out.push({ x: p.x, z: p.z, r: p.h, side });
        }
      }
    }
    return out;
  }

  function trees(group, track, rand, pine, spacing, minOff, maxOff) {
    const spots = scatter(track, rand, spacing, minOff, maxOff, 3).map(t => {
      const k = 0.7 + rand() * 0.8;
      return { ...t, sx: k, sy: k, sz: k };
    });
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: pine ? 0x1f4d2b : 0x3f7d2c, roughness: 0.95, flatShading: true });
    instanced(group, new THREE.CylinderGeometry(0.22, 0.32, 3, 6).translate(0, 1.5, 0), trunk, spots, true);
    if (pine) {
      for (const [r, h, y] of [[2.3, 3.6, 3.8], [1.8, 3.2, 5.6], [1.2, 2.8, 7.2]]) {
        instanced(group, new THREE.ConeGeometry(r, h, 9).translate(0, y, 0), leaf, spots, true);
      }
    } else {
      instanced(group, new THREE.IcosahedronGeometry(2.3, 1).translate(0, 4.6, 0), leaf, spots, true);
    }
  }

  function mountains(group, track, rand, center, color, snow) {
    const rock = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
    const cap = new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.8, flatShading: true });
    const peak = (x, z, r, h) => {
      const geo = new THREE.ConeGeometry(r, h, 11, 6);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const n = Math.sin(p.getX(i) * 12.9 + p.getY(i) * 4.1 + p.getZ(i) * 7.7) * r * 0.09;
        if (p.getY(i) < h / 2 - 1) { p.setX(i, p.getX(i) + n); p.setZ(i, p.getZ(i) - n); }
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, rock);
      m.position.set(x, h / 2 - 3, z); group.add(m);
      if (snow && h > 150) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.23, h * 0.22, 11), cap);
        c.position.set(x, h * 0.9 - 3, z); group.add(c);
      }
    };
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2, d = 620 + rand() * 220;
      peak(center.x + Math.cos(a) * d, center.z + Math.sin(a) * d, 110 + rand() * 110, 90 + rand() * 170);
    }
    for (let i = 0, placed = 0; i < 400 && placed < 30; i++) {
      const p = track.at(rand() * track.length, (rand() < 0.5 ? -1 : 1) * (70 + rand() * 90));
      const r = 30 + rand() * 35;
      if (track.distanceTo(p.x, p.z) > r * 1.15 + track.halfWidth + 6) { peak(p.x, p.z, r, 20 + rand() * 40); placed++; }
    }
  }

  function banner(text, glow) {
    return TR.canvasTex(1024, 192, (g, w, h) => {
      g.fillStyle = '#0d1017'; g.fillRect(0, 0, w, h);
      for (const x0 of [0, w - 180]) for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#111' : '#f5f5f5';
        g.fillRect(x0 + i * 30, 36 + j * 30, 30, 30);
      }
      if (glow) { g.shadowColor = '#24b4ff'; g.shadowBlur = 24; }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `italic 900 ${text.length > 6 ? 90 : 130}px Arial`;
      g.fillText(text, w / 2, h / 2 + 6);
    });
  }

  function gantry(track, s, text) {
    const g = new THREE.Group(), hw = track.halfWidth + 2.2, p = track.at(s);
    const steel = new THREE.MeshStandardMaterial({ color: 0x1b1e26, metalness: 0.7, roughness: 0.4 });
    const side = TR.canvasTex(256, 512, (c, w, h) => {
      c.fillStyle = '#10131a'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#e11d25'; c.font = 'italic 900 190px Arial'; c.textAlign = 'center'; c.fillText('T', w / 2, 230);
      c.fillStyle = '#fff'; c.font = 'italic 900 46px Arial';
      c.fillText('TRIONCE', w / 2, 340); c.fillText('GYM', w / 2, 400);
    });
    for (const x of [-hw, hw]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 8, 1.2), steel);
      pillar.position.set(x, 4, 0); pillar.castShadow = true; g.add(pillar);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2, 4), new THREE.MeshBasicMaterial({ map: side }));
      sign.position.set(x, 4, -0.62); sign.rotation.y = Math.PI; g.add(sign);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 2.2, 3.2, 1), steel);
    beam.position.y = 8.6; beam.castShadow = true; g.add(beam);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(hw * 1.7, 2.9), new THREE.MeshBasicMaterial({ map: banner(text) }));
    face.position.set(0, 8.6, -0.52); face.rotation.y = Math.PI; g.add(face);
    g.position.set(p.x, 0, p.z); g.rotation.y = p.h;
    g.userData.setText = t => { face.material.map.dispose(); face.material.map = banner(t); };
    return g;
  }

  function checkpointArch(track, s) {
    const g = new THREE.Group(), r = track.halfWidth + 1.6, p = track.at(s);
    const neon = new THREE.MeshBasicMaterial({ color: 0x1fa8ff });
    const shellMat = new THREE.MeshStandardMaterial({ color: 0x132238, metalness: 0.7, roughness: 0.35 });
    const half = (radius, tube, mat, z) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 48, Math.PI), mat);
      m.position.z = z; m.scale.y = 0.78; g.add(m);
    };
    half(r, 0.7, shellMat, 0);
    half(r - 0.72, 0.16, neon, -0.4);
    half(r + 0.72, 0.16, neon, -0.4);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: banner('CHECKPOINT', true) }));
    face.position.set(0, r * 0.78, -0.85); face.rotation.y = Math.PI; g.add(face);
    g.position.set(p.x, 0, p.z); g.rotation.y = p.h;
    g.userData = { neon };
    return g;
  }

  function bridge(track, s, mat) {
    const g = new THREE.Group(), hw = track.halfWidth + 4, p = track.at(s);
    const add = (w, h, d, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, 0); m.castShadow = true; g.add(m);
    };
    add(hw * 2 + 40, 1.4, 9, 0, 10.5);
    for (const x of [-hw, hw]) add(2.4, 10, 5, x, 5);
    for (const z of [-4.3, 4.3]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 40, 1, 0.3), mat);
      rail.position.set(0, 11.7, z); g.add(rail);
    }
    g.position.set(p.x, 0, p.z); g.rotation.y = p.h;
    return g;
  }

  TR.buildWorld = function (scene, renderer, track, envId) {
    const env = TR.ENVIRONMENTS[envId], rand = seeded(envId.length * 7919 + 17), group = new THREE.Group();
    scene.add(group);

    const sky = skyTexture(env, rand);
    sky.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromEquirectangular(sky);
    pmrem.dispose();
    scene.background = sky;
    scene.environment = TR.gfx.refl ? envRT.texture : null;
    scene.fog = new THREE.Fog(env.fog, env.night ? 100 : 180, env.night ? 700 : 1100);

    group.add(new THREE.HemisphereLight(env.night ? 0x5566aa : 0xcfe4ff, env.night ? 0x1a1024 : 0x6b5a48, env.hemiI));
    const sun = new THREE.DirectionalLight(env.sun, env.sunI);
    sun.castShadow = true;
    sun.castShadow = TR.gfx.shadow > 0;
    sun.shadow.mapSize.set(TR.gfx.shadow || 512, TR.gfx.shadow || 512);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
    sun.shadow.bias = -0.0004;
    group.add(sun, sun.target);

    const box = track.samples.reduce((a, p) => ({ x: a.x + p.x / track.count, z: a.z + p.z / track.count }), { x: 0, z: 0 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshStandardMaterial({ color: env.ground, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(box.x, -0.08, box.z); ground.receiveShadow = true;
    group.add(ground);

    const hw = track.halfWidth;
    const road = new THREE.MeshStandardMaterial({
      map: roadTexture(env, envId === 'highway' ? 5 : 4, rand), side: THREE.DoubleSide,
      roughness: (env.night ? 0.32 : 0.72) + (1 - TR.gfx.refl) * 0.25, metalness: env.night ? 0.45 : 0.08, envMapIntensity: TR.gfx.refl
    });
    group.add(ribbon(track, [-hw, 0], [hw, 0], road, 24));

    /* barriers */
    const stripes = TR.canvasTex(64, 128, (g) => {
      g.fillStyle = '#d5161d'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#f2f2f2'; g.fillRect(0, 64, 64, 64);
    });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    const curb = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6, side: THREE.DoubleSide });
    const steel = new THREE.MeshStandardMaterial({ color: 0xaab2bc, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      group.add(ribbon(track, [s * hw, 0], [s * hw, 1.0], curb, 7));
      group.add(ribbon(track, [s * hw, 1.0], [s * (hw + 0.6), 1.0], curb, 7));
      group.add(ribbon(track, [s * (hw + 0.6), 1.35], [s * (hw + 0.6), 1.6], steel, 10));
      if (env.night) group.add(ribbon(track, [s * (hw - 0.03), 1.02], [s * (hw - 0.03), 1.14],
        new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff2bd0 : 0x19c8ff, side: THREE.DoubleSide }), 10));
    }

    /* start line */
    const check = TR.canvasTex(512, 64, (g) => {
      for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
        g.fillStyle = (i + j) % 2 ? '#111' : '#eee'; g.fillRect(i * 32, j * 32, 32, 32);
      }
    });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 3), new THREE.MeshStandardMaterial({ map: check, roughness: 0.6 }));
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, 0); line.receiveShadow = true;
    const start = track.at(0), holder = new THREE.Group();
    holder.position.set(start.x, 0, start.z); holder.rotation.y = start.h; holder.add(line); group.add(holder);
    const gate = gantry(track, 0.5, 'START');
    group.add(gate);

    /* scenery per environment */
    if (envId === 'city' || envId === 'night') {
      const spots = scatter(track, rand, 30, 22, 75, 22).map(b => ({ ...b, sy: 0.8 + rand() * 0.6 }));
      buildings(group, track, env, rand, spots);
      const far = [];
      for (let i = 0; i < 160; i++) {
        const a = rand() * Math.PI * 2, d = 480 + rand() * 300;
        far.push({ x: box.x + Math.cos(a) * d, z: box.z + Math.sin(a) * d, sy: 1 + rand() });
      }
      buildings(group, track, env, rand, far.filter(f => track.distanceTo(f.x, f.z) > 90));
      trees(group, track, rand, false, 24, 4, 9);
      const concrete = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.8 });
      group.add(bridge(track, track.length * 0.38, concrete), bridge(track, track.length * 0.86, concrete));
    } else if (envId === 'mountain') {
      mountains(group, track, rand, box, 0x6f6a61, true);
      trees(group, track, rand, true, 9, 4, 45);
      const rocks = scatter(track, rand, 22, 3, 14, 2).map(r => ({ ...r, r: rand() * 6, sx: 0.6 + rand() * 2, sy: 0.5 + rand() * 1.6, sz: 0.6 + rand() * 2 }));
      instanced(group, new THREE.DodecahedronGeometry(1.4), new THREE.MeshStandardMaterial({ color: 0x7b746a, roughness: 1, flatShading: true }), rocks, true);
    } else {
      mountains(group, track, rand, box, 0x9a7458, false);
      trees(group, track, rand, false, 30, 8, 60);
      const concrete = new THREE.MeshStandardMaterial({ color: 0xa8a296, roughness: 0.8 });
      for (const f of [0.14, 0.4, 0.66, 0.9]) group.add(bridge(track, track.length * f, concrete));
    }

    /* street lamps */
    if (envId === 'night' || envId === 'highway') {
      const lamps = scatter(track, rand, 36, 1.8, 1.8, 1).map(l => ({ ...l, r: l.r + (l.side < 0 ? Math.PI : 0) }));
      const pole = new THREE.MeshStandardMaterial({ color: 0x4b515c, metalness: 0.8, roughness: 0.4 });
      instanced(group, new THREE.CylinderGeometry(0.12, 0.18, 8, 8).translate(0, 4, 0), pole, lamps);
      instanced(group, new THREE.BoxGeometry(2.6, 0.14, 0.2).translate(1.2, 8, 0), pole, lamps);
      instanced(group, new THREE.BoxGeometry(0.9, 0.16, 0.45).translate(2.3, 7.9, 0),
        new THREE.MeshBasicMaterial({ color: env.night ? 0xffe2a8 : 0xd8d8d0 }), lamps);
    }

    const arches = [0.25, 0.5, 0.75].map(f => checkpointArch(track, track.length * f));
    group.add(...arches);

    return {
      env,
      setGateText: gate.userData.setText,
      update(t, focus, nextCp) {
        /* the shadow box follows the player */
        sun.position.set(focus.x + 40, 70, focus.z - 30);
        sun.target.position.set(focus.x, 0, focus.z);
        arches.forEach((a, i) => {
          a.userData.neon.color.setHex(i === nextCp ? 0x1fa8ff : 0x2b5f8f);
          if (i === nextCp) a.userData.neon.color.multiplyScalar(1.2 + Math.sin(t * 6) * 0.4);
        });
      },
      dispose() {
        scene.remove(group);
        TR.disposeTree(group);
        sky.dispose(); envRT.dispose();
        sun.shadow.map && sun.shadow.map.dispose();
        scene.background = scene.environment = scene.fog = null;
      }
    };
  };

  TR.disposeTree = function (obj) {
    obj.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
