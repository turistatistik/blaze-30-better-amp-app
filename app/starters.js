// Starting points, not finished tones: adjust by ear for your guitar and room.
// Built from common amp-setting guides (the mid range is what changes most between styles:
// scooped around 800 Hz for metal, pushed at 800 Hz–1.6 kHz for rock and leads, brighter top for cleans).
//
// Units are the amp's own: EQ 0–20 with 10 = flat, gain 0–30, delay and reverb settings 0–20,
// effect level (delay amount) and reverb mix 0–50. Amp level, master volume and the noise gate
// are left alone, so loading a sound never makes the amp suddenly louder.

const EQ = (...bands) => Object.fromEntries(bands.map((v, i) => [`eq${i + 1}`, v]));

const DRY = {
  modType: 0,
  effectLevel: 0, delayLevel: 10, delayFeedback: 6, delayTime: 10,
  reverbType: 0, reverbLevel: 10, reverbTone: 10, reverbTime: 10, reverbMix: 0,
};

const sound = (name, values) => ({ name, values: { ...DRY, ...values } });

//                        100 200 400 800 1.6k 3.2k 6.4k
export const STARTERS = [
  sound('Clean Sparkle', {
    ampType: 0, gain: 5, ...EQ(11, 10, 9, 9, 11, 12, 12),
    reverbType: 0, reverbLevel: 12, reverbTone: 12, reverbMix: 16,
  }),
  sound('Funk Clean', {
    ampType: 0, gain: 4, ...EQ(9, 9, 8, 9, 12, 12, 11),
    reverbType: 1, reverbLevel: 8, reverbTime: 6, reverbMix: 8,
  }),
  sound('80s Chorus', {
    ampType: 0, gain: 6, ...EQ(10, 10, 9, 10, 11, 11, 12),
    modType: 2, modRate: 10, modRes: 20, modDepth: 12,
    effectLevel: 12, delayLevel: 9, delayFeedback: 5, delayTime: 9,
    reverbType: 0, reverbLevel: 12, reverbTime: 12, reverbMix: 18,
  }),
  sound('Acoustic Strum', {
    ampType: 1, gain: 3, ...EQ(9, 10, 10, 10, 11, 12, 11),
    reverbType: 1, reverbLevel: 10, reverbMix: 14,
  }),
  sound('Surf Spring', {
    ampType: 0, gain: 8, ...EQ(9, 10, 10, 10, 11, 12, 12),
    reverbType: 2, reverbLevel: 18, reverbTone: 13, reverbTime: 14, reverbMix: 38,
  }),
  sound('Blues Crunch', {
    ampType: 2, gain: 11, ...EQ(9, 10, 11, 12, 12, 10, 9),
    reverbType: 2, reverbLevel: 11, reverbMix: 14,
  }),
  sound('Classic Rock', {
    ampType: 2, gain: 19, ...EQ(10, 11, 11, 12, 12, 11, 10),
    reverbType: 1, reverbLevel: 9, reverbMix: 10,
  }),
  sound('Rock Lead', {
    ampType: 3, gain: 22, ...EQ(10, 10, 11, 13, 13, 11, 9),
    effectLevel: 16, delayLevel: 10, delayFeedback: 8, delayTime: 11,
    reverbType: 0, reverbLevel: 11, reverbMix: 14,
  }),
  sound('Metal Rhythm', {
    ampType: 4, gain: 24, ...EQ(12, 11, 9, 7, 10, 12, 10),
    reverbType: 1, reverbLevel: 6, reverbTime: 6, reverbMix: 5,
  }),
  sound('Ambient Swells', {
    ampType: 0, gain: 5, ...EQ(9, 10, 10, 10, 10, 11, 11),
    modType: 2, modRate: 6, modRes: 15, modDepth: 10,
    effectLevel: 28, delayLevel: 14, delayFeedback: 12, delayTime: 18,
    reverbType: 0, reverbLevel: 16, reverbTone: 11, reverbTime: 18, reverbMix: 35,
  }),
];
