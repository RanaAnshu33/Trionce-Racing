/* The player's profile on this device: a driver name and the saved progress. There is no sign-up
   or password. The storage keys are the ones earlier versions used, so saved progress carries over. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const PROFILES = 'trionce-users', CURRENT = 'trionce-session', DATA = 'trionce-data:';

  /* Wraps a Web Storage object; falls back to memory when storage is blocked. */
  function safeStore(get) {
    const memory = {};
    let real = null;
    try { real = get(); real.setItem('trionce-probe', '1'); real.removeItem('trionce-probe'); } catch (e) { real = null; }
    return {
      read(k) { try { const v = real ? real.getItem(k) : memory[k]; return v ? JSON.parse(v) : null; } catch (e) { return null; } },
      write(k, v) { const s = JSON.stringify(v); memory[k] = s; try { real && real.setItem(k, s); } catch (e) { /* full */ } }
    };
  }

  const random = n => Array.from(root.crypto && root.crypto.getRandomValues
    ? root.crypto.getRandomValues(new Uint8Array(n))
    : Array.from({ length: n }, () => Math.floor(Math.random() * 256)), b => b.toString(16).padStart(2, '0')).join('');

  TR.createProfile = function (local = safeStore(() => root.localStorage), tab = safeStore(() => root.sessionStorage)) {
    let current = null;
    const all = () => local.read(PROFILES) || {};
    return {
      get user() { return current; },
      /* carry on with the profile used last, else the one with the most points, else a new one */
      open() {
        const profiles = all(), last = local.read(CURRENT) || tab.read(CURRENT);
        const points = k => ((local.read(DATA + k) || {}).progress || {}).points || 0;
        let key = last && profiles[last.key] ? last.key : Object.keys(profiles).sort((x, y) => points(y) - points(x))[0];
        if (!key) {
          key = '~guest';
          profiles[key] = { username: 'Driver_' + random(3) };
          local.write(PROFILES, profiles);
        }
        local.write(CURRENT, { key });
        current = { key, username: profiles[key].username };
        return current;
      },
      /* a random key that identifies this profile to the optional leaderboard server */
      netKey() {
        const profiles = all(), p = current && profiles[current.key];
        if (!p) return null;
        if (!p.netKey) { p.netKey = 'k1' + random(16); local.write(PROFILES, profiles); }
        return p.netKey;
      },
      loadData() { return (current && local.read(DATA + current.key)) || null; },
      saveData(data) { if (current) local.write(DATA + current.key, data); }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
