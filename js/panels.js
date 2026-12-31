/* The settings dashboard. */
(function (root) {
  const TR = root.TR = root.TR || {};
  const $ = id => document.getElementById(id);

  TR.createSettingsPanel = function ({ onApply, onClose, note }) {
    const S = TR.settings, tabs = Object.keys(S.SCHEMA);
    let draft, saved, tab = tabs[0];

    const el = (tag, props = {}, ...kids) => {
      const node = Object.assign(document.createElement(tag), props);
      node.append(...kids);
      return node;
    };
    const dirty = () => { $('set-status').textContent = JSON.stringify(draft) === saved ? '' : 'Unsaved changes'; };

    function control(group, item) {
      const values = draft[group], id = `set-${group}-${item.key}`;
      let input, output = '';
      const set = v => {
        if (group === 'graphics' && item.key === 'preset') { S.applyPreset(values, v); render(); }
        else {
          values[item.key] = v;
          if (group === 'graphics' && !['fps', 'preset'].includes(item.key) && values.preset !== 'custom') {
            values.preset = 'custom';
            const p = $('set-graphics-preset');
            if (p) p.value = 'custom';
          }
        }
        dirty();
      };
      if (item.type === 'toggle') {
        input = el('input', { type: 'checkbox', id, className: 'switch', checked: values[item.key] });
        input.addEventListener('change', () => set(input.checked));
      } else if (item.type === 'slider') {
        input = el('input', { type: 'range', id, min: 0, max: 100, step: 1, value: values[item.key] });
        output = el('output', { textContent: values[item.key] + '%' });
        input.addEventListener('input', () => { output.textContent = input.value + '%'; set(Number(input.value)); });
      } else {
        input = el('select', { id }, ...item.options.map(([v, label]) => el('option', { value: v, textContent: label })));
        input.value = values[item.key];
        input.addEventListener('change', () => set(input.value));
      }
      const label = el('label', { htmlFor: id }, el('b', { textContent: item.label }), el('small', { textContent: item.hint || '' }));
      return el('div', { className: 'setting ' + item.type }, label, input, output);
    }

    function render() {
      const list = $('set-body'), top = list.scrollTop;
      list.innerHTML = '';
      list.append(...S.SCHEMA[tab].map(item => control(S.GROUP[tab], item)));
      const text = note(tab);
      if (text) list.append(el('p', { className: 'setnote', textContent: text }));
      list.scrollTop = top;
      [...$('set-tabs').children].forEach(b => b.setAttribute('aria-selected', b.textContent === tab));
    }

    $('set-tabs').append(...tabs.map(name => {
      const b = el('button', { type: 'button', textContent: name });
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => { tab = name; render(); $('set-body').scrollTop = 0; });
      return b;
    }));
    $('set-apply').addEventListener('click', () => {
      saved = JSON.stringify(draft);
      onApply(JSON.parse(saved));
      render();
      $('set-status').textContent = 'Applied and saved';
    });
    $('set-reset').addEventListener('click', () => {
      draft = S.defaults(); render(); dirty();
      if ($('set-status').textContent) $('set-status').textContent = 'Defaults loaded. Press Apply to use them.';
    });
    $('set-back').addEventListener('click', onClose);

    return {
      open(current) {
        saved = JSON.stringify(current); draft = JSON.parse(saved);
        render(); $('set-status').textContent = '';
      }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
