// Kozmos Blaze-30 BLE protocol. See ../PROTOCOL.md for how this was derived.

const SERVICE = 0xfff0;
const WRITE_CHAR = 0xfff3;
const NOTIFY_CHAR = 0xfff2;

// Without this "A4B" handshake the amp silently ignores every command.
const HANDSHAKE = Uint8Array.of(0xfe, 0x0d, 0xab, 0x41, 0x34, 0x42, 0x00, 0x00, 0x00, 0xff);

// Commands and single-value reports share the same <group> <sub> <param> code.
export const PARAMS = {
  masterVolume: [0x02, 0x01, 0x00],
  effectLevel: [0x02, 0x02, 0x00],
  reverbMix: [0x02, 0x02, 0x01],
  ampType: [0x02, 0x03, 0x00],
  ampLevel: [0x02, 0x03, 0x01],
  gain: [0x02, 0x03, 0x02],
  eq1: [0x02, 0x04, 0x01],
  eq2: [0x02, 0x04, 0x02],
  eq3: [0x02, 0x04, 0x03],
  eq4: [0x02, 0x04, 0x04],
  eq5: [0x02, 0x04, 0x05],
  eq6: [0x02, 0x04, 0x06],
  eq7: [0x02, 0x04, 0x07],
  modType: [0x02, 0x05, 0x00],
  modRate: [0x02, 0x05, 0x01],
  modRes: [0x02, 0x05, 0x02],
  modDepth: [0x02, 0x05, 0x03],
  gateThreshold: [0x02, 0x06, 0x00],
  gateTime: [0x02, 0x06, 0x01],
  drumOn: [0x04, 0x09, 0x00],
  drumPattern: [0x04, 0x09, 0x01],
  drumTempo: [0x04, 0x09, 0x02],
  drumVolume: [0x04, 0x09, 0x03],
  tuner: [0x06, 0x01, 0x00],
  reverbType: [0x05, 0x01, 0x00],
  reverbLevel: [0x05, 0x02, 0x00],
  reverbTone: [0x05, 0x03, 0x00],
  reverbTime: [0x05, 0x04, 0x00],
  delayLevel: [0x05, 0x05, 0x00],
  delayFeedback: [0x05, 0x06, 0x00],
  delayTime: [0x05, 0x07, 0x00],
};

const BY_CODE = new Map(Object.entries(PARAMS).map(([key, c]) => [c.join(','), key]));
const MOD_PARAMS = ['modRate', 'modRes', 'modDepth'];

// Per-modulation parameter ranges, read from the official app's sliders.
// The app keeps five parameter sets; types past the fifth reuse the last one.
const MOD_RANGES = [
  { modRate: 40, modRes: 40, modDepth: 20 },
  { modRate: 40, modRes: 50, modDepth: 20 },
  { modRate: 40, modRes: 40, modDepth: 20 },
  { modRate: 40, modRes: 20, modDepth: 50 },
  { modRate: 25, modRes: 20, modDepth: 20 },
];
export const modSlot = (type) => Math.min(Math.max(type - 1, 0), MOD_RANGES.length - 1);
export const modRange = (type, key) => MOD_RANGES[modSlot(type)][key];

const WRITE_GAP_MS = 60;

