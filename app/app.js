import { BlazeAmp, modRange } from './blaze.js';
import { initPresets, PRESET_KEYS } from './presets.js';

const AMP_TYPES = ['Clean', 'Acoustic', 'Drive', 'Distortion', 'Metal'];
// Order verified on the amp (2026-12-07); values past 5 show garbage on the amp's screen.
const MOD_TYPES = ['Off', 'Flanger', 'Chorus', 'Phaser', 'Wah', 'Vibrato'];
const REVERB_TYPES = ['Plate', 'Room', 'Spring'];
const EQ_BANDS = ['100', '200', '400', '800', '1.6k', '3.2k', '6.4k'];
// The order the amp numbers the strings in its tuner reports.
const STRINGS = ['Low E', 'A', 'D', 'G', 'B', 'High E'];

const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

// slot id -> sliders placed in it
const SLIDERS = {
  'slot-gain': [{ key: 'gain', label: 'Gain', max: 30, big: true }],
  'slot-amp': [
    { key: 'ampLevel', label: 'Level', max: 50 },
    { key: 'masterVolume', label: 'Master', max: 50 },
  ],
  'slot-eq': EQ_BANDS.map((hz, i) => ({
    key: `eq${i + 1}`, label: hz, max: 20, vertical: true, format: (v) => signed(v - 10),
  })),
  // Ranges not confirmed on the amp yet; the official Blaze app has no screen for these.
  'slot-gate': [
    { key: 'gateThreshold', label: 'Threshold', max: 20 },
    { key: 'gateTime', label: 'Release', max: 20 },
  ],
  // Ranges from the official app's drum knobs.
  'slot-drum': [
    { key: 'drumPattern', label: 'Pattern', max: 10, format: (v) => String(v + 1) },
    { key: 'drumTempo', label: 'Tempo', max: 15 },
    { key: 'drumVolume', label: 'Volume', max: 10 },
  ],
  'slot-mod': [
    { key: 'modRate', label: 'Rate', max: 40 },
    { key: 'modRes', label: 'Feedback', max: 40 },
    { key: 'modDepth', label: 'Depth', max: 20 },
  ],
  'slot-delay': [
    { key: 'delayLevel', label: 'Level', max: 20 },
    { key: 'delayFeedback', label: 'Feedback', max: 20 },
    { key: 'delayTime', label: 'Time', max: 20 },
    { key: 'effectLevel', label: 'Effect level', max: 50 },
  ],
  'slot-reverb': [
    { key: 'reverbLevel', label: 'Level', max: 20 },
    { key: 'reverbTone', label: 'Tone', max: 20 },
    { key: 'reverbTime', label: 'Time', max: 20 },
    { key: 'reverbMix', label: 'Mix', max: 50 },
  ],
};

const amp = new BlazeAmp();
const controls = new Map(); // key -> { set(value, fromAmp), setMax(max), setEnabled(bool) }
let presets = null;
const $ = (id) => document.getElementById(id);

function buildSlider(spec) {
  const id = `c-${spec.key}`;
  const wrap = document.createElement('div');
  wrap.className = `ctl${spec.big ? ' ctl-big' : ''}${spec.vertical ? ' ctl-v' : ''}`;
  wrap.innerHTML = `
    <label for="${id}">${spec.label}</label>
    <output for="${id}">–</output>
    <input id="${id}" type="range" min="0" max="${spec.max}" step="1" value="0" disabled>`;
  const input = wrap.querySelector('input');
  const out = wrap.querySelector('output');
  const format = spec.format ?? String;
  let known = false;

  const paint = () => {
    const pct = (input.value / input.max) * 100;
    wrap.style.setProperty('--fill', `${pct}%`);
    if (spec.vertical) {
      wrap.style.setProperty('--lo', `${Math.min(50, pct)}%`);
      wrap.style.setProperty('--hi', `${Math.max(50, pct)}%`);
    }
    out.textContent = known ? format(Number(input.value)) : '–';
    input.setAttribute('aria-valuetext', out.textContent);
  };

  input.addEventListener('input', () => {
    known = true;
    paint();
    amp.set(spec.key, Number(input.value));
    presets?.edited();
  });
  // Don't let the amp's echo yank the thumb while a finger is on it.
  input.addEventListener('pointerdown', () => { wrap.dataset.holding = ''; });
  const release = () => { delete wrap.dataset.holding; };
  input.addEventListener('pointerup', release);
  input.addEventListener('pointercancel', release);
  input.addEventListener('blur', release);

  controls.set(spec.key, {
    set(value, fromAmp) {
      if (fromAmp && 'holding' in wrap.dataset) return;
      known = true;
      input.value = Math.min(value, input.max);
      paint();
      if (fromAmp) flash(wrap);
    },
    setMax(max) {
      input.max = max;
      paint();
    },
    setEnabled(on) {
      input.disabled = !on;
    },
  });
  paint();
  return wrap;
}

