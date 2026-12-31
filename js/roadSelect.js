/* The Road Selection screen. Each preview is a real 3D render of that road. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const MIXED = { name: 'Mixed Road Trip', about: 'The original trip: every junction leads to a different landscape' };

  TR.createRoadSelect = function ({ renderer, camera, after, choose, select, race }) {
    const $ = id => document.getElementById(id);
    const cards = {}, done = {};
    let picked = '', busy = false;

    for (const [id, info] of Object.entries({ ...TR.THEMES, '': MIXED })) {
      const card = document.createElement('button');
      card.className = 'road-option' + (id ? '' : ' mixed');
      card.setAttribute('role', 'radio');
      card.dataset.road = id;
      if (id) { const shot = document.createElement('canvas'); shot.width = 320; shot.height = 180; card.appendChild(shot); }
      const name = document.createElement('b'); name.textContent = info.name; card.appendChild(name);
      card.addEventListener('click', () => { TR.audio.beep(600, 0.06, 'triangle'); pick(id); });
      $('roadlist').appendChild(card);
      cards[id] = card;
    }

    function pick(id) {
      picked = id;
      for (const [key, card] of Object.entries(cards)) {
        card.classList.toggle('selected', key === id);
        card.setAttribute('aria-checked', String(key === id));
      }
      $('roadabout').textContent = (TR.THEMES[id] || MIXED).about;
    }

    /* build the road's real environment off screen, take one picture of it, then free it */
    function snapshot(id) {
      const scene = new THREE.Scene(), road = new TR.OpenRoad(TR.CARS[0], { seed: 4, theme: id });
      const at = road.current.at(150), eye = road.current.at(139, 2), aim = road.current.at(185);
      Object.assign(road.car, { x: at.x, y: at.y, z: at.z, h: at.h, s: 150 });
      const world = new TR.OpenWorld(scene, renderer, road);
      world.update(road.car, 0, 0, true);
      renderer.setPixelRatio(1); renderer.setSize(640, 360, false);
      const fov = camera.fov, aspect = camera.aspect;
      camera.fov = 68; camera.aspect = 16 / 9; camera.updateProjectionMatrix();
      camera.position.set(eye.x, eye.y + 4.2, eye.z);
      camera.lookAt(aim.x, aim.y + 2.2, aim.z);
      renderer.render(scene, camera);
      const shot = cards[id].firstChild;
      shot.getContext('2d').drawImage(renderer.domElement, 0, 0, shot.width, shot.height);
      camera.fov = fov; camera.aspect = aspect;
      world.dispose();
    }

    /* one preview per turn, so the screen stays responsive */
    function renderNext() {
      const id = Object.keys(TR.THEMES).find(key => !done[key]);
      if (!id || $('roads').classList.contains('hidden')) { busy = false; return; }
      done[id] = true;
      try { snapshot(id); } catch (e) { console.warn('No preview for ' + id, e); }
      after();                      /* restore the renderer's normal size */
      setTimeout(renderNext, 60);
    }

    $('road-select').addEventListener('click', () => { TR.audio.beep(520, 0.06, 'triangle'); choose(picked); select(); });
    $('road-race').addEventListener('click', () => { TR.audio.init(); choose(picked); race(); });

    return {
      open(current) {
        pick(TR.THEMES[current] ? current : 'city');
        if (current === '') pick('');
        if (!busy) { busy = true; setTimeout(renderNext, 80); }
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
