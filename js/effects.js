/* Particles and post-processing (bloom + radial motion blur). */
(function (root) {
  const TR = root.TR = root.TR || {};

  TR.Particles = class {
    constructor(scene, { max, size, additive }) {
      this.max = max; this.next = 0;
      this.data = Array.from({ length: max }, () => ({ life: 0 }));
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 4);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
      this.points = new THREE.Points(geo, new THREE.PointsMaterial({
        size, map: TR.glowTexture(), vertexColors: true, transparent: true, depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
      }));
      this.points.frustumCulled = false;
      this.tmp = new THREE.Color();
      scene.add(this.points);
    }

    emit(x, y, z, vx, vy, vz, color, life, alpha = 1, gravity = 0) {
      this.tmp.setHex(color);
      const i = this.next;
      this.next = (i + 1) % this.max;
      this.data[i] = { x, y, z, vx, vy, vz, life, total: life, alpha, gravity, r: this.tmp.r, g: this.tmp.g, b: this.tmp.b };
    }

    update(dt) {
      for (let i = 0; i < this.max; i++) {
        const p = this.data[i];
        if (p.life <= 0) { this.col[i * 4 + 3] = 0; continue; }
        p.life -= dt;
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
        this.col[i * 4] = p.r; this.col[i * 4 + 1] = p.g; this.col[i * 4 + 2] = p.b;
        this.col[i * 4 + 3] = Math.max(0, p.life / p.total) * p.alpha;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }

    clear() { this.data.forEach(p => { p.life = 0; }); }
  };

  const BlurShader = {
    uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
      void main(){
        vec2 dir = vUv - vec2(0.5, 0.55);
        float k = amount * smoothstep(0.18, 0.65, length(dir));
        vec4 sum = vec4(0.0);
        for (int i = 0; i < 8; i++) sum += texture2D(tDiffuse, vUv - dir * k * float(i) / 8.0);
        gl_FragColor = sum / 8.0;
      }`
  };

  TR.createPipeline = function (renderer, scene, camera) {
    const A = TR.addons;
    const composer = new A.EffectComposer(renderer);
    composer.addPass(new A.RenderPass(scene, camera));
    const bloom = new A.UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.45, 0.92);
    const blur = new A.ShaderPass(BlurShader);
    composer.addPass(bloom);
    composer.addPass(blur);
    composer.addPass(new A.OutputPass());
    return {
      resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
      setQuality(samples, glow) {
        bloom.enabled = glow;
        for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
          if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); }
        }
      },
      setNight(n) { bloom.strength = n ? 0.75 : 0.28; bloom.threshold = n ? 0.7 : 0.95; },
      render(speedBlur) {
        blur.uniforms.amount.value = speedBlur;
        blur.enabled = speedBlur > 0.001;
        composer.render();
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
