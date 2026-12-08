# Blaze-30 — a better amp app

A small web app for controlling a **Kozmos Blaze-30** guitar amp over Bluetooth, as a replacement for the official app.
It runs in Chrome on Android and macOS, and can be installed to the home screen as an app (PWA).

> Unofficial. Not affiliated with or endorsed by Kozmos. Use at your own risk.

## What it controls

| Section | Controls | Verified on the amp |
|---|---|---|
| Presets | Save, load, delete; switch with a pedal or keys; export / import; 10 starter sounds; stage mode | — (kept in the browser) |
| Tuner | Listens through the microphone (or the amp's USB input on a Mac) | — (doesn't use the amp) |
| Metronome | 40–240 BPM, 2–7 beats per bar, accent, tap tempo | — (plays from the phone / Mac) |
| Amp | Amp type (Clean, Acoustic, Drive, Distortion, Metal), Gain, Level, Master | Amp type, Gain |
| EQ | 7 bands, 100 Hz – 6.4 kHz, −10…+10 | ✅ |
| Modulation | Off, Flanger, Chorus, Phaser, Wah, Vibrato; Rate, Feedback, Depth | Type ✅ |
| Delay | Level, Feedback, Time, Effect level | not yet |
| Reverb | Plate / Room / Spring; Level, Tone, Time, Mix | ✅ |
| Noise gate | Threshold, Release | not yet |

The app reads the amp's current settings when it connects, shows the battery level, and follows the
amp's own Gain and Amp-type knobs live.

Presets are stored in the browser, not in the amp: loading one sends every setting again, so the
presets saved on the amp itself are never touched. Each browser keeps its own list: use **Export** on one device
(on a phone it opens the share sheet) and **Import** on the other. Master volume is not part of a preset.

**Stage mode** shows the current preset in big letters with big Previous / Next buttons and keeps the
screen awake. **Add starter sounds** adds ten starting points (Clean Sparkle, Funk Clean, 80s Chorus,
Acoustic Strum, Surf Spring, Blues Crunch, Classic Rock, Rock Lead, Metal Rhythm, Ambient Swells); they
leave amp level, master volume and the noise gate alone.

The tuner and metronome don't need the amp (the amp's own tuner and drum machine don't respond over
Bluetooth), so they work even in Safari or on an iPhone.

Switching presets hands-free: a Bluetooth page-turner pedal or the keyboard (Page Down / → next,
Page Up / ← previous, 1–9 to jump), or a MIDI foot controller after pressing **MIDI pedal**
(Program Change 0 loads the first preset).

Over USB the amp works as an audio interface, and the signal it sends to the computer has already gone
through the amp's amp model and effects (switching Clean → Metal changes the recording), so the
amp's noise gate also applies when recording in GarageBand.

The bass / middle / treble settings in the amp's own menu are not reachable over Bluetooth
(see [PROTOCOL.md](PROTOCOL.md)), so the app uses the 7-band EQ for tone instead.

## Running it

**Live:** <https://turistatistik.github.io/blaze-30-better-amp-app/app/> — open it in Chrome on your phone and
use *Add to Home screen* to install it.

### Locally

Web Bluetooth needs Chrome (or Edge / Brave) and a secure origin: `https://…` or `http://localhost`.
Safari and Firefox can't connect.

```bash
cd app && python3 -m http.server 8030
```

Open <http://localhost:8030> in Chrome, turn the amp on, close the official app (the amp accepts one
connection at a time) and press **Connect**.

To use it on an Android phone over USB during development:

```bash
adb reverse tcp:8030 tcp:8030
```

then open `http://localhost:8030` in Chrome on the phone.

Extra URL flags:

- `?demo` — no amp needed; replays a real state dump captured from the amp
- `?debug` — lists the raw packets the amp sends

## How it works

The amp exposes a BLE service `fff0`: commands are written to `fff3`, status arrives on `fff2`.
Every command is a 10-byte frame `FE 0D <group> <sub> <param> <value> 00 00 00 FF`, and nothing is
accepted until the app sends the handshake `FE 0D AB 41 34 42 00 00 00 FF`.
The full protocol, and how it was worked out, is in [PROTOCOL.md](PROTOCOL.md).

| File | What it does |
|---|---|
| `app/blaze.js` | Bluetooth connection, handshake, command queue, packet parsing |
| `app/app.js` | Builds the controls and wires them to the amp |
| `app/presets.js` | Presets kept in the browser, pedal switching, export / import |
| `app/starters.js` | The starter sounds |
| `app/stage.js` | Stage mode |
| `app/tuner.js` | Microphone tuner (autocorrelation pitch detection) |
| `app/metronome.js` | Metronome on the Web Audio clock |
| `app/index.html`, `app/styles.css` | Layout and look |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icons/` | Installable, offline-capable PWA |
