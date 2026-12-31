/* Procedural supercar. Local axes: +z forward, y up, wheels touch y = 0. */
(function (root) {
  const TR = root.TR = root.TR || {};

  function canvasTex(w, h, draw) {
    const cv = document.createElement('canvas');
    const k = (TR.gfx && TR.gfx.tex) || 1;
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const g = cv.getContext('2d');
    g.scale(cv.width / w, cv.height / h);
    draw(g, w, h);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = k < 0.5 ? 1 : 4;
    return t;
  }
  TR.canvasTex = canvasTex;

  /* Extrude a side profile across the car width, then pinch the nose, tail and roof. */
  function shell(points, width, material, pinch) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      if (p.length === 4) shape.quadraticCurveTo(p[0], p[1], p[2], p[3]);
      else shape.lineTo(p[0], p[1]);
    }
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.09, bevelSegments: 4, curveSegments: 14, steps: 6
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * pinch(pos.getY(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    return mesh;
  }

  function wheel(rimColor, { spokes = 5, spokeW = 0.06, rimR = 0.29, hub, nuts } = {}) {
    const g = new THREE.Group(), spin = new THREE.Group();
    const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.85 });
    const metal = new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.95, roughness: 0.25 });
    const add = (geo, mat, x = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.x = x; m.castShadow = true; spin.add(m); return m;
    };
    const lip = rimR, spokeLen = rimR * 1.9;
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.36, 28, 1, true).rotateZ(Math.PI / 2), rubber);
    for (const x of [-0.18, 0.18]) add(new THREE.RingGeometry(lip, 0.42, 28).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2), rubber, x);
    add(new THREE.CylinderGeometry(lip, lip, 0.3, 24, 1, true).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide }));
    for (const x of [-0.17, 0.17]) {
      add(new THREE.TorusGeometry(lip, 0.02, 8, 28).rotateY(Math.PI / 2), metal, x);
      for (let i = 0; i < spokes; i++) {
        const spoke = add(new THREE.BoxGeometry(0.04, spokeLen, spokeW), metal, x);
        spoke.rotation.x = (i / spokes) * Math.PI;
      }
      const cap = hub ? new THREE.MeshStandardMaterial({ color: hub, metalness: 0.6, roughness: 0.35 }) : metal;
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12).rotateZ(Math.PI / 2), cap, x * 1.08);
      if (nuts) for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(new THREE.BoxGeometry(0.05, 0.035, 0.035), new THREE.MeshStandardMaterial({ color: nuts, metalness: 0.5, roughness: 0.4 }), x * 1.1)
          .position.set(x * 1.1, Math.sin(a) * 0.12, Math.cos(a) * 0.12);
      }
    }
    g.add(spin);
    g.userData.spin = spin;
    return g;
  }

  /* Body shapes. Profile points are [z, y] or a quadratic curve [cx, cy, z, y]. */
  const STYLES = {
    gt: {
      body: [[-2.2,.36],[-1.95,.3],[1.95,.28],[2.32,.36],[2.3,.54],[1.7,.74,.85,.84],[-.2,.9],[-1.3,1.04,-2.18,.98],[-2.24,.62],[-2.2,.36]],
      glass: [[-1.35,.9],[.95,.82],[.3,1.28,-.2,1.3],[-.75,1.3,-1.35,.9]], roof: [1.39,-.35], wing: [1.27,2.0], tail: -2.35, nose: 2.36, width: 1.82
    },
    hyper: {
      body: [[-2.2,.42],[-1.9,.28],[2.1,.24],[2.5,.34],[2.35,.46],[1.5,.66,.8,.8],[-.2,.86],[-1.2,1.06,-2.15,.94],[-2.24,.66],[-2.2,.42]],
      glass: [[-1.0,.88],[1.25,.72],[.5,1.22,0,1.22],[-.55,1.2,-1.0,.88]], roof: [1.31,-.1], wing: [1.48,2.25], tail: -2.35, nose: 2.5, width: 1.84
    },
    muscle: {
      body: [[-2.3,.42],[-2.0,.32],[2.1,.3],[2.36,.42],[2.34,.86],[2.1,.94],[.7,1.0],[-1.35,1.02],[-2.0,1.06],[-2.32,1.1],[-2.3,.42]],
      glass: [[-1.35,1.0],[.8,.98],[.25,1.42],[-.8,1.44],[-1.35,1.0]], roof: [1.52,-.28], wing: null, tail: -2.4, nose: 2.45, width: 1.9
    },
    wedge: {
      body: [[-2.2,.4],[-1.95,.28],[2.1,.24],[2.42,.32],[2.3,.42],[.9,.76],[-.3,.92],[-2.2,1.02],[-2.26,.6],[-2.2,.4]],
      glass: [[-1.2,.94],[1.0,.72],[-.1,1.22],[-.6,1.22],[-1.2,.94]], roof: [1.31,-.35], wing: [1.3,2.0], tail: -2.36, nose: 2.42, width: 1.86
    }
  };

  /* parts shared with the premium car models */
  TR.carParts = { wheel, shell, canvasTex };

  TR.createCarModel = function (color, { style = 'gt', accent = 0x111114, ring = 0, rim = 0x2a2c31, plate = 'TRIONCE', underglow = false } = {}) {
    const premium = TR.premiumModels && TR.premiumModels[style];
    if (premium) return premium(color, { rim, underglow, plate });
    const S = STYLES[style] || STYLES.gt;
    const car = new THREE.Group(), body = new THREE.Group();
    car.add(body);
    car.rotation.order = 'YXZ';
    const paint = new THREE.MeshPhysicalMaterial({ color, metalness: TR.gfx.refl ? 0.55 : 0.2, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 * TR.gfx.refl });
    const trim = new THREE.MeshPhysicalMaterial({ color: accent, metalness: 0.4, roughness: 0.3, clearcoat: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0f18, metalness: 0.9, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.6 * TR.gfx.refl });
    const carbon = new THREE.MeshStandardMaterial({ color: 0x111215, metalness: 0.5, roughness: 0.45 });
    const glowMat = c => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 2.2 });
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.castShadow = true; body.add(m); return m;
    };

    const taper = (y, z) => (1 - Math.max(0, Math.abs(z) - 1.3) * (style === 'muscle' ? 0.07 : 0.17)) * (1 - Math.max(0, y - 0.82) * 0.3);
    body.add(shell(S.body, S.width, paint, taper));
    body.add(shell(S.glass, 1.3, glass, y => 1 - Math.max(0, y - 0.9) * 0.55));
    box(0.7, 0.05, 0.55, style === 'hyper' ? carbon : paint, 0, S.roof[0], S.roof[1]);

    /* skirts, splitter, diffuser */
    box(S.width * 0.92, 0.22, 0.14, carbon, 0, 0.42, S.tail + 0.06);
    for (const x of [-0.45, -0.15, 0.15, 0.45]) box(0.04, 0.2, 0.3, carbon, x, 0.33, S.tail + 0.13);
    for (const x of [-0.98, 0.98]) box(0.12, 0.16, 2.3, carbon, x, 0.36, 0);
    box(1.85, 0.06, 0.45, carbon, 0, 0.27, S.nose - 0.18);
    for (const s of [-1, 1]) {
      box(0.26, 0.13, 0.2, style === 'hyper' ? carbon : paint, s * 1.06, style === 'muscle' ? 1.14 : 1.0, 0.55);
      box(0.2, 0.05, 0.08, carbon, s * 0.9, style === 'muscle' ? 1.09 : 0.95, 0.55);
      for (const z of [-1.42, 1.42]) {       /* wheel arches */
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.49, style === 'muscle' ? 0.11 : 0.075, 8, 24, Math.PI).rotateY(Math.PI / 2), style === 'hyper' && z < 0 ? carbon : paint);
        arch.position.set(s * 0.98, 0.42, z); arch.castShadow = true; body.add(arch);
      }
    }
    if (S.wing) {
      const [y, w] = S.wing;
      box(w, 0.06, style === 'hyper' ? 0.5 : 0.4, style === 'hyper' ? paint : carbon, 0, y, -2.04);
      for (const x of [-0.62, 0.62]) box(0.08, y - 0.98, 0.16, carbon, x, (y + 0.98) / 2, -1.98);
      if (style === 'hyper') for (const x of [-w / 2, w / 2]) box(0.06, 0.26, 0.62, carbon, x, y - 0.02, -2.04);
      for (let i = 0; i < 5; i++) box(0.9, 0.025, 0.09, carbon, 0, 1.07 - i * 0.004, -1.32 - i * 0.12);
    }

    /* lights */
    const tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: style === 'hyper' ? accent : 0xff1a12, emissiveIntensity: 1.8 });
    const head = glowMat(style === 'hyper' ? 0x3fb8ff : 0xeaf4ff);
    const tz = S.tail, nz = S.nose;
    box(1.55, 0.035, 0.04, tail, 0, 0.89, tz);
    for (const s of [-1, 1]) {
      for (const y of [0.75, 0.85]) box(0.42, 0.035, 0.05, tail, s * 0.58, y, tz + 0.005);
      box(0.05, 0.13, 0.05, tail, s * 0.79, 0.8, tz + 0.005);
      if (style === 'muscle') {
        for (const x of [0.48, 0.74]) {
          const halo = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20), head);
          halo.position.set(s * x, 0.72, nz); body.add(halo);
        }
      } else box(0.34, 0.07, 0.1, head, s * 0.55, 0.52, nz - 0.02);
    }

    if (style === 'muscle') {
      for (const x of [-0.3, 0.3]) {          /* twin racing stripes */
        box(0.3, 0.02, 1.5, trim, x, 1.085, 1.42).rotation.x = 0.042;
        box(0.3, 0.02, 0.56, trim, x * 0.8, 1.56, -0.28);
        box(0.3, 0.02, 0.62, trim, x, 1.162, -1.72).rotation.x = 0.06;
        box(0.3, 0.5, 0.02, trim, x, 0.72, nz + 0.01);
      }
      box(0.62, 0.2, 0.8, new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.22 }), 0, 1.18, 1.25);
      box(0.7, 0.17, 0.42, carbon, 0, 1.36, 1.42);             /* supercharger scoop */
      box(1.9, 0.08, 0.22, carbon, 0, 1.2, -2.3);              /* ducktail */
      box(1.2, 0.3, 0.05, carbon, 0, 0.62, nz - 0.02);
    }
    if (style === 'hyper') {
      const blue = glowMat(0x1f9dff), pink = glowMat(accent);
      for (const s of [-1, 1]) {
        box(0.03, 0.05, 2.2, pink, s * 1.06, 0.43, 0);
        box(0.05, 0.42, 0.05, blue, s * 0.86, 0.42, nz - 0.22).rotation.z = s * 0.35;
        box(0.04, 0.3, 0.7, carbon, s * 0.99, 0.7, -0.55);     /* side intake */
        box(0.03, 0.035, 0.75, blue, s * 1.01, 0.88, -0.55);
        box(0.1, 0.03, 1.1, carbon, s * 0.36, 0.83, 1.35).rotation.x = 0.1;
        box(0.05, 0.03, 0.5, pink, s * 0.9, S.wing[0] + 0.04, -2.04);
      }
    }
    if (style === 'wedge') {
      const neon = glowMat(ring || 0xffffff);
      for (const s of [-1, 1]) box(0.03, 0.04, 2.0, neon, s * 1.06, 0.44, 0);
    }

    const pipe = new THREE.MeshStandardMaterial({ color: 0x8b9098, metalness: 1, roughness: 0.25, side: THREE.DoubleSide });
    const exhausts = [];
    for (const x of [-0.66, -0.44, 0.44, 0.66]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14, 1, true).rotateX(Math.PI / 2), pipe);
      m.position.set(x, 0.45, tz - 0.03); body.add(m);
      exhausts.push(new THREE.Vector3(x, 0.45, tz - 0.15));
    }

    const plateTex = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = '#f4f5f7'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1447a8'; g.fillRect(0, 0, 22, h);
      g.fillStyle = '#111'; g.font = 'italic 900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(plate, w / 2 + 10, h / 2 + 2);
    });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.17), new THREE.MeshBasicMaterial({ map: plateTex }));
    pl.position.set(0, 0.64, tz - 0.02); pl.rotation.y = Math.PI; body.add(pl);

    const wheels = [], wide = style === 'muscle' ? 1.3 : 1;
    for (const [x, z] of [[-1.02, 1.42], [1.02, 1.42], [-1.04, -1.42], [1.04, -1.42]]) {
      const w = wheel(rim);
      w.position.set(x, 0.42, z); car.add(w); wheels.push(w);
      if (z < 0) w.userData.spin.scale.x = wide;
      if (ring) {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 8, 32).rotateY(Math.PI / 2), glowMat(ring));
        halo.position.x = Math.sign(x) * (z < 0 ? 0.2 * wide : 0.2); w.add(halo);
      }
    }

    /* nitro flames: two nested additive cones per exhaust */
    const flames = new THREE.Group();
    const flameMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
    const outer = flameMat(0x1a6bff, 0.7), inner = flameMat(0xbfeaff, 0.95);
    for (const p of exhausts) {
      for (const [r, len, mat] of [[0.11, 1.3, outer], [0.055, 0.7, inner]]) {
        const geo = new THREE.ConeGeometry(r, len, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -len / 2);
        const f = new THREE.Mesh(geo, mat);
        f.position.copy(p); flames.add(f);
      }
    }
    flames.visible = false;
    body.add(flames);

    if (underglow || style === 'hyper') {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5), new THREE.MeshBasicMaterial({
        map: TR.glowTexture(), color: underglow ? 0x16b8ff : accent, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; car.add(glow);
    }

    car.userData = { body, wheels, flames, exhausts, tail };
    return car;
  };

  /* Soft round sprite used by particles and glows. */
  TR.glowTexture = function () {
    return canvasTex(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.4, 'rgba(255,255,255,0.5)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
  };

  TR.animateCar = function (model, car, dt, t) {
    const { wheels, flames, body, tail } = model.userData;
    model.position.set(car.x, car.y || 0, car.z);
    model.rotation.y = car.h;
    model.rotation.x = -Math.atan(car.slope || 0);
    const fwd = car.vx * Math.sin(car.h) + car.vz * Math.cos(car.h);
    wheels.forEach((w, i) => {
      if (!car.locked) w.userData.spin.rotation.x += (fwd / (w.userData.r || 0.42)) * dt;
      if (i < 2) w.rotation.y = -car.steer * 0.35;
    });
    /* suspension: the body leans out of corners, squats under power and dips under braking */
    const soft = (car.stats && car.stats.susp) || 0.6, ud = model.userData;
    const push = dt > 0 ? Math.max(-40, Math.min(40, (fwd - (ud.fwd ?? fwd)) / dt)) : 0;
    ud.fwd = fwd;
    ud.pitch = (ud.pitch || 0) + (-push * 0.0011 * soft - (ud.pitch || 0)) * Math.min(1, dt * 7);
    body.rotation.x = Math.max(-0.05, Math.min(0.05, ud.pitch));
    body.rotation.z = car.steer * Math.min(1, car.speed / 50) * -0.035 * (0.4 + soft);
    body.position.y = Math.sin(t * (44 - soft * 10)) * 0.004 * (0.5 + soft) * Math.min(1, car.speed / 40);
    flames.visible = car.nitroOn;
    if (car.nitroOn) flames.children.forEach((f, i) => { f.scale.z = 0.75 + Math.abs(Math.sin(t * 40 + i * 2.1)) * 0.6; });
    tail.emissiveIntensity = car.braking ? 4 : 1.8;
  };
})(typeof window !== 'undefined' ? window : globalThis);
