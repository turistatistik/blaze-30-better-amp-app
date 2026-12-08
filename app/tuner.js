// Tuner that listens through a microphone or an audio input (the amp over USB on a Mac).
// It doesn't use the amp's Bluetooth link at all: the Blaze-30 ignores the tuner command.

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const STRINGS = [40, 45, 50, 55, 59, 64]; // MIDI notes of E2 A2 D2 G3 B3 E4
const IN_TUNE_CENTS = 4;

// Autocorrelation pitch detection with parabolic interpolation (works well for a single string).
export function detectPitch(buf, sampleRate) {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  if (Math.sqrt(rms / buf.length) < 0.008) return null; // too quiet: nothing is ringing

  // Trim the quiet ends so the correlation isn't skewed by them.
  const thr = 0.2;
  let start = 0;
  let end = buf.length - 1;
  for (let i = 0; i < buf.length / 2; i++) if (Math.abs(buf[i]) < thr) { start = i; break; }
  for (let i = 1; i < buf.length / 2; i++) if (Math.abs(buf[buf.length - i]) < thr) { end = buf.length - i; break; }
  const x = buf.subarray(start, end);
  const n = x.length;

  // Lags for roughly 60 Hz … 1000 Hz only.
  const minLag = Math.floor(sampleRate / 1000);
  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / 60));
  const c = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
    c[lag] = sum;
  }
  let d = minLag;
  while (d < maxLag && c[d] > c[d + 1]) d++; // walk down from the zero-lag peak
  let best = -1;
  let lag = -1;
  for (let i = d; i <= maxLag; i++) {
    if (c[i] > best) { best = c[i]; lag = i; }
  }
  if (lag <= 0 || best < c[0] * 0.3) return null; // no clear periodicity

  const a = c[lag - 1] ?? c[lag];
  const b = c[lag];
  const cc = c[lag + 1] ?? c[lag];
  const shift = (a - cc) / (2 * (a - 2 * b + cc) || 1);
  return sampleRate / (lag + (Number.isFinite(shift) ? shift : 0));
}

export function initTuner() {
  const $ = (id) => document.getElementById(id);
  const box = $('tuner');
  const btn = $('tuner-start');
  const noteEl = $('tuner-note');
  const readEl = $('tuner-read');
  const pick = $('tuner-input');
  const strings = [...box.querySelectorAll('.tuner-strings li')];

  if (!navigator.mediaDevices?.getUserMedia) {
    btn.disabled = true;
    readEl.textContent = 'This browser can\'t use the microphone.';
    return;
  }

  let ctx = null;
  let stream = null;
  let raf = 0;
  let recent = [];
  let quietSince = 0;

  function show(state) {
    box.classList.toggle('is-idle', state === 'idle');
    box.classList.toggle('is-tuned', state === 'tuned');
  }

  function idle(text) {
    show('idle');
    noteEl.textContent = '–';
    box.style.setProperty('--pos', '50%');
    strings.forEach((li) => li.classList.remove('is-on'));
    readEl.textContent = text;
  }

  async function listInputs() {
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    const current = stream?.getAudioTracks()[0]?.getSettings().deviceId;
    pick.replaceChildren(...inputs.map((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || `Input ${i + 1}`;
      o.selected = d.deviceId === current;
      return o;
    }));
    pick.parentElement.hidden = inputs.length < 2;
  }

  async function start(deviceId) {
    stop();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (err) {
      if (deviceId) return start(null); // the saved input is gone: fall back to the default one
      idle(err.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in the site settings and try again.'
        : 'Couldn\'t open the microphone.');
      return;
    }
    if (deviceId) localStorage.setItem('blaze30.tunerInput', deviceId);
    ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048; // ~43 ms: over three periods of the low E string
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);

    btn.textContent = 'Stop';
    btn.setAttribute('aria-pressed', 'true');
    idle('Play one string at a time.');
    listInputs();

    let frame = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (frame++ % 2) return; // ~30 readings a second is plenty and spares the phone's battery
      analyser.getFloatTimeDomainData(buf);
      const f = detectPitch(buf, ctx.sampleRate);
      if (!f) {
        if (recent.length && performance.now() - quietSince > 1200) {
          recent = [];
          idle('Play one string at a time.');
        }
        return;
      }
      quietSince = performance.now();
      recent.push(f);
      if (recent.length > 5) recent.shift();
      const sorted = [...recent].sort((p, q) => p - q);
      render(sorted[sorted.length >> 1]); // median steadies the reading
    };
    loop();
  }

  function render(freq) {
    const midi = 69 + 12 * Math.log2(freq / 440);
    const note = Math.round(midi);
    const cents = Math.round((midi - note) * 100);
    const name = NOTES[((note % 12) + 12) % 12];
    noteEl.textContent = name;
    const nearest = STRINGS.reduce((b, s, i) => (Math.abs(s - midi) < Math.abs(STRINGS[b] - midi) ? i : b), 0);
    strings.forEach((li, i) => li.classList.toggle('is-on', i === nearest && Math.abs(STRINGS[i] - midi) < 2.5));
    const clamped = Math.max(-50, Math.min(50, cents));
    box.style.setProperty('--pos', `${50 + clamped * 0.9}%`);
    const tuned = Math.abs(cents) <= IN_TUNE_CENTS;
    show(tuned ? 'tuned' : 'live');
    readEl.textContent = tuned ? `${name}: in tune`
      : `${name} ${cents < 0 ? '' : '+'}${cents} cents: ${cents < 0 ? 'flat, tune up' : 'sharp, tune down'}`;
  }

  function stop() {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
    stream = null;
    ctx = null;
    recent = [];
    btn.textContent = 'Start tuner';
    btn.setAttribute('aria-pressed', 'false');
    idle('Uses the microphone, or the amp\'s USB input on a Mac.');
  }

  btn.addEventListener('click', () => (stream ? stop() : start(localStorage.getItem('blaze30.tunerInput'))));
  pick.addEventListener('change', () => start(pick.value));
  // Let go of the microphone when the app is in the background.
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) stop(); });
  stop();
}
