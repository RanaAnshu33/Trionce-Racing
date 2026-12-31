/* The four selectable roads. Each has three routes, so every junction offers Left, Straight and Right
   inside the same kind of landscape. Kept apart from the original mixed road trip. */
(function (root) {
  const TR = root.TR = root.TR || {};

  TR.THEMES = {
    city:     { name: 'City Road', about: 'Wide lanes between tall buildings, traffic lights and city traffic' },
    tunnel:   { name: 'Tunnel Road', about: 'A long lit highway tunnel with wet, reflective asphalt' },
    desert:   { name: 'Desert Road', about: 'Open highway through sand and rocky mountains' },
    mountain: { name: 'Foggy Mountain Road', about: 'Narrow sharp turns above deep valleys in heavy fog' }
  };

  const looks = {
    city: { halfWidth: 12, hazard: 'traffic', top: 0x5a86c4, horizon: 0xd5dde6, fog: 0xb9c6d4, far: 330, hemi: 1.35, sun: 0xfff0da, sunI: 2.0, night: 0, ground: 0x63666c, verge: 0x8b8d91 },
    tunnel: { halfWidth: 10, hazard: 'traffic', top: 0x020203, horizon: 0x0b0906, fog: 0x171310, far: 230, hemi: 1.0, sun: 0xffc98a, sunI: 0.25, night: 1, ground: 0x0a0909, verge: 0x0e0d0c },
    desert: { halfWidth: 11, hazard: 'sand', top: 0x6f93bd, horizon: 0xe7d6bb, fog: 0xd2bd9c, far: 390, hemi: 1.15, sun: 0xffd9a8, sunI: 2.6, night: 0, ground: 0xc09564, verge: 0xa98259 },
    mountain: { halfWidth: 7, hazard: 'rock', top: 0x6c7480, horizon: 0xb4bbc2, fog: 0x9fa7ae, far: 175, near: 18, hemi: 1.6, sun: 0xd8e0ea, sunI: 0.9, night: 0.2, ground: 0x23262a, verge: 0x4a4436 }
  };

  /* name, goal, length, wiggle, cycles, rise, hill, hazards */
  const routes = {
    city: [['Downtown Avenue', 'Six lanes through the centre', 660, 0.22, 1, 0, 0, 6], ['Old Quarter', 'Curving streets and tight traffic', 620, 0.6, 2, 0, 0, 7], ['Skyline Boulevard', 'Long sweeping bends', 720, 0.4, 1, 6, 0, 5]],
    tunnel: [['Harbour Tunnel', 'Long and fast', 720, 0.2, 1, -10, 0, 6], ['Deep Bore', 'Bends far underground', 640, 0.5, 2, -16, 0, 7], ['River Crossing', 'Dips under the river', 660, 0.3, 2, 0, -7, 6]],
    desert: [['Red Rock Highway', 'Sweeping curves past the rocks', 680, 0.45, 2, 4, 3, 3], ['Dune Run', 'Rolling crests in the sand', 700, 0.2, 1, 0, 9, 5], ['Canyon Pass', 'Twisting canyon floor', 640, 0.65, 2, 10, 2, 3]],
    mountain: [['Cliff Edge', 'Sharp turns over the valley', 620, 0.8, 3, 8, 3, 3], ['Cloud Summit', 'Steep climb into the clouds', 660, 0.7, 3, 34, 2, 3], ['Valley Descent', 'Long drop with hairpins', 640, 0.85, 2, -28, 3, 3]]
  };

  for (const [theme, list] of Object.entries(routes)) list.forEach(([name, goal, length, wiggle, cycles, rise, hill, hazards], i) => {
    TR.ROADS[theme + (i + 1)] = { theme, name, goal, length, wiggle, cycles, rise, hill, hazards, ...looks[theme] };
  });
})(typeof window !== 'undefined' ? window : globalThis);