function buildChoice(groupId, key, names, onPick) {
  const group = $(groupId);
  const buttons = names.map((name, value) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.textContent = name;
    b.disabled = true;
    b.addEventListener('click', () => {
      select(value);
      amp.set(key, value);
      presets?.edited();
      onPick?.(value);
    });
    group.append(b);
    return b;
  });
  // Arrow keys move between options, like a native radio group.
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = buttons.indexOf(document.activeElement);
    const next = buttons[(i + step + buttons.length) % buttons.length];
    next.focus();
    next.click();
  });

  function select(value, fromAmp) {
    buttons.forEach((b, i) => {
      const on = i === value;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (fromAmp && buttons[value]) flash(buttons[value]);
  }
  controls.set(key, {
    set(value, fromAmp) {
      select(value, fromAmp);
      onPick?.(value);
    },
    setEnabled(on) {
      buttons.forEach((b) => { b.disabled = !on; });
    },
  });
}

// An on/off button (aria-pressed) for a 0/1 parameter.
function buildSwitch(id, key, onChange) {
  const btn = $(id);
  const show = (on) => {
    btn.setAttribute('aria-pressed', String(on));
    onChange?.(on);
  };
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    show(on);
    amp.set(key, on ? 1 : 0);
  });
  controls.set(key, {
    set(value, fromAmp) {
      show(Boolean(value));
      if (fromAmp) flash(btn);
    },
    setEnabled(on) {
      btn.disabled = !on;
    },
  });
  show(false);
}

function applyDrumOn(on) {
  $('slot-drum').classList.toggle('is-off', !on);
}

function applyTunerOn(on) {
  const box = $('tuner');
  box.classList.toggle('is-idle', !on);
  box.classList.remove('is-tuned');
  box.querySelectorAll('.tuner-strings li').forEach((li) => li.classList.remove('is-on'));
  box.style.setProperty('--pos', '50%');
  $('tuner-read').textContent = on ? 'Play a string.' : 'Turn the tuner on and play a string.';
}

// offset: 10 = in tune, lower = flat, higher = sharp (the official app shows about 2…18).
function onTuner({ string, offset }) {
  if (!amp.state.tuner) return;
  const box = $('tuner');
  const off = Math.max(-8, Math.min(8, offset - 10));
  box.style.setProperty('--pos', `${50 + off * 6}%`);
  box.classList.toggle('is-tuned', off === 0);
  box.querySelectorAll('.tuner-strings li').forEach((li, i) => li.classList.toggle('is-on', i === string));
  const name = STRINGS[string] ?? 'String';
  $('tuner-read').textContent = off === 0 ? `${name}: in tune`
    : `${name}: ${off < 0 ? 'flat, tune up' : 'sharp, tune down'}`;
}

