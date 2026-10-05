/**
 * The chime that goes with an attendance snackbar: rising for a clock-in, falling for a clock-out,
 * so the two are told apart without looking. Made with the Web Audio API (no sound files).
 *
 * Browsers only let a page make sound once someone has interacted with it (a click, a key), so
 * the sound is switched on by the first one (unlockPunchSounds); until then chimes are skipped.
 *
 *   playPunchSound('in');        // now
 *   playPunchSound('out', 0.45); // 0.45 s from now
 */

// Two short notes each: E5 → B5 going up for "in", G5 → C5 going down for "out".
const NOTES = { in: [659.25, 987.77], out: [783.99, 523.25] };
const NOTE_GAP = 0.13; // seconds between the two notes
const NOTE_LENGTH = 0.35;
const VOLUME = 0.2;

let context = null;
function audio() {
  if (context) return context;
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContext) return null;
  context = new AudioContext();
  return context;
}

/** Call on a user interaction: lets chimes play from then on. */
export function unlockPunchSounds() {
  const ctx = audio();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

/** Plays the chime for a clock-in ('in') or clock-out ('out'), `delay` seconds from now. */
export function playPunchSound(type, delay = 0) {
  const ctx = audio();
  if (!ctx || ctx.state !== 'running') return; // no sound yet (nobody has interacted with the page)
  const start = ctx.currentTime + delay;
  (NOTES[type] ?? NOTES.in).forEach((frequency, i) => {
    const at = start + i * NOTE_GAP;
    const tone = ctx.createOscillator();
    const level = ctx.createGain();
    tone.type = 'sine';
    tone.frequency.value = frequency;
    // A quick fade in and a gentle fade out, so it chimes rather than clicks.
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(VOLUME, at + 0.015);
    level.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_LENGTH);
    tone.connect(level).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + NOTE_LENGTH + 0.05);
  });
}
