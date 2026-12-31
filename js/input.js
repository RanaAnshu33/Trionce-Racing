/* Keyboard, on-screen buttons, draggable steering wheel and phone tilt. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const KEYS = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'nitro'
  };

  TR.createInput = function ({ onPause, isDriving, onAction }) {
    const keys = new Set(), touch = {};
    let wheelSteer = 0, wheelId = null, mode = 'buttons', tilt = 0, tiltSeen = false;
    const wheel = document.getElementById('wheel');

    addEventListener('keydown', e => {
      if (e.code === 'Escape') { if (!e.repeat) onPause(); return; }
      if (!isDriving()) return;
      const action = { KeyE: 'up', KeyQ: 'down', KeyC: 'camera' }[e.code];
      if (action && !e.repeat) onAction(action);
      if (!KEYS[e.code]) return;
      e.preventDefault();
      keys.add(e.code);
    });
    addEventListener('keyup', e => keys.delete(e.code));

    document.querySelectorAll('[data-control]').forEach(el => {
      const name = el.dataset.control, ids = new Set();
      const set = () => { touch[name] = ids.size > 0; el.classList.toggle('held', ids.size > 0); };
      el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); ids.add(e.pointerId); set(); });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        el.addEventListener(type, e => { ids.delete(e.pointerId); set(); });
      }
      el.addEventListener('contextmenu', e => e.preventDefault());
    });

    const turn = e => {
      const r = wheel.getBoundingClientRect();
      wheelSteer = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width * 0.38)));
    };
    wheel.addEventListener('pointerdown', e => { e.preventDefault(); wheelId = e.pointerId; wheel.setPointerCapture(e.pointerId); turn(e); });
    wheel.addEventListener('pointermove', e => { if (e.pointerId === wheelId) turn(e); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      wheel.addEventListener(type, () => { wheelId = null; wheelSteer = 0; });
    }

    addEventListener('deviceorientation', e => {
      if (e.gamma == null && e.beta == null) return;
      tiltSeen = true;
      const angle = (screen.orientation && screen.orientation.angle) || root.orientation || 0;
      const degrees = angle === 90 ? e.beta : angle === 270 || angle === -90 ? -e.beta : e.gamma;
      tilt = Math.abs(degrees) < 3 ? 0 : Math.max(-1, Math.min(1, degrees / 28));
    });

    const reset = () => { keys.clear(); for (const k in touch) touch[k] = false; wheelSteer = 0; };
    addEventListener('blur', reset);

    return {
      reset,
      setMode(m) { mode = m; reset(); },
      get tiltSeen() { return tiltSeen; },
      /* iPhones only deliver tilt data after the player agrees, asked from a tap */
      requestTilt() {
        const D = root.DeviceOrientationEvent;
        if (D && D.requestPermission) D.requestPermission().catch(() => { /* declined */ });
      },
      read() {
        const on = n => touch[n] || [...keys].some(k => KEYS[k] === n);
        const digital = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
        const steer = digital || (mode === 'tilt' ? tilt : mode === 'buttons' ? wheelSteer : 0);
        wheel.style.transform = `rotate(${steer * 80}deg)`;
        return { steer, throttle: on('gas'), brake: on('brake'), nitro: on('nitro') };
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
