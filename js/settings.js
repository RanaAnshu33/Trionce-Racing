/* Every setting, its default, and how it turns into driving, graphics and input behaviour. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const slider = (key, label, def, hint) => ({ key, label, def, hint, type: 'slider' });
  const toggle = (key, label, def, hint) => ({ key, label, def, hint, type: 'toggle' });
  const select = (key, label, def, options, hint) => ({ key, label, def, options, hint, type: 'select' });
  const LEVELS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];

  const SCHEMA = {
    Steering: [
      toggle('assist', 'Steering assist', false, 'Nudges the car toward the road while you drive'),
      select('strength', 'Assist strength', 'medium', LEVELS),
      toggle('auto', 'Auto steering', false, 'Follows the chosen road when you are not steering'),
      select('mode', 'Steering mode', 'buttons', [['buttons', 'Buttons and wheel'], ['tilt', 'Tilt the phone'], ['keyboard', 'Keyboard only']], 'The keyboard works in every mode'),
      slider('sensitivity', 'Steering sensitivity', 50, 'How far the front wheels turn'),
      slider('smoothness', 'Steering smoothness', 20, 'Higher values soften sudden input')
    ],
    Handling: [
      slider('handling', 'Handling sensitivity', 50, 'How sharply the car turns at high speed'),
      slider('response', 'Car steering response', 50, 'How quickly the wheels react'),
      slider('accel', 'Acceleration response', 50, 'Throttle pickup and pull'),
      slider('brake', 'Brake sensitivity', 50, 'Braking force'),
      slider('drift', 'Drift control', 50, 'Higher values make slides shorter and calmer'),
      slider('traction', 'Traction control', 70, 'Limits wheelspin when accelerating in a turn'),
      toggle('abs', 'ABS', true, 'Off: wheels lock under hard braking and steering fades'),
      toggle('stability', 'Stability control', true, 'Off: the car slides in fast corners')
    ],
    Graphics: [
      select('preset', 'Quality preset', 'high', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['custom', 'Custom']]),
      select('shadows', 'Shadow quality', 'high', [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]),
      select('texture', 'Texture quality', 'high', LEVELS),
      select('reflection', 'Reflection quality', 'high', [['off', 'Off'], ['low', 'Low'], ['high', 'High']]),
      select('aa', 'Anti-aliasing', '4', [['0', 'Off'], ['2', '2x MSAA'], ['4', '4x MSAA']]),
      select('detail', 'Environment details', 'high', LEVELS),
      toggle('blur', 'Motion blur', true),
      select('fps', 'Frame rate limit', '60', [['30', '30 FPS'], ['60', '60 FPS'], ['90', '90 FPS']])
    ],
    Sound: [
      toggle('mute', 'Mute all', false),
      slider('master', 'Master volume', 80),
      slider('engine', 'Engine sound', 70),
      slider('music', 'Background music', 35),
      slider('tyre', 'Tyre sound', 70),
      slider('crash', 'Collision sound', 80),
      slider('ui', 'Interface sounds', 70)
    ],
    Gameplay: [
      select('difficulty', 'Difficulty', 'normal', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], 'Rival pace, obstacle count and crash penalty'),
      select('camera', 'Camera view', 'chase', [['first', 'First person'], ['third', 'Third person'], ['chase', 'Chase camera']], 'Press C while driving to switch'),
      slider('camsens', 'Camera sensitivity', 50, 'How fast the camera follows your turns'),
      select('nitro', 'Nitro control', 'hold', [['hold', 'Hold the button'], ['toggle', 'Tap on, tap off']]),
      select('gearbox', 'Transmission', 'auto', [['auto', 'Automatic'], ['manual', 'Manual']], 'Manual: E shifts up, Q shifts down'),
      select('traffic', 'Traffic density', 'medium', [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], 'Other cars on the open road')
    ]
  };
  const GROUP = { Steering: 'steering', Handling: 'handling', Graphics: 'graphics', Sound: 'sound', Gameplay: 'gameplay' };
  const PRESETS = {
    low: { shadows: 'off', texture: 'low', reflection: 'off', aa: '0', detail: 'low', blur: false },
    medium: { shadows: 'medium', texture: 'medium', reflection: 'low', aa: '2', detail: 'medium', blur: true },
    high: { shadows: 'high', texture: 'high', reflection: 'high', aa: '4', detail: 'high', blur: true },
    ultra: { shadows: 'ultra', texture: 'high', reflection: 'high', aa: '4', detail: 'high', blur: true }
  };

  function defaults() {
    const out = {};
    for (const [tab, list] of Object.entries(SCHEMA)) out[GROUP[tab]] = Object.fromEntries(list.map(i => [i.key, i.def]));
    out.graphics.res = 1.5;
    return out;
  }

  /* Fill gaps and drop anything invalid from saved data. */
  function clean(saved) {
    const out = defaults();
    for (const [tab, list] of Object.entries(SCHEMA)) for (const item of list) {
      const v = saved && saved[GROUP[tab]] && saved[GROUP[tab]][item.key];
      const ok = item.type === 'toggle' ? typeof v === 'boolean'
        : item.type === 'slider' ? Number.isFinite(v) && v >= 0 && v <= 100
          : item.options.some(o => o[0] === v);
      if (ok) out[GROUP[tab]][item.key] = v;
    }
    const res = saved && saved.graphics && saved.graphics.res;
    if (res > 0 && res <= 2) out.graphics.res = res;
    return out;
  }

  function applyPreset(graphics, name) {
    graphics.preset = name;
    if (PRESETS[name]) Object.assign(graphics, PRESETS[name], { res: { low: 0.75, medium: 1, high: 1.5, ultra: 2 }[name] });
  }

  /* Physics tuning for the player's car. */
  function tune(s) {
    const h = s.handling, n = k => h[k] / 100;
    return {
      lock: 0.6 + s.steering.sensitivity / 125,
      fade: 0.68 - 0.4 * n('handling'),
      rack: 3 + 8 * n('response'),
      accel: 0.75 + 0.5 * n('accel'),
      ramp: 2 + 20 * n('accel'),
      brake: 34 * (0.6 + 0.8 * n('brake')),
      driftGrip: 1.2 + 2.4 * n('drift'),
      driftYaw: 1.65 - 0.4 * n('drift'),
      tc: n('traction'),
      abs: h.abs,
      esc: h.stability,
      manual: s.gameplay.gearbox === 'manual'
    };
  }

  const difficulty = s => ({
    easy: { rivals: 0.95, hazards: 0.6, keep: 0.65, penalty: 75 },
    normal: { rivals: 1, hazards: 1, keep: 0.4, penalty: 150 },
    hard: { rivals: 1.07, hazards: 1.4, keep: 0.25, penalty: 250 }
  })[s.gameplay.difficulty];
  const traffic = s => ({ off: 0, low: 0.5, medium: 1, high: 1.8 })[s.gameplay.traffic];
  const gfx = g => ({
    shadow: { off: 0, low: 512, medium: 1024, high: 2048, ultra: 4096 }[g.shadows],
    tex: { low: 0.4, medium: 0.7, high: 1 }[g.texture],
    refl: { off: 0, low: 0.5, high: 1 }[g.reflection],
    detail: { low: 0.4, medium: 0.7, high: 1 }[g.detail],
    aa: Number(g.aa)
  });

  /* Turns raw controls into what the car receives: smoothing and nitro toggle. */
  function createShaper() {
    let steer = 0, nitroOn = false, was = false;
    return {
      reset() { steer = 0; nitroOn = false; was = false; },
      shape(raw, s, dt, tank = 1) {
        const tau = s.steering.smoothness / 100 * 0.3;
        steer = tau < 0.005 ? raw.steer : steer + (raw.steer - steer) * (1 - Math.exp(-dt / tau));
        if (Math.abs(steer) < 0.001) steer = 0;
        let nitro = raw.nitro;
        if (s.gameplay.nitro === 'toggle') {
          if (raw.nitro && !was) nitroOn = !nitroOn;
          was = raw.nitro;
          if (raw.brake || tank <= 0.02) nitroOn = false;
          nitro = nitroOn;
        }
        return { ...raw, steer, nitro };
      }
    };
  }

  /* Steering assist and auto steering combined with the driver's own input (all -1..1, + is right). */
  function aid(user, road, s) {
    const st = s.steering;
    if (st.auto && Math.abs(user) < 0.05) return road;
    if (!st.assist) return user;
    const k = { low: 0.2, medium: 0.4, high: 0.7 }[st.strength];
    return clamp(user + road * k * (user * road < 0 ? 0.6 : 1), -1, 1);
  }

  /* True when a new frame is due. Keeps the average rate correct on any display refresh. */
  function createLimiter() {
    let next = 0;
    return (now, fps) => {
      if (now < next - 1.5) return false;
      next = Math.max(next + 1000 / fps, now);
      return true;
    };
  }

  TR.settings = { SCHEMA, GROUP, defaults, clean, applyPreset, tune, difficulty, traffic, gfx, createShaper, aid, createLimiter };
  TR.gfx = gfx(defaults().graphics);
})(typeof window !== 'undefined' ? window : globalThis);
