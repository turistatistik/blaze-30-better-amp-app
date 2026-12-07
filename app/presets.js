// Presets kept in this browser (localStorage), not in the amp: loading one re-sends every value
// with commands already known to work, so nothing stored on the amp can be overwritten.

const STORE = 'blaze30.presets';

// Sent in this order. modType goes before its Rate/Feedback/Depth, because those belong to the
// selected modulation. Master volume, tuner and drums are left out on purpose: a preset is a sound.
export const PRESET_KEYS = [
  'ampType', 'gain', 'ampLevel',
  'eq1', 'eq2', 'eq3', 'eq4', 'eq5', 'eq6', 'eq7',
  'gateThreshold', 'gateTime',
  'modType', 'modRate', 'modRes', 'modDepth',
  'delayLevel', 'delayFeedback', 'delayTime', 'effectLevel',
  'reverbType', 'reverbLevel', 'reverbTone', 'reverbTime', 'reverbMix',
];

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(list) ? list.filter((p) => p && typeof p.name === 'string' && p.values) : [];
  } catch {
    return [];
  }
}

function write(list) {
  localStorage.setItem(STORE, JSON.stringify(list));
}

export function initPresets({ amp, controls }) {
  const $ = (id) => document.getElementById(id);
  const listEl = $('preset-list');
  const form = $('preset-save');
  const nameInput = $('preset-name');
  const saveBtn = form.querySelector('button');
  const status = $('preset-status');

  let presets = read();
  let current = null; // name of the preset the amp matches, until something is changed
  let enabled = false;
  let undo = null;

  function say(text, undoAction) {
    status.textContent = text;
    undo = undoAction ?? null;
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link-btn';
      b.textContent = 'Undo';
      b.addEventListener('click', () => {
        undo?.();
        say('');
      });
      status.append(' ', b);
    }
  }

  function render() {
    listEl.replaceChildren(...presets.map((p) => {
      const li = document.createElement('li');
      li.className = 'preset';
      const load = document.createElement('button');
      load.type = 'button';
      load.className = 'preset-load';
      load.textContent = p.name;
      load.disabled = !enabled;
      if (p.name === current) load.setAttribute('aria-current', 'true');
      load.addEventListener('click', () => apply(p));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'preset-del';
      del.setAttribute('aria-label', `Delete ${p.name}`);
      del.textContent = '×';
      del.addEventListener('click', () => remove(p));
      li.append(load, del);
      return li;
    }));
    $('preset-empty').hidden = presets.length > 0;
    nameInput.disabled = !enabled;
    saveBtn.disabled = !enabled;
  }

  function apply(preset) {
    for (const key of PRESET_KEYS) {
      const value = preset.values[key];
      if (typeof value !== 'number') continue;
      amp.set(key, value);
      controls.get(key)?.set(value, false);
    }
    current = preset.name;
    say(`Loaded “${preset.name}”.`);
    render();
  }

  function remove(preset) {
    const index = presets.indexOf(preset);
    presets.splice(index, 1);
    write(presets);
    if (current === preset.name) current = null;
    render();
    say(`Deleted “${preset.name}”.`, () => {
      presets.splice(Math.min(index, presets.length), 0, preset);
      write(presets);
      render();
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      say('Give the preset a name first.');
      nameInput.focus();
      return;
    }
    const values = {};
    for (const key of PRESET_KEYS) {
      if (typeof amp.state[key] === 'number') values[key] = amp.state[key];
    }
    const existing = presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      const before = existing.values;
      existing.values = values;
      say(`Updated “${existing.name}”.`, () => {
        existing.values = before;
        write(presets);
      });
    } else {
      presets.push({ name, values });
      say(`Saved “${name}”.`);
    }
    write(presets);
    current = existing?.name ?? name;
    nameInput.value = '';
    render();
  });

  // Another tab or window changed the list.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE) return;
    presets = read();
    render();
  });

  render();

  return {
    setEnabled(on) {
      enabled = on;
      render();
    },
    // Any change made after loading means the amp no longer matches the preset.
    edited() {
      if (current === null) return;
      current = null;
      render();
    },
  };
}
