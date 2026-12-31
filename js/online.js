/* Talks to the optional Trionce server. Without one, everything stays on this device. */
(function (root) {
  const TR = root.TR = root.TR || {};
  TR.createOnline = function () {
    let token = null;
    const web = root.location && /^https?:$/.test(root.location.protocol);
    async function call(method, path, body) {
      const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000) });
      const data = await res.json();
      if (!res.ok) throw Object.assign(new Error(data.error || 'Server error'), { status: res.status });
      return data;
    }
    return {
      get connected() { return !!token; },
      get token() { return token; },
      resume(saved) { token = web ? saved || null : null; },
      /* returns a message for the player, or '' */
      async join(name, key) {
        token = null;
        if (!web) return '';
        try { await call('GET', '/api/health'); } catch (e) { return ''; }
        try { token = (await call('POST', '/api/session', { name, key })).token; return ''; }
        catch (e) { return 'Online leaderboard: ' + e.message; }
      },
      async start() {
        if (!token) return null;
        try { return (await call('POST', '/api/run/start', { token })).runId; }
        catch (e) { if (e.status === 401) token = null; return null; }
      },
      async finish(runId, stats) {
        if (!token || !runId) return null;
        try { return await call('POST', '/api/run/finish', { token, runId, stats }); }
        catch (e) { return { error: e.message }; }
      },
      async board(period) {
        if (!token) return null;
        try { return (await call('GET', '/api/leaderboard?period=' + period)).rows; }
        catch (e) { return null; }
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
