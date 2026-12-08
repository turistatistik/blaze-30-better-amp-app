// Presets kept in this browser (localStorage), not in the amp: loading one re-sends every value
// with commands already known to work, so nothing stored on the amp can be overwritten.

const STORE = 'blaze30.presets';

// Sent in this order. modType goes before its Rate/Feedback/Depth, because those belong to the
// selected modulation. Master volume is left out on purpose: a preset is a sound.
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

// Keeps only known settings with byte-sized whole numbers, so a hand-edited or foreign file
// can't send anything odd to the amp.
function clean(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim() || typeof raw.values !== 'object') return null;
  const values = {};
  for (const key of PRESET_KEYS) {
    const v = raw.values[key];
    if (Number.isInteger(v) && v >= 0 && v <= 100) values[key] = v;
  }
  return Object.keys(values).length ? { name: raw.name.trim().slice(0, 24), values } : null;
}

const FILE_NAME = 'blaze30-presets.json';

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
  let lastIndex = -1; // the preset loaded last, for next / previous
  const listeners = new Set(); // stage mode follows the list through these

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
    const view = { names: presets.map((p) => p.name), current, lastIndex, enabled };
    listeners.forEach((fn) => fn(view));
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
    lastIndex = presets.indexOf(preset);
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
    if (index === lastIndex) lastIndex = -1;
    else if (index < lastIndex) lastIndex--;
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

  // ---------- switching by pedal or keyboard ----------

  function step(by) {
    if (!enabled || !presets.length) return;
    const from = lastIndex < 0 ? (by > 0 ? -1 : 0) : lastIndex;
    apply(presets[(from + by + presets.length) % presets.length]);
  }

  function jump(index) {
    if (enabled && presets[index]) apply(presets[index]);
  }

  // Bluetooth page-turner pedals type Page Down / Page Up or the arrow keys.
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type !== 'range' && t.type !== 'checkbox') return;
    if (t instanceof HTMLTextAreaElement) return;
    // Arrows belong to the focused slider or button group, unless nothing is focused.
    const free = t === document.body || t.closest?.('.preset, .stage');
    const by = { PageDown: 1, PageUp: -1, ...(free ? { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } : {}) }[e.key];
    if (by) {
      e.preventDefault();
      step(by);
    } else if (/^[1-9]$/.test(e.key) && !e.repeat) {
      jump(Number(e.key) - 1);
    }
  });

  // MIDI foot controllers: Program Change n loads preset n + 1.
  const midiBtn = $('preset-midi');
  if (!navigator.requestMIDIAccess) midiBtn.hidden = true;
  midiBtn.addEventListener('click', async () => {
    try {
      const access = await navigator.requestMIDIAccess();
      const listen = () => {
        const names = [];
        for (const input of access.inputs.values()) {
          input.onmidimessage = (m) => {
            const [status, program] = m.data;
            if ((status & 0xf0) === 0xc0) jump(program);
          };
          names.push(input.name);
        }
        midiBtn.textContent = names.length ? `MIDI: ${names.join(', ')}` : 'MIDI: no device';
        midiBtn.setAttribute('aria-pressed', 'true');
      };
      access.onstatechange = listen;
      listen();
      say(access.inputs.size ? 'MIDI pedal ready: Program Change 0 loads the first preset.'
        : 'No MIDI device found. Plug one in; it\'s picked up automatically.');
    } catch {
      say('MIDI is blocked in this browser. Allow it in the site settings and try again.');
    }
  });

  // ---------- moving presets between devices ----------

  $('preset-export').addEventListener('click', async () => {
    if (!presets.length) {
      say('Nothing to export yet.');
      return;
    }
    const json = JSON.stringify({ app: 'blaze30', version: 1, presets }, null, 2);
    const file = new File([json], FILE_NAME, { type: 'application/json' });
    // On a phone, the share sheet is the easy way to send it to the Mac (or anywhere).
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Blaze-30 presets' });
        say(`Shared ${presets.length} preset${presets.length === 1 ? '' : 's'}.`);
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = FILE_NAME;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say(`Saved ${FILE_NAME} with ${presets.length} preset${presets.length === 1 ? '' : 's'}. Open it with Import on the other device.`);
  });

  const fileInput = $('preset-file');
  $('preset-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    let incoming;
    try {
      const data = JSON.parse(await file.text());
      incoming = (Array.isArray(data) ? data : data.presets ?? []).map(clean).filter(Boolean);
    } catch {
      incoming = [];
    }
    if (!incoming.length) {
      say('That file has no Blaze-30 presets in it.');
      return;
    }
    const before = presets.map((p) => ({ ...p }));
    let added = 0;
    let replaced = 0;
    for (const p of incoming) {
      const same = presets.find((q) => q.name.toLowerCase() === p.name.toLowerCase());
      if (same) {
        same.values = p.values;
        replaced++;
      } else {
        presets.push(p);
        added++;
      }
    }
    write(presets);
    render();
    const parts = [added && `added ${added}`, replaced && `updated ${replaced}`].filter(Boolean).join(', ');
    say(`Imported: ${parts}.`, () => {
      presets = before;
      write(presets);
      render();
    });
  });

  // Another tab or window changed the list.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE) return;
    presets = read();
    render();
  });

  render();

  return {
    step,
    onChange(fn) {
      listeners.add(fn);
      render();
    },
    // Adds the given presets, skipping names already in the list.
    addStarters(list) {
      const before = presets.slice();
      const have = new Set(presets.map((p) => p.name.toLowerCase()));
      const fresh = list.filter((p) => !have.has(p.name.toLowerCase())).map((p) => ({ name: p.name, values: { ...p.values } }));
      if (!fresh.length) {
        say('The starter sounds are already in your list.');
        return;
      }
      presets.push(...fresh);
      write(presets);
      render();
      say(`Added ${fresh.length} starter sound${fresh.length === 1 ? '' : 's'}.`, () => {
        presets = before;
        write(presets);
        render();
      });
    },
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
