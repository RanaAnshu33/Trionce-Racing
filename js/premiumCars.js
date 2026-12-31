/* The four premium cars. Original procedural models that follow the body type and colours of the
   reference photos, without maker names or badges. Local axes: +z forward, y up, tyres touch y = 0. */
(function (root) {
  const TR = root.TR = root.TR || {};

  /* A smooth body skinned over cross sections listed from tail to nose.
     Each section is [z, halfWidth, bottomY, shoulderY, topY, topHalfWidth]. */
  function loft(sections, material) {
    const pos = [], index = [];
    const ring = ([z, w, y0, ys, y1, tw]) => {
      const right = [[w * 0.84, y0], [w, y0 + 0.11], [w, ys - 0.13], [w * 0.95, ys], [tw, y1 - 0.025]];
      return [[0, y0], ...right, [0, y1], ...right.slice().reverse().map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, z]);
    };
    const rings = sections.map(ring), n = rings[0].length;
    rings.forEach(r => r.forEach(p => pos.push(...p)));
    for (let s = 0; s < rings.length - 1; s++) for (let i = 0; i < n; i++) {
      const a = s * n + i, b = s * n + (i + 1) % n, c = a + n, d = b + n;
      index.push(a, b, d, a, d, c);
    }
    /* end caps with their own points, so the edges stay crisp */
    for (const [r, flip] of [[rings[0], true], [rings[rings.length - 1], false]]) {
      const start = pos.length / 3;
      r.forEach(p => pos.push(...p));
      for (let i = 1; i < n - 1; i++) index.push(start, start + (flip ? i + 1 : i), start + (flip ? i : i + 1));
    }
    return mesh(pos, index, material);
  }

  /* The window area: sections are [z, baseHalfWidth, baseY, topHalfWidth, topY]. */
  function cabin(sections, material) {
    const pos = [], index = [];
    sections.forEach(([z, w, y0, tw, y1]) => pos.push(w, y0, z, tw, y1 - 0.05, z, tw * 0.6, y1, z, -tw * 0.6, y1, z, -tw, y1 - 0.05, z, -w, y0, z));
    const n = 6;
    for (let s = 0; s < sections.length - 1; s++) for (let i = 0; i < n; i++) {
      const a = s * n + i, b = s * n + (i + 1) % n, c = a + n, d = b + n;
      index.push(a, b, d, a, d, c);
    }
    const last = (sections.length - 1) * n;
    for (let i = 1; i < n - 1; i++) index.push(0, i + 1, i, last, last + i, last + i + 1);
    return mesh(pos, index, material);
  }

  function mesh(pos, index, material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    return m;
  }

  /* materials and helpers shared by the four builders */
  function kit(color) {
    const car = new THREE.Group(), body = new THREE.Group();
    car.add(body);
    car.rotation.order = 'YXZ';
    const refl = TR.gfx.refl;
    const paint = new THREE.MeshPhysicalMaterial({ color, metalness: refl ? 0.55 : 0.2, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 * refl, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b111b, metalness: 0.9, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.6 * refl, side: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, metalness: 0.45, roughness: 0.4 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 1, roughness: 0.2 });
    const glow = c => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 2.2 });
    const tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a12, emissiveIntensity: 1.8 });
    const put = (m, x, y, z, parent = body) => { m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    const box = (w, h, d, mat, x, y, z) => put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);
    /* a thin bar running between two points */
    const bar = (a, b, thick, mat) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const m = box(thick, thick, Math.hypot(dx, dy, dz), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.rotation.order = 'YXZ';
      m.rotation.y = Math.atan2(dx, dz);
      m.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
      return m;
    };
    const both = fn => { fn(1); fn(-1); };
    /* round lamp or badge-free disc facing forward */
    const disc = (r, depth, mat, x, y, z) => put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 22).rotateX(Math.PI / 2), mat), x, y, z);
    return { car, body, paint, glass, black, chrome, glow, tail, put, box, bar, both, disc };
  }

  /* wheels, arches, exhausts, nitro flames, number plate and underglow */
  function finish(k, o) {
    const { car, body, black, tail, both, put } = k, wheels = [];
    const r = o.r || 0.42;
    for (const [sx, z, front] of [[-1, o.axleF, true], [1, o.axleF, true], [-1, o.axleR, false], [1, o.axleR, false]]) {
      const x = sx * (front ? o.trackF : o.trackR);
      const w = TR.carParts.wheel(o.rim, o.wheel);
      w.userData.r = r;
      w.userData.spin.scale.set(front ? 1 : o.rearWide || 1, r / 0.42, r / 0.42);
      w.position.set(x, r, z); car.add(w); wheels.push(w);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 0.08, o.arch || 0.07, 8, 26, Math.PI).rotateY(Math.PI / 2), o.archMat);
      put(arch, sx * ((front ? o.trackF : o.trackR) - 0.03), r, z);
    }
    const exhausts = o.pipes.map(x => new THREE.Vector3(x, o.pipeY, o.tailZ - 0.15));
    if (!o.electric) {
      const pipe = new THREE.MeshStandardMaterial({ color: 0x8b9098, metalness: 1, roughness: 0.25, side: THREE.DoubleSide });
      for (const x of o.pipes) put(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 14, 1, true).rotateX(Math.PI / 2), pipe), x, o.pipeY, o.tailZ - 0.03);
    }
    const flames = new THREE.Group();
    const flameMat = (c, a) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false });
    const outer = flameMat(0x1a6bff, 0.7), inner = flameMat(0xbfeaff, 0.95);
    for (const p of exhausts) for (const [fr, len, mat] of [[0.11, 1.3, outer], [0.055, 0.7, inner]]) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(fr, len, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -len / 2), mat);
      f.position.copy(p); flames.add(f);
    }
    flames.visible = false;
    body.add(flames);

    const plateTex = TR.carParts.canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = '#f4f5f7'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1447a8'; g.fillRect(0, 0, 22, h);
      g.fillStyle = '#111'; g.font = 'italic 900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(o.plate, w / 2 + 10, h / 2 + 2);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.17), new THREE.MeshBasicMaterial({ map: plateTex }));
    plate.position.set(0, o.plateY, o.tailZ - 0.035); plate.rotation.y = Math.PI; body.add(plate);

    /* side skirts and front splitter */
    both(s => k.box(0.12, 0.14, (o.axleF - o.axleR) - 1.15, black, s * o.skirtX, o.skirtY, (o.axleF + o.axleR) / 2));
    k.box(o.splitW, 0.07, 0.42, black, 0, o.skirtY - 0.09, o.noseZ - 0.14);

    if (o.underglow) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 5), new THREE.MeshBasicMaterial({
        map: TR.glowTexture(), color: 0x16b8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; car.add(glow);
    }
    car.userData = { body, wheels, flames, exhausts, tail };
    return car;
  }

  const builders = {};

  /* Red mid-engined sports car: low pointed nose, forward cabin, roof scoop, centre fin. */
  builders.crimson = function (color, { rim, underglow, plate }) {
    const k = kit(color), { paint, glass, black, glow, tail, box, bar, both } = k;
    k.body.add(loft([
      [-2.25, 0.86, 0.42, 0.78, 0.84, 0.66], [-1.75, 1.04, 0.30, 0.88, 0.95, 0.62], [-1.0, 1.02, 0.27, 0.86, 0.92, 0.66],
      [-0.1, 0.92, 0.27, 0.76, 0.83, 0.68], [0.9, 0.96, 0.27, 0.76, 0.80, 0.56], [1.55, 1.02, 0.28, 0.72, 0.71, 0.5],
      [2.1, 0.92, 0.29, 0.55, 0.56, 0.46], [2.45, 0.7, 0.32, 0.42, 0.43, 0.36]
    ], paint));
    k.body.add(cabin([
      [-1.2, 0.56, 0.9, 0.2, 0.98], [-0.55, 0.72, 0.8, 0.46, 1.24], [0.1, 0.74, 0.76, 0.5, 1.28], [1.05, 0.62, 0.76, 0.42, 0.82]
    ], glass));
    box(0.74, 0.05, 0.75, paint, 0, 1.28, -0.2);
    box(0.32, 0.14, 0.6, black, 0, 1.36, -0.3);                 /* roof scoop */
    bar([0, 1.34, -0.55], [0, 0.99, -1.9], 0.07, black);        /* engine cover fin */
    both(s => {
      box(0.06, 0.34, 0.75, black, s * 1.0, 0.58, -0.55);       /* side intake */
      box(0.42, 0.11, 0.05, black, s * 0.55, 0.55, 2.25);
      bar([s * 0.34, 0.585, 2.27], [s * 0.78, 0.63, 2.04], 0.045, glow(0xf4f8ff));   /* daytime lights */
      bar([s * 0.78, 0.63, 2.04], [s * 0.86, 0.42, 2.14], 0.045, glow(0xf4f8ff));
      box(0.36, 0.19, 0.06, black, s * 0.6, 0.38, 2.36);        /* front intakes */
      box(0.22, 0.12, 0.2, paint, s * 1.08, 0.98, 0.55);
      box(0.22, 0.04, 0.07, black, s * 0.9, 0.93, 0.6);
      box(0.56, 0.06, 0.05, tail, s * 0.5, 0.76, -2.27);
      box(0.06, 0.03, 0.5, black, s * 0.36, 0.79, 1.3);         /* bonnet vents */
    });
    box(0.78, 0.2, 0.06, black, 0, 0.4, 2.45);                  /* centre grille */
    box(1.5, 0.3, 0.1, black, 0, 0.44, -2.25);
    for (const x of [-0.5, -0.17, 0.17, 0.5]) box(0.04, 0.2, 0.36, black, x, 0.32, -2.2);
    box(1.72, 0.05, 0.34, black, 0, 1.03, -2.03);               /* low rear wing */
    both(s => box(0.07, 0.17, 0.12, black, s * 0.55, 0.93, -2.0));
    return finish(k, {
      rim, underglow, plate, archMat: paint, wheel: { spokes: 10, spokeW: 0.045, rimR: 0.31, hub: 0xc4141f },
      axleF: 1.46, axleR: -1.42, trackF: 1.01, trackR: 1.05, rearWide: 1.2, arch: 0.08,
      skirtX: 0.96, skirtY: 0.34, noseZ: 2.46, splitW: 1.75, tailZ: -2.28, pipes: [-0.16, 0.16], pipeY: 0.58, plateY: 0.42
    });
  };

  /* Black luxury SUV: tall body, long roof with rails, mesh grille. */
  builders.obsidian = function (color, { rim, underglow, plate }) {
    const k = kit(color), { paint, glass, black, chrome, glow, tail, box, bar, both } = k;
    k.body.add(loft([
      [-2.3, 0.92, 0.56, 1.2, 1.25, 0.8], [-1.6, 1.02, 0.45, 1.22, 1.27, 0.84], [-0.4, 0.98, 0.42, 1.16, 1.2, 0.84],
      [0.9, 0.98, 0.42, 1.1, 1.15, 0.8], [1.7, 1.02, 0.43, 0.98, 1.03, 0.72], [2.25, 0.92, 0.46, 0.83, 0.87, 0.64], [2.4, 0.74, 0.52, 0.72, 0.75, 0.52]
    ], paint));
    k.body.add(cabin([
      [-2.2, 0.86, 1.2, 0.74, 1.62], [-1.6, 0.9, 1.2, 0.74, 1.87], [0.25, 0.9, 1.14, 0.74, 1.89], [1.15, 0.86, 1.1, 0.66, 1.2]
    ], glass));
    box(1.36, 0.08, 1.9, paint, 0, 1.89, -0.68);                /* roof panel */
    both(s => {
      bar([s * 0.62, 2.02, -1.55], [s * 0.62, 2.02, 0.15], 0.07, chrome);             /* roof rails */
      for (const z of [-1.5, 0.1]) box(0.06, 0.12, 0.08, chrome, s * 0.62, 1.96, z);
      for (const [z, w] of [[-1.35, 0.14], [-0.35, 0.1]]) bar([s * 0.89, 1.18, z], [s * 0.75, 1.86, z], w, black);  /* pillars */
      bar([s * 0.88, 1.13, 1.12], [s * 0.67, 1.87, 0.27], 0.09, paint);
      box(0.02, 0.62, 0.02, black, s * 1.0, 0.82, 0.45);        /* door seams */
      box(0.02, 0.62, 0.02, black, s * 1.0, 0.82, -0.55);
      for (const z of [0.0, -0.95]) box(0.04, 0.05, 0.22, chrome, s * 1.01, 1.02, z);
      box(0.24, 0.16, 0.24, paint, s * 1.12, 1.24, 0.85);
      box(0.2, 0.05, 0.09, black, s * 0.96, 1.18, 0.88);
      box(0.34, 0.12, 0.08, glow(0xeaf4ff), s * 0.6, 0.8, 2.32);
      box(0.16, 0.42, 0.07, tail, s * 0.82, 1.02, -2.33);
    });
    box(0.78, 0.3, 0.05, black, 0, 0.66, 2.41);                 /* mesh grille with chrome frame */
    for (let x = -0.3; x <= 0.31; x += 0.12) box(0.015, 0.28, 0.02, chrome, x, 0.66, 2.445);
    for (const y of [0.58, 0.66, 0.74]) box(0.76, 0.015, 0.02, chrome, 0, y, 2.445);
    box(0.84, 0.035, 0.03, chrome, 0, 0.825, 2.43);
    box(1.6, 0.2, 0.12, black, 0, 0.54, -2.3);                  /* rear bumper */
    box(0.8, 0.08, 0.3, black, 0, 1.74, -2.12);                 /* roof spoiler */
    return finish(k, {
      rim, underglow, plate, r: 0.47, archMat: black, wheel: { spokes: 5, spokeW: 0.11, rimR: 0.29 },
      axleF: 1.55, axleR: -1.5, trackF: 1.0, trackR: 1.0, arch: 0.08,
      skirtX: 0.96, skirtY: 0.46, noseZ: 2.4, splitW: 1.5, tailZ: -2.34, pipes: [-0.55, 0.55], pipeY: 0.5, plateY: 0.82
    });
  };

  /* Turquoise wide-body racer: rounded rear-engined coupe, bolted flares, tall rear wing. */
  builders.tidal = function (color, { rim, underglow, plate }) {
    const k = kit(color), { paint, glass, black, chrome, glow, tail, put, box, bar, both, disc } = k;
    k.body.add(loft([
      [-2.2, 0.82, 0.42, 0.72, 0.78, 0.6], [-1.75, 0.98, 0.30, 0.90, 0.97, 0.56], [-1.05, 0.98, 0.27, 0.94, 0.98, 0.64],
      [-0.2, 0.9, 0.27, 0.90, 0.95, 0.7], [0.75, 0.9, 0.27, 0.88, 0.92, 0.66], [1.5, 0.96, 0.28, 0.76, 0.75, 0.5],
      [2.05, 0.9, 0.29, 0.64, 0.64, 0.46], [2.32, 0.78, 0.31, 0.53, 0.54, 0.4]
    ], paint));
    k.body.add(cabin([
      [-1.65, 0.62, 0.95, 0.4, 1.02], [-0.85, 0.76, 0.93, 0.52, 1.36], [-0.2, 0.78, 0.92, 0.56, 1.47], [0.3, 0.78, 0.91, 0.54, 1.43], [0.9, 0.7, 0.9, 0.5, 0.96]
    ], glass));
    box(0.84, 0.05, 0.68, paint, 0, 1.46, -0.15);
    both(s => {
      bar([s * 0.73, 0.93, 0.86], [s * 0.5, 1.43, 0.3], 0.07, paint);                  /* windscreen pillars */
      bar([s * 0.77, 0.93, -0.35], [s * 0.56, 1.43, -0.35], 0.09, paint);
      /* headlamps stand proud on the front wings */
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.42, 22).rotateX(Math.PI / 2 - 0.35), paint), s * 0.64, 0.7, 1.83);
      disc(0.155, 0.04, black, s * 0.64, 0.775, 2.045).rotation.x = -0.35;
      disc(0.085, 0.04, glow(0xeaf4ff), s * 0.64, 0.782, 2.065).rotation.x = -0.35;
      /* bolt-on flares with visible fasteners */
      for (const [z, x] of [[1.42, 1.08], [-1.42, 1.13]]) for (let i = 0; i < 7; i++) {
        const a = 0.15 + i * 0.47;
        box(0.05, 0.035, 0.035, black, s * (x + 0.06), 0.42 + Math.sin(a) * 0.6, z + Math.cos(a) * 0.6);
      }
      bar([s * 0.95, 0.38, 2.12], [s * 1.08, 0.66, 1.9], 0.05, black);                 /* canards */
      box(0.34, 0.2, 0.06, black, s * 0.6, 0.42, 2.32);
      box(0.22, 0.11, 0.19, paint, s * 1.07, 1.03, 0.66);
      box(0.2, 0.04, 0.07, black, s * 0.9, 0.98, 0.68);
      box(0.03, 0.17, 0.8, black, s * 1.0, 0.5, 0.0);           /* side panel */
      box(0.035, 0.05, 0.62, chrome, s * 1.015, 0.5, 0.0);
    });
    box(0.5, 0.2, 0.06, black, 0, 0.42, 2.33);
    box(1.86, 0.09, 0.16, black, 0, 0.3, 2.3);
    box(1.6, 0.07, 0.05, tail, 0, 0.74, -2.22);
    box(1.6, 0.14, 0.1, black, 0, 0.58, -2.2);
    for (const x of [-0.55, -0.18, 0.18, 0.55]) box(0.04, 0.22, 0.34, black, x, 0.33, -2.15);
    /* the big two-level wing */
    box(1.92, 0.05, 0.4, paint, 0, 1.78, -2.12);
    box(1.7, 0.045, 0.3, paint, 0, 1.38, -2.0);
    both(s => {
      box(0.05, 0.3, 0.52, paint, s * 0.98, 1.72, -2.12);
      bar([s * 0.8, 0.93, -1.72], [s * 0.86, 1.72, -2.1], 0.11, paint);
      bar([s * 0.5, 0.97, -1.55], [s * 0.6, 1.36, -1.97], 0.035, black);
    });
    return finish(k, {
      rim, underglow, plate, archMat: paint, wheel: { spokes: 12, spokeW: 0.028, rimR: 0.31, nuts: 0xff6a1f },
      axleF: 1.42, axleR: -1.42, trackF: 1.06, trackR: 1.12, rearWide: 1.35, arch: 0.15,
      skirtX: 0.99, skirtY: 0.33, noseZ: 2.34, splitW: 2.05, tailZ: -2.22, pipes: [-0.3, 0.3], pipeY: 0.42, plateY: 0.6
    });
  };

  /* Grey electric sports car: smooth fastback, closed nose, glass roof, light strips. */
  builders.volt = function (color, { rim, underglow, plate }) {
    const k = kit(color), { paint, glass, black, chrome, glow, tail, box, bar, both } = k;
    k.body.add(loft([
      [-2.32, 0.8, 0.45, 0.86, 0.92, 0.66], [-1.8, 0.98, 0.31, 0.95, 1.01, 0.7], [-0.9, 0.97, 0.28, 0.93, 0.97, 0.74],
      [0.2, 0.95, 0.28, 0.87, 0.91, 0.74], [1.15, 0.97, 0.28, 0.82, 0.86, 0.66], [1.9, 0.95, 0.29, 0.7, 0.73, 0.6], [2.38, 0.74, 0.33, 0.56, 0.58, 0.5]
    ], paint));
    k.body.add(cabin([
      [-1.85, 0.72, 0.98, 0.5, 1.04], [-1.15, 0.84, 0.96, 0.6, 1.31], [-0.35, 0.86, 0.92, 0.64, 1.44], [0.35, 0.86, 0.89, 0.62, 1.39], [1.35, 0.76, 0.84, 0.54, 0.89]
    ], glass));
    both(s => {
      bar([s * 0.79, 0.88, 1.3], [s * 0.63, 1.38, 0.35], 0.055, paint);                /* roof arch */
      bar([s * 0.63, 1.39, 0.35], [s * 0.62, 1.4, -0.5], 0.055, chrome);
      bar([s * 0.62, 1.4, -0.5], [s * 0.76, 1.0, -1.8], 0.055, paint);
      bar([s * 0.85, 0.93, -0.15], [s * 0.64, 1.42, -0.15], 0.06, black);
      bar([s * 0.74, 0.625, 2.22], [s * 0.3, 0.6, 2.4], 0.035, glow(0xf4f8ff));        /* headlight blades */
      box(0.26, 0.22, 0.08, black, s * 0.68, 0.42, 2.3);        /* air curtains */
      box(0.22, 0.1, 0.19, paint, s * 1.08, 1.04, 0.8);
      box(0.2, 0.04, 0.07, black, s * 0.92, 0.99, 0.82);
      box(0.03, 0.035, 0.26, chrome, s * 0.985, 0.82, -0.1);    /* flush door handles */
      box(0.03, 0.035, 0.26, chrome, s * 0.985, 0.84, -0.95);
    });
    box(0.62, 0.03, 0.03, glow(0xf4f8ff), 0, 0.595, 2.42);      /* joined front light strip */
    box(1.0, 0.13, 0.07, black, 0, 0.39, 2.37);                 /* lower intake */
    box(1.56, 0.055, 0.05, tail, 0, 0.82, -2.33);               /* full-width tail light */
    box(1.5, 0.2, 0.1, black, 0, 0.46, -2.3);
    box(1.3, 0.035, 0.2, black, 0, 0.95, -2.24);                /* lip spoiler */
    return finish(k, {
      rim, underglow, plate, electric: true, archMat: black, wheel: { spokes: 7, spokeW: 0.085, rimR: 0.33, hub: 0x14161a },
      axleF: 1.5, axleR: -1.48, trackF: 0.99, trackR: 1.0, arch: 0.055,
      skirtX: 0.93, skirtY: 0.34, noseZ: 2.38, splitW: 1.5, tailZ: -2.34, pipes: [-0.45, 0.45], pipeY: 0.46, plateY: 0.66
    });
  };

  TR.premiumModels = builders;
})(typeof window !== 'undefined' ? window : globalThis);
