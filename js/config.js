/* Game data: cars, tracks, themes. */
(function (root) {
  const TR = root.TR = root.TR || {};

  TR.CARS = [
    { id: 'nebula',  name: 'Nebula X',  style: 'hyper',  color: 0xeef1f7, accent: 0xff2bb8, ring: 0x2aa8ff, top: 76, accel: 23, handling: 2.10, about: 'White and blue hypercar with pink neon' },
    { id: 'blaze',   name: 'Blaze 93',  style: 'muscle', color: 0xff6a00, accent: 0x111114, ring: 0, top: 70, accel: 28, handling: 1.72, about: 'Orange muscle car with racing stripes' },
    { id: 'rosso',   name: 'Rosso GT',  style: 'gt',     color: 0xd90d14, accent: 0x111114, ring: 0, top: 69, accel: 22, handling: 2.05, about: 'Balanced red supercar' },
    { id: 'viper',   name: 'Venom R',   style: 'wedge',  color: 0x39d353, accent: 0x111114, ring: 0x39ff88, top: 67, accel: 25, handling: 2.35, about: 'Light and sharp in the corners' },
    { id: 'azure',   name: 'Azure RS',  style: 'gt',     color: 0x1456d9, accent: 0xf2f3f5, ring: 0, top: 65, accel: 26, handling: 2.20, about: 'Quick off the line' },
    { id: 'phantom', name: 'Phantom V', style: 'wedge',  color: 0x1b1c24, accent: 0x8a2bff, ring: 0xa64bff, top: 74, accel: 19, handling: 1.85, about: 'High top speed, heavy steering' },

    /* Premium cars. Each has its own model (premiumCars.js), photo, engine voice and handling traits:
       brake, grip, rack (steering speed) and drift are multipliers on the standard physics,
       mass matters in car-to-car contact and susp is how much the body leans and dips. */
    { id: 'crimson', name: 'Crimson Apex', kind: 'Red premium sports car', premium: true, style: 'crimson', photo: 'assets/cars/crimson.jpg',
      color: 0xa30d18, accent: 0x0c0c0f, ring: 0, rim: 0x17181c, top: 78, accel: 27, handling: 2.25,
      brake: 1.22, grip: 1.15, rack: 1.2, drift: 0.95, mass: 0.95, susp: 0.55, engine: 'hybrid',
      about: 'Fastest of the fleet, with hard brakes and planted grip' },
    { id: 'obsidian', name: 'Obsidian Summit', kind: 'Black luxury SUV', premium: true, style: 'obsidian', photo: 'assets/cars/obsidian.jpg',
      color: 0x16171b, accent: 0x4a4d55, ring: 0, rim: 0xb9bec7, top: 63, accel: 19, handling: 1.75,
      brake: 0.85, grip: 0.92, rack: 0.78, drift: 0.85, mass: 1.6, susp: 1.7, engine: 'v8',
      about: 'Heavy and steady: shoves other cars aside, needs room to stop' },
    { id: 'tidal', name: 'Tidal Wide-R', kind: 'Turquoise wide-body racer', premium: true, style: 'tidal', photo: 'assets/cars/tidal.jpg', fit: 'cover',
      color: 0x52d9cc, accent: 0x0d0f12, ring: 0, rim: 0x141519, top: 72, accel: 25, handling: 2.38,
      brake: 1.1, grip: 0.96, rack: 1.1, drift: 1.25, mass: 1.0, susp: 0.7, engine: 'flat6',
      about: 'Sharpest turn-in and the easiest to drift' },
    { id: 'volt', name: 'Graphite Volt', kind: 'Grey electric sports car', premium: true, style: 'volt', photo: 'assets/cars/volt.jpg',
      color: 0x5d6168, accent: 0x101216, ring: 0, rim: 0xc9ced6, top: 70, accel: 29, handling: 1.95,
      brake: 1.0, grip: 1.05, rack: 0.95, drift: 0.9, mass: 1.25, susp: 1.0, engine: 'electric',
      about: 'Instant electric pull off the line, smooth and quiet' }
  ];
  TR.PAINTS = [0xd90d14, 0x1456d9, 0xf5b400, 0x17181d, 0xf2f3f5, 0x16a34a, 0x7c3aed, 0xff6a00];
  TR.RIMS = [0x2a2c31, 0xc9ced6, 0xd4a017, 0xd90d14];

  /* Open-road destinations. wiggle/cycles shape the bends, rise/hill the elevation. */
  TR.ROADS = {
    mist:    { name: 'Misty Pass', goal: 'Wet road, rolling descent', length: 620, halfWidth: 8, wiggle: 0.5, cycles: 2, rise: -16, hill: 5, hazard: 'rock', hazards: 2,
               top: 0x52606f, horizon: 0x9aabbd, fog: 0x8797a9, far: 300, hemi: 1.5, sun: 0xcfdcf0, sunI: 1.2, night: 0.15, ground: 0x262f30, verge: 0x6d5c33 },
    neon:    { name: 'Neon City', goal: 'Weave through traffic', length: 640, halfWidth: 10, wiggle: 0.28, cycles: 2, rise: 0, hill: 0, hazard: 'traffic', hazards: 6,
               top: 0x07051a, horizon: 0x55207a, fog: 0x1d1238, far: 340, hemi: 0.8, sun: 0x8f9dff, sunI: 0.7, night: 1, ground: 0x111119, verge: 0x191927 },
    peak:    { name: 'Danger Peak', goal: 'Hairpins and fallen rocks', length: 660, halfWidth: 8, wiggle: 0.75, cycles: 3, rise: 30, hill: 4, hazard: 'rock', hazards: 7,
               top: 0x25508f, horizon: 0xc3d3e2, fog: 0xaebfd0, far: 340, hemi: 1.0, sun: 0xffe2b0, sunI: 2.6, night: 0, ground: 0x5d5750, verge: 0x6f6456 },
    forest:  { name: 'Emerald Forest', goal: 'Dodge the fallen logs', length: 620, halfWidth: 9, wiggle: 0.45, cycles: 2, rise: 6, hill: 3, hazard: 'log', hazards: 5,
               top: 0x2f7fd6, horizon: 0xd6f0d8, fog: 0xa8cdb4, far: 320, hemi: 1.1, sun: 0xfff0c4, sunI: 2.4, night: 0, ground: 0x2f5a26, verge: 0x4c7a2c },
    desert:  { name: 'Mirage Desert', goal: 'Stay out of the sand drifts', length: 640, halfWidth: 10, wiggle: 0.35, cycles: 2, rise: 0, hill: 6, hazard: 'sand', hazards: 7,
               top: 0x3b78c4, horizon: 0xffd9a0, fog: 0xeac08a, far: 360, hemi: 1.0, sun: 0xffc87a, sunI: 3.0, night: 0, ground: 0xb8814a, verge: 0xc99a62 },
    highway: { name: 'Midnight Highway', goal: 'Flat out through night traffic', length: 700, halfWidth: 11, wiggle: 0.18, cycles: 1, rise: 0, hill: 2, hazard: 'traffic', hazards: 8,
               top: 0x02040d, horizon: 0x14315f, fog: 0x0a1430, far: 340, hemi: 0.75, sun: 0x9bb8ff, sunI: 0.7, night: 1, ground: 0x0b0f18, verge: 0x141a26 }
  };

  /* Control points are [x, z] in metres. Every lap starts at the first point, heading +z. */
  TR.ENVIRONMENTS = {
    city: {
      name: 'Modern City', halfWidth: 11,
      points: [[0,0],[0,180],[0,360],[-60,500],[-220,560],[-390,500],[-430,330],[-520,170],[-540,-60],[-430,-240],[-230,-280],[-50,-190]],
      sky: ['#2f74d0', '#86b8ee', '#dcecfb'], fog: 0xc4dcf4, ground: 0x6d737a, sun: 0xfff1d6, sunI: 2.6, hemiI: 0.9, night: false
    },
    mountain: {
      name: 'Mountain Road', halfWidth: 10,
      points: [[0,0],[0,170],[40,330],[-50,470],[-230,480],[-300,360],[-460,330],[-570,190],[-480,40],[-560,-130],[-430,-270],[-240,-220],[-70,-200]],
      sky: ['#1f5fb8', '#79aee6', '#e8eef2'], fog: 0xbfd2e2, ground: 0x4f6b35, sun: 0xffe7bd, sunI: 2.8, hemiI: 0.8, night: false
    },
    highway: {
      name: 'Highway', halfWidth: 13,
      points: [[0,0],[0,300],[0,600],[-90,780],[-300,820],[-470,720],[-520,500],[-520,200],[-520,-100],[-430,-300],[-250,-370],[-70,-280]],
      sky: ['#3b6fb5', '#f0b77a', '#ffe2b8'], fog: 0xf1cfa8, ground: 0x8a7a52, sun: 0xffc27a, sunI: 2.9, hemiI: 0.75, night: false
    },
    night: {
      name: 'Night City', halfWidth: 11,
      points: [[0,0],[0,200],[0,380],[80,500],[250,520],[370,420],[350,260],[460,130],[470,-90],[360,-240],[170,-270],[40,-170]],
      sky: ['#02030a', '#0b1030', '#3a1f5c'], fog: 0x120f2e, ground: 0x12131c, sun: 0x8fa8ff, sunI: 0.7, hemiI: 0.55, night: true
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
