// Metronome played by the phone or Mac itself. Clicks are scheduled ahead on the audio clock,
// so the beat stays steady even when the page is busy.

const STORE = 'blaze30.metronome';
const MIN_BPM = 40;
const MAX_BPM = 240;
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_S = 0.12;

export function initMetronome() {
  const $ = (id) => document.getElementById(id);
  const btn = $('metro-start');
  const bpmOut = $('metro-bpm');
  const bpmInput = $('c-metro-bpm');
  const beatsGroup = $('metro-beats');
  const dotsEl = $('metro-dots');

  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; }
  })();
  let bpm = clampBpm(saved.bpm ?? 100);
  let beats = [2, 3, 4, 5, 6, 7].includes(saved.beats) ? saved.beats : 4;

  let ctx = null;
  let timer = 0;
  let raf = 0;
  let nextTime = 0;
  let beat = 0;
  let queue = []; // [{ beat, time }] waiting to be shown
  let taps = [];

  function clampBpm(v) {
    return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v)));
  }

  function save() {
    localStorage.setItem(STORE, JSON.stringify({ bpm, beats }));
  }

  function setBpm(v) {
    bpm = clampBpm(v);
    bpmOut.textContent = bpm;
    bpmInput.value = bpm;
    bpmInput.setAttribute('aria-valuetext', `${bpm} beats per minute`);
    const pct = ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100;
    bpmInput.parentElement.style.setProperty('--fill', `${pct}%`);
    save();
  }

  function setBeats(n) {
    beats = n;
    beatsGroup.querySelectorAll('[role="radio"]').forEach((b) => {
      const on = Number(b.dataset.beats) === n;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    dotsEl.replaceChildren(...Array.from({ length: n }, (_, i) => {
      const d = document.createElement('span');
      d.className = i === 0 ? 'dot dot-accent' : 'dot';
      return d;
    }));
    beat = 0;
    save();
  }

  function click(time, accent) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1100;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.55, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.06);
  }

  function schedule() {
    while (nextTime < ctx.currentTime + SCHEDULE_AHEAD_S) {
      click(nextTime, beat === 0);
      queue.push({ beat, time: nextTime });
      nextTime += 60 / bpm;
      beat = (beat + 1) % beats;
    }
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    while (queue.length && queue[0].time <= ctx.currentTime) {
      const { beat: b } = queue.shift();
      [...dotsEl.children].forEach((d, i) => d.classList.toggle('is-on', i === b));
    }
  }

  async function start() {
    ctx = new AudioContext();
    await ctx.resume();
    beat = 0;
    queue = [];
    nextTime = ctx.currentTime + 0.05;
    schedule();
    timer = setInterval(schedule, LOOKAHEAD_MS);
    draw();
    btn.textContent = 'Stop';
    btn.setAttribute('aria-pressed', 'true');
  }

  function stop() {
    clearInterval(timer);
    cancelAnimationFrame(raf);
    ctx?.close();
    ctx = null;
    [...dotsEl.children].forEach((d) => d.classList.remove('is-on'));
    btn.textContent = 'Start';
    btn.setAttribute('aria-pressed', 'false');
  }

  btn.addEventListener('click', () => (ctx ? stop() : start()));
  bpmInput.addEventListener('input', () => setBpm(Number(bpmInput.value)));
  $('metro-down').addEventListener('click', () => setBpm(bpm - 1));
  $('metro-up').addEventListener('click', () => setBpm(bpm + 1));

  // Tap tempo: the average gap of the last few taps; a pause over two seconds starts over.
  $('metro-tap').addEventListener('click', () => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      const gap = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(60000 / gap);
    }
  });

  beatsGroup.replaceChildren(...[2, 3, 4, 5, 6, 7].map((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.beats = n;
    b.textContent = n;
    b.setAttribute('aria-label', `${n} beats per bar`);
    b.addEventListener('click', () => setBeats(n));
    return b;
  }));
  beatsGroup.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = Math.max(2, Math.min(7, beats + step));
    setBeats(next);
    beatsGroup.querySelector(`[data-beats="${next}"]`).focus();
  });

  setBpm(bpm);
  setBeats(beats);
}