export class BlazeAmp extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.writer = null;
    this.state = {};
    this.modParams = MOD_RANGES.map(() => ({ modRate: 0, modRes: 0, modDepth: 0 }));
    this.battery = null;
    this.pending = new Map();
    this.pumping = false;
    this.status = 'disconnected';
    this.demoMode = false;
    this.demoTuner = null;
  }

  static get supported() {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  async connect() {
    this.#setStatus('connecting');
    try {
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'BLAZE' }],
        optionalServices: [SERVICE],
      });
      this.device.addEventListener('gattserverdisconnected', () => this.#onDisconnected());
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE);
      this.writer = await service.getCharacteristic(WRITE_CHAR);
      const notifier = await service.getCharacteristic(NOTIFY_CHAR);
      notifier.addEventListener('characteristicvaluechanged', (e) => this.#onPacket(e.target.value));
      await notifier.startNotifications();
      await this.#write(HANDSHAKE);
      this.#setStatus('connected');
    } catch (err) {
      this.writer = null;
      if (this.device?.gatt?.connected) this.device.gatt.disconnect();
      // The user closing the device chooser is not an error.
      this.#setStatus('disconnected', err?.name === 'NotFoundError' ? null : err);
    }
  }

  async disconnect() {
    if (this.state.tuner) this.set('tuner', 0);
    if (this.device?.gatt?.connected) {
      // Let queued commands (the tuner-off one above) reach the amp first, for at most a second.
      for (let i = 0; i < 50 && (this.pending.size || this.pumping); i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      this.device.gatt.disconnect();
    }
    else if (this.status === 'connected') this.#onDisconnected(); // demo session
  }

  // Replays a real state dump captured from the amp, for trying the UI without hardware.
  demo() {
    this.demoMode = true;
    this.#setStatus('connected');
    const pkt = (body) => new DataView(Uint8Array.of(0xfe, 0x0f, ...body, 0xff).buffer);
    [
      [0xbb, 9, 0, 2, 25, 0, 20, 10, 10, 10, 10, 10, 10],
      [0xbc, 0, 20, 28, 20, 18, 24, 11, 17, 35, 20, 0, 0],
      [0xbd, 26, 20, 50, 6, 20, 12, 12, 12, 12, 13, 13, 13],
      [0xbf, 20, 0, 0, 0, 10, 0, 3, 8, 6, 10, 10, 0],
      [0x41, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0xc0, 0, 10, 10, 10, 10, 10, 10, 12, 100, 13, 1, 13],
    ].forEach((body, i) => setTimeout(() => this.#onPacket(pkt(body)), 150 * (i + 1)));
  }

  // Feeds a packet as if the amp had sent it (demo mode: simulates turning a knob on the amp).
  simulate(bytes) {
    this.#onPacket(new DataView(Uint8Array.from(bytes).buffer));
  }

  // Latest value per parameter wins, so dragging a slider never floods the amp.
  set(key, value) {
    const code = PARAMS[key];
    if (!code) throw new Error(`Unknown parameter ${key}`);
    this.#store(key, value);
    if (this.demoMode) {
      if (key === 'tuner') this.#demoTuner(value);
      return;
    }
    this.#enqueue(key, code, value);
  }

  // Demo only: a string drifting into tune, so the tuner display has something to show.
  #demoTuner(on) {
    clearInterval(this.demoTuner);
    this.demoTuner = null;
    if (!on) return;
    let string = 0;
    let offset = 3;
    this.demoTuner = setInterval(() => {
      offset += offset < 10 ? 1 : offset > 10 ? -1 : 0;
      if (offset === 10 && Math.random() < 0.25) {
        string = (string + 1) % 6;
        offset = Math.random() < 0.5 ? 2 : 18;
      }
      this.simulate([0xfe, 0x0f, 0x06, 0x00, 0x00, string, offset, 0, 0, 0, 0, 0, 0, 0, 0, 0xff]);
    }, 300);
  }

  #enqueue(key, code, value) {
    this.pending.delete(key);
    this.pending.set(key, Uint8Array.of(0xfe, 0x0d, ...code, value & 0xff, 0x00, 0x00, 0x00, 0xff));
    this.#pump();
  }

  async #pump() {
    if (this.pumping || !this.writer) return;
    this.pumping = true;
    try {
      while (this.pending.size && this.writer) {
        const [key, bytes] = this.pending.entries().next().value;
        this.pending.delete(key);
        await this.#write(bytes);
        await new Promise((r) => setTimeout(r, WRITE_GAP_MS));
      }
    } catch (err) {
      this.dispatchEvent(new CustomEvent('error', { detail: err }));
    } finally {
      this.pumping = false;
    }
  }

  #write(bytes) {
    return this.writer.writeValueWithoutResponse
      ? this.writer.writeValueWithoutResponse(bytes)
      : this.writer.writeValue(bytes);
  }

  #store(key, value) {
    if (MOD_PARAMS.includes(key)) {
      this.modParams[modSlot(this.state.modType ?? 1)][key] = value;
    }
    this.state[key] = value;
  }

  #emit(key, value) {
    this.#store(key, value);
    this.dispatchEvent(new CustomEvent('change', { detail: { key, value } }));
  }

  #onPacket(view) {
    const d = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    if (d[0] !== 0xfe || d.length < 16 || d[1] !== 0x0f) return;
    const type = d[2];
    if (type !== 0x41) {
      const hex = [...d].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
      this.dispatchEvent(new CustomEvent('packet', { detail: hex }));
    }

    if (type === 0x41) {
      this.battery = { charging: d[4] === 1, level: d[5] };
      this.dispatchEvent(new CustomEvent('battery', { detail: this.battery }));
      return;
    }
    if (type === 0x06 && d[3] === 0x00 && d[4] === 0x00) {
      // Tuner reading: string 0 (low E) … 5 (high E), offset 10 = in tune, lower = flat.
      this.dispatchEvent(new CustomEvent('tuner', { detail: { string: d[5], offset: d[6] } }));
      return;
    }
    if (type === 0x01 && d[3] === 0x01 && d[4] === 0x00) {
      this.#write(HANDSHAKE); // the amp asks for the handshake again
      return;
    }
    if (d[15] === 0xff && type >= 0xbb && type <= 0xc0) {
      this.#onDump(type, d);
      return;
    }
    const key = BY_CODE.get([d[2], d[3], d[4]].join(','));
    if (key) this.#emit(key, d[5]);
  }

  // Full state dump the amp sends right after the handshake.
  #onDump(type, d) {
    const set = (key, value) => this.#emit(key, value);
    if (type === 0xbb) {
      set('masterVolume', d[3]);
      set('effectLevel', d[4]);
      set('ampType', d[5]);
      set('ampLevel', d[6]);
      set('gain', d[7]);
      for (let i = 0; i < 7; i++) set(`eq${i + 1}`, d[8 + i]);
    } else if (type === 0xbc) {
      for (let s = 0; s < 3; s++) {
        this.modParams[s] = { modRate: d[4 + s * 3], modRes: d[5 + s * 3], modDepth: d[6 + s * 3] };
      }
      set('effectLevel', d[13]);
      set('reverbMix', d[14]);
      set('modType', d[3]);
    } else if (type === 0xbd) {
      this.modParams[3] = { modRate: d[3], modRes: d[4], modDepth: d[5] };
      this.modParams[4] = { modRate: d[6], modRes: this.modParams[4].modRes, modDepth: d[7] };
      this.#emitModParams();
      set('gateThreshold', d[8]);
      set('gateTime', d[9]);
    } else if (type === 0xbf) {
      set('drumOn', d[8]);
      set('drumPattern', d[9]);
      set('drumTempo', d[10]);
      set('drumVolume', d[11]);
    } else if (type === 0xc0) {
      set('reverbType', d[3]);
      set('reverbLevel', d[4]);
      set('reverbTone', d[5]);
      set('reverbTime', d[6]);
      set('delayLevel', d[7]);
      set('delayFeedback', d[8]);
      set('delayTime', d[9]);
      this.dispatchEvent(new Event('synced'));
    }
  }

  #emitModParams() {
    const p = this.modParams[modSlot(this.state.modType ?? 1)];
    for (const key of MOD_PARAMS) this.#emit(key, p[key]);
  }

  paramsForMod(type) {
    return this.modParams[modSlot(type)];
  }

  #onDisconnected() {
    clearInterval(this.demoTuner);
    this.demoMode = false;
    this.state.tuner = 0;
    this.writer = null;
    this.pending.clear();
    this.#setStatus('disconnected');
  }

  #setStatus(status, error = null) {
    this.status = status;
    this.dispatchEvent(new CustomEvent('status', { detail: { status, error } }));
  }
}
