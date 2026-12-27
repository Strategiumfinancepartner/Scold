(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldVoiceSegments = api;
})(globalThis, function () {
'use strict';
// Cuts continuous 16 kHz sound into spoken phrases. Voices repeat 70 to 400 times a
// second, so speech is found by that pattern and not by how loud the microphone is.
const RATE = 16000, FRAME = 512, FRAME_MS = FRAME / RATE * 1000;
function levelOf(frame) { let sum = 0; for (const value of frame) sum += value * value; return Math.sqrt(sum / frame.length); }
function hasPitch(frame) {
  let mean = 0; for (const value of frame) mean += value; mean /= frame.length;
  for (let lag = 40; lag <= 228; lag += 2) {
    let product = 0, a = 0, b = 0;
    for (let i = 0; i + lag < frame.length; i += 2) { const x = frame[i] - mean, y = frame[i + lag] - mean; product += x * y; a += x * x; b += y * y; }
    if (a > 0 && b > 0 && product / Math.sqrt(a * b) > 0.55) return true;
  }
  return false;
}
// Quiet microphones are brought up to a normal level before transcription.
function normalise(samples) {
  let peak = 0; for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const gain = peak > 0 ? Math.min(30, 0.6 / peak) : 1;
  return gain > 1 ? samples.map(value => value * gain) : samples;
}
function createSegmenter({ silenceMs = 500, pauseMs = 224, peekMs = 1500, prerollMs = 600, maxMs = 20000 } = {}) {
  const levels = [], preroll = [], recent = [];
  let phrase = null, voiced = 0, quiet = 0, paused = false, heardBefore = 0, peeked = false;
  const reset = () => { phrase = null; voiced = quiet = heardBefore = 0; paused = peeked = false; recent.length = 0; };
  function join(frames) { const samples = new Float32Array(frames.length * FRAME); frames.forEach((frame, index) => samples.set(frame, index * FRAME)); return normalise(samples); }
  function finish() {
    const frames = phrase, enough = voiced >= 4, extra = Math.max(0, Math.floor((quiet - 300) / FRAME_MS)), quietMs = quiet, same = paused;
    reset();
    if (!enough) return null;
    // same: nothing was said since the last pause, so what was heard up to there is everything.
    return { samples: join(frames.slice(0, Math.max(1, frames.length - extra))), quietMs, same };
  }
  return {
    get active() { return !!phrase; },
    get talking() { return !!phrase && quiet < 400; },
    // ignore: the speakers are playing Scold's own voice.
    feed(frame, ignore = false) {
      const level = levelOf(frame);
      preroll.push(frame); if (preroll.length > prerollMs / FRAME_MS) preroll.shift();
      if (ignore) { reset(); return { level }; }
      levels.push(level); if (levels.length > 125) levels.shift();
      const floor = levels.length < 10 ? Math.min(0.003, ...levels) : [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.15)];
      const loud = level > Math.max(0.0008, Math.min(0.05, floor * 2.5)), voice = loud && hasPitch(frame);
      if (!phrase) {
        recent.push(voice); if (recent.length > 6) recent.shift();
        if (recent.filter(Boolean).length < 3) return { level };
        phrase = [...preroll]; voiced = 3; quiet = 0; recent.length = 0;
        return { level, started: true };
      }
      phrase.push(frame);
      if (voice) voiced++;
      quiet = loud ? 0 : quiet + FRAME_MS;
      if (loud) paused = false;
      if (quiet >= silenceMs || phrase.length * FRAME_MS >= maxMs) return { level, phrase: finish() };
      // A short stop may be the end of the sentence. Listening to it now saves the wait later.
      if (!paused && quiet >= pauseMs && voiced >= 4 && (!heardBefore || voiced - heardBefore >= 8)) {
        paused = true; heardBefore = voiced;
        return { level, pause: { samples: join(phrase), quietMs: quiet } };
      }
      // Somebody who talks without stopping is heard once along the way, at a gap between two words if there is one.
      if (!peeked && !heardBefore && phrase.length * FRAME_MS >= prerollMs + peekMs + (quiet >= 64 ? 0 : 600)) {
        peeked = true;
        return { level, peek: { samples: join(phrase), quietMs: quiet } };
      }
      return { level };
    }
  };
}
return { createSegmenter, levelOf, hasPitch, normalise, RATE, FRAME };
});
