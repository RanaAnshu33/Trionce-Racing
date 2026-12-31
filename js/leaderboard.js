/* Daily, weekly and all-time rankings by total points earned. Used by the game and the server. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const DAY = 86400000;
  const blank = () => ({ totals: {}, recent: [], seen: [] });
  const startOfDay = t => new Date(t).setHours(0, 0, 0, 0);
  const startOfWeek = t => { const d = new Date(startOfDay(t)); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };

  /* entry: { id, user, score, coins, distance } */
  function submit(board, entry, now = Date.now()) {
    if (board.seen.includes(entry.id)) return false;
    board.seen.push(entry.id);
    if (board.seen.length > 2000) board.seen.shift();
    const key = entry.user.toLowerCase();
    const t = Object.prototype.hasOwnProperty.call(board.totals, key) ? board.totals[key]
      : (board.totals[key] = { user: entry.user, score: 0, coins: 0, distance: 0, at: now });
    t.score += entry.score; t.coins += entry.coins; t.distance += entry.distance; t.at = now;
    board.recent.push({ ...entry, at: now });
    board.recent = board.recent.filter(e => now - e.at < 8 * DAY);
    return true;
  }

  function table(board, period, now = Date.now()) {
    let rows;
    if (period === 'all') rows = Object.values(board.totals).map(t => ({ ...t }));
    else {
      const since = period === 'daily' ? startOfDay(now) : startOfWeek(now), sum = new Map();
      for (const e of board.recent) {
        if (e.at < since) continue;
        const key = e.user.toLowerCase(), t = sum.get(key) || { user: e.user, score: 0, coins: 0, distance: 0, at: 0 };
        t.score += e.score; t.coins += e.coins; t.distance += e.distance; t.at = e.at;
        sum.set(key, t);
      }
      rows = [...sum.values()];
    }
    rows.sort((a, b) => b.score - a.score || a.at - b.at);
    return rows.map((r, i) => {
      const life = board.totals[r.user.toLowerCase()];
      return { rank: i + 1, user: r.user, score: r.score, coins: r.coins, distance: r.distance, tier: TR.score.tier(life ? life.score : r.score).name };
    });
  }

  TR.board = { blank, submit, table, startOfWeek };
})(typeof window !== 'undefined' ? window : globalThis);
