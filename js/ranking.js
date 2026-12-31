/* The HUD score strip, results screen and leaderboard screen. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const $ = id => document.getElementById(id);
  const num = n => Math.round(n).toLocaleString('en-US');
  const dist = m => m < 1000 ? `${Math.floor(m)} m` : `${(m / 1000).toFixed(2)} km`;
  const set = (id, text) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const CUP = c => `<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="${c}" d="M10 4h20v10c0 7-4 11-8 12v6h6v4H12v-4h6v-6c-4-1-8-5-8-12z"/><path fill="none" stroke="${c}" stroke-width="3" d="M10 8H4c0 7 3 10 8 10M30 8h6c0 7-3 10-8 10"/></svg>`;
  const METAL = ['#ffc933', '#cdd6e2', '#d08a52'];

  function badge(name) {
    const b = el('span', 'tier', name);
    b.style.setProperty('--tier', TR.score.TIERS.find(t => t[0] === name)[2]);
    return b;
  }

  function pop(text, kind) {
    const p = el('div', 'pop ' + kind, text), box = $('popups');
    box.appendChild(p);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => p.remove(), 1200);
  }

  function hud(totals, rank, tierName) {
    set('h-distance', dist(totals.distance));
    set('h-distscore', `+${num(totals.distanceScore)} pts`);
    set('h-score', num(totals.total));
    set('h-coins', num(totals.coins));
    set('h-passes', num(totals.overtakes));
    set('h-rank', rank ? '#' + rank : '-');
    set('h-tier', tierName);
  }

  function results(d) {
    const t = d.totals;
    const wrecked = d.reason === 'wreck', finished = d.reason === 'finish';
    set('banner', finished ? 'FINISH' : wrecked ? 'CRASHED' : 'RUN ENDED');
    $('banner').classList.toggle('wrecked', !finished);
    $('finish').querySelector('.trophy').classList.toggle('hidden', !finished);
    set('completed', finished ? (d.mode === 'road' ? 'TRIP COMPLETED!' : 'RACE COMPLETED!') : wrecked ? 'Your car is wrecked' : 'Score saved');
    $('newbest').classList.toggle('hidden', !d.newBest);
    set('r-final', num(t.total));
    set('r-rank', d.rank ? '#' + d.rank : '-');
    $('r-tier').replaceChildren(badge(d.tier));
    const rows = [
      ['Distance', dist(t.distance), num(t.distanceScore)],
      ['Overtakes', `${t.overtakes} (${d.counts.close} close, ${d.counts.perfect} perfect)`, num(t.overtakeScore)],
      ['Bonus', 'combos, roads, finish' + (d.penalty ? ', minus crashes' : ''), num(t.bonusScore)],
      ['Coins', `${num(t.coins)} saved to your wallet`, '\u2013']
    ];
    $('breakdown').replaceChildren(...rows.map(([name, detail, points]) => {
      const tr = el('tr'); tr.append(el('th', '', name), el('td', '', detail), el('td', 'pts', points)); return tr;
    }));
    set('finishmsg', d.message);
    $('btn-continue').classList.toggle('hidden', !(finished && d.mode === 'road'));
    const box = $('confetti');
    box.innerHTML = '';
    if (finished || d.newBest) for (let i = 0; i < 90; i++) {
      const s = el('i');
      s.style.cssText = `left:${Math.random() * 100}%;background:hsl(${Math.random() * 360},90%,60%);animation-delay:${Math.random() * 2}s;animation-duration:${2.2 + Math.random() * 2}s`;
      box.appendChild(s);
    }
    $('finish').scrollTop = 0;
  }

  /* rows === null means "still loading" */
  function board({ period, rows, me, source, points }) {
    for (const b of $('board-tabs').children) b.setAttribute('aria-selected', String(b.dataset.period === period));
    set('board-source', source);
    const tier = TR.score.tier(points);
    $('board-me').replaceChildren(badge(tier.name), el('span', '', `${num(points)} total points` + (tier.next ? `, ${num(tier.next.at - points)} to ${tier.next.name}` : ', top level')));
    const podium = $('podium'), body = $('board-rows');
    podium.replaceChildren(); body.replaceChildren();
    const mine = r => me && r.user.toLowerCase() === me.toLowerCase();
    $('board-empty').classList.toggle('hidden', !!(rows && rows.length));
    set('board-empty', rows ? 'No scores for this period yet. Finish a run to take first place.' : 'Loading\u2026');
    $('board-table').classList.toggle('hidden', !(rows && rows.length));
    if (!rows) return;
    rows.slice(0, 3).forEach((r, i) => {
      const card = el('div', `place p${i + 1}` + (mine(r) ? ' me' : ''));
      card.innerHTML = CUP(METAL[i]);
      card.append(el('b', '', ['1st', '2nd', '3rd'][i]), el('span', 'who', r.user), el('strong', '', num(r.score)));
      podium.appendChild(card);
    });
    const shown = rows.slice(0, 50), self = rows.find(mine);
    if (self && !shown.includes(self)) shown.push(self);
    for (const r of shown) {
      const tr = el('tr', mine(r) ? 'me' : ''), who = el('td', 'who');
      who.append(el('span', '', r.user), badge(r.tier));
      tr.append(el('td', 'rank', r.rank), who, el('td', '', num(r.score)), el('td', '', num(r.coins)), el('td', '', dist(r.distance)));
      body.appendChild(tr);
    }
  }

  TR.rankUI = { num, dist, hud, pop, results, board, badge };
})(typeof window !== 'undefined' ? window : globalThis);
