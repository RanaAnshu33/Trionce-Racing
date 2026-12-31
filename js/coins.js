/* The spinning, glowing coins drawn on the road. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const MAX = 160;

  TR.CoinView = class {
    constructor(scene) {
      this.scene = scene; this.dummy = new THREE.Object3D();
      const metal = (color, emissive) => new THREE.MeshStandardMaterial({ color, emissive, metalness: 0.85, roughness: 0.25 });
      const mesh = (geometry, material) => {
        const m = new THREE.InstancedMesh(geometry, material, MAX);
        m.count = 0; m.frustumCulled = false; scene.add(m); return m;
      };
      const disc = r => new THREE.CylinderGeometry(r, r, 0.12, 20).rotateX(Math.PI / 2);
      this.coin = mesh(disc(0.55), metal(0xffd23a, 0x8a5a00));
      this.gold = mesh(disc(0.75), metal(0xffa514, 0xb35a00));
      this.halo = mesh(new THREE.TorusGeometry(1.05, 0.07, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
      this.pos = new Float32Array(MAX * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      this.glow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb000, size: 2.2, map: TR.glowTexture(), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.glow.frustumCulled = false; scene.add(this.glow);
    }

    /* coins: the visible ones, each with a world position in `pos` */
    update(coins, t) {
      const o = this.dummy, count = { coin: 0, gold: 0, halo: 0 };
      let n = 0;
      const place = (name, c, y, spin) => {
        o.position.set(c.pos.x, y, c.pos.z); o.rotation.set(0, spin, 0); o.updateMatrix();
        this[name].setMatrixAt(count[name]++, o.matrix);
      };
      for (const c of coins) {
        if (n >= MAX) break;
        const y = c.pos.y + 1 + Math.sin(t * 3 + c.s * 0.3) * 0.12, spin = t * 3.5 + c.s * 0.2;
        if (c.gold) { place('gold', c, y, spin); place('halo', c, y, -spin * 0.6); } else place('coin', c, y, spin);
        this.pos.set([c.pos.x, y, c.pos.z], n++ * 3);
      }
      for (const name of ['coin', 'gold', 'halo']) { this[name].count = count[name]; this[name].instanceMatrix.needsUpdate = true; }
      this.glow.geometry.setDrawRange(0, n);
      this.glow.geometry.attributes.position.needsUpdate = true;
    }

    dispose() {
      for (const m of [this.coin, this.gold, this.halo, this.glow]) {
        this.scene.remove(m); m.geometry.dispose(); m.material.dispose();
        if (m.isInstancedMesh) m.dispose();
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