function flash(el) {
  el.classList.remove('flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('flash');
}

function applyModType(type) {
  const off = type === 0;
  const params = amp.paramsForMod(type);
  for (const key of ['modRate', 'modRes', 'modDepth']) {
    const c = controls.get(key);
    c.setMax(modRange(type, key));
    c.set(params[key], false);
    c.setEnabled(Boolean(amp.synced) && !off);
  }
  $('slot-mod').classList.toggle('is-off', off);
}

function setEnabled(on) {
  presets?.setEnabled(on);
  $('rig').setAttribute('aria-disabled', String(!on));
  for (const [key, c] of controls) {
    const modParam = key === 'modRate' || key === 'modRes' || key === 'modDepth';
    c.setEnabled(on && !(modParam && (amp.state.modType ?? 0) === 0));
  }
}

function notice(text) {
  const n = $('notice');
  n.textContent = text ?? '';
  n.hidden = !text;
}

const STATUS_TEXT = {
  disconnected: 'Not connected',
  connecting: 'Connecting…',
  connected: 'Reading amp…',
};

function onStatus({ status, error }) {
  const link = $('link');
  link.dataset.status = status;
  $('link-text').textContent = STATUS_TEXT[status];
  const btn = $('connect');
  btn.textContent = status === 'connected' ? 'Disconnect' : 'Connect';
  btn.disabled = status === 'connecting';
  btn.classList.toggle('connect-quiet', status === 'connected');

  if (status !== 'connected') {
    setEnabled(false);
    $('battery').hidden = true;
  }
  if (error) {
    notice(`Couldn't reach the amp (${error.message}). Turn it on, close the Kozmos app on your phone, then try again.`);
  } else if (status === 'disconnected') {
    notice('Turn on the amp and press Connect. Close the Kozmos app first: the amp talks to one device at a time.');
  } else {
    notice(null);
  }
}

function onBattery({ charging, level }) {
  const box = $('battery');
  box.hidden = false;
  box.classList.toggle('is-charging', charging);
  box.classList.toggle('is-low', !charging && level <= 1);
  $('battery-fill').setAttribute('width', String((Math.min(level, 4) / 4) * 19));
  $('battery-label').textContent = charging ? 'Battery charging' : `Battery ${level} of 4`;
}

// ?debug: lists every packet the amp sends except the battery heartbeat.
function showPacketLog() {
  const box = document.createElement('section');
  box.className = 'unit unit-debug';
  box.innerHTML = '<h2>Packets from the amp</h2><ol class="packets" reversed></ol>';
  $('rig').append(box);
  const list = box.querySelector('ol');
  amp.addEventListener('packet', (e) => {
    const li = document.createElement('li');
    const t = new Date().toLocaleTimeString([], { hour12: false });
    li.textContent = `${t}  ${e.detail}`;
    list.prepend(li);
    while (list.children.length > 60) list.lastChild.remove();
  });
}

function init() {
  for (const [slot, specs] of Object.entries(SLIDERS)) {
    $(slot).append(...specs.map(buildSlider));
  }
  buildChoice('ampType', 'ampType', AMP_TYPES);
  buildChoice('modType', 'modType', MOD_TYPES, applyModType);
  buildChoice('reverbType', 'reverbType', REVERB_TYPES);
  buildSwitch('drumSwitch', 'drumOn', applyDrumOn);
  buildSwitch('tunerSwitch', 'tuner', applyTunerOn);
  applyModType(0);
  presets = initPresets({ amp, controls });
  // A control picked by touch or mouse lets go of focus afterwards, so a pedal sending arrow keys
  // switches presets instead of nudging the last slider touched. Keyboard focus is left alone.
  document.addEventListener('pointerup', () => {
    const el = document.activeElement;
    if (el?.matches('input[type="range"], [role="radio"], .switch')) el.blur();
  });

  const demo = new URLSearchParams(location.search).has('demo');
  if (!BlazeAmp.supported && !demo) {
    $('connect').disabled = true;
    notice('This browser can\'t talk to Bluetooth devices. Open this page in Chrome on your Android phone or your Mac.');
    return;
  }

  amp.addEventListener('status', (e) => onStatus(e.detail));
  amp.addEventListener('battery', (e) => onBattery(e.detail));
  amp.addEventListener('tuner', (e) => onTuner(e.detail));
  amp.addEventListener('status', (e) => {
    if (e.detail.status !== 'connected') controls.get('tuner').set(0, false);
  });
  // Don't leave the amp stuck in tuner mode when the app goes to the background.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !amp.state.tuner) return;
    controls.get('tuner').set(0, false);
    amp.set('tuner', 0);
  });
  amp.addEventListener('change', (e) => {
    // Only flash values that change after the initial read: those come from the amp's own knobs.
    controls.get(e.detail.key)?.set(e.detail.value, amp.synced);
    if (amp.synced && PRESET_KEYS.includes(e.detail.key)) presets.edited();
  });
  amp.addEventListener('synced', () => {
    amp.synced = true;
    $('link-text').textContent = 'Connected';
    setEnabled(true);
    applyModType(amp.state.modType ?? 0);
  });
  amp.addEventListener('status', (e) => {
    if (e.detail.status !== 'connected') amp.synced = false;
  });
  if (new URLSearchParams(location.search).has('debug')) showPacketLog();
  amp.addEventListener('error', (e) => notice(`Lost a command on the way to the amp (${e.detail.message}).`));

  $('connect').addEventListener('click', () => {
    if (amp.status === 'connected') amp.disconnect();
    else if (demo) amp.demo();
    else amp.connect();
  });
  onStatus({ status: 'disconnected' });
  if (demo) {
    window.blaze = amp; // lets the console simulate amp knob turns
    amp.demo();
  }
}

init();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
