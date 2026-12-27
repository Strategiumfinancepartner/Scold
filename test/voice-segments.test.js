'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSegmenter, RATE, FRAME } = require('../src/voice/voice-segments');

let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
// Syllables of a 140 Hz voice with harmonics, from second 2 to 3.4 of 6.
function sound({ gain = 1, noise = 0.0005, voice = true, click = false }) {
  return Float32Array.from({ length: RATE * 6 }, (_, i) => {
    const t = i / RATE, on = voice && t > 2 && t < 3.4 && (t * 5) % 1 < 0.75;
    const tone = on ? [1, 2, 3, 4].reduce((sum, h) => sum + Math.sin(2 * Math.PI * 140 * h * t) / h, 0) * 0.15 : 0;
    return tone * gain + random() * noise + (click && t > 2 && t < 2.15 ? random() * 0.4 : 0);
  });
}
function phrases(samples, ignore = () => false) {
  const segments = createSegmenter(), found = [];
  for (let i = 0; i + FRAME <= samples.length; i += FRAME) { const result = segments.feed(samples.slice(i, i + FRAME), ignore(i / RATE)); if (result.phrase) found.push(result.phrase); }
  return found;
}
test('one phrase is found at any microphone volume and is brought to a normal level', () => {
  for (const gain of [1, 0.3, 0.1, 0.03, 0.015]) {
    const found = phrases(sound({ gain, noise: 0.0004 }));
    assert.equal(found.length, 1, 'gain ' + gain);
    const seconds = found[0].samples.length / RATE; assert.ok(seconds > 1.6 && seconds < 3, 'length ' + seconds);
    assert.ok(Math.max(...found[0].samples) > Math.min(0.3, gain * 5), 'boosted at gain ' + gain);
  }
  assert.equal(phrases(sound({ noise: 0.03 })).length, 1, 'speech over a fan');
});
test('noise, clicks, silence and Scold\'s own playback are not speech', () => {
  assert.equal(phrases(sound({ voice: false, noise: 0.03 })).length, 0);
  assert.equal(phrases(sound({ voice: false, click: true })).length, 0);
  assert.equal(phrases(new Float32Array(RATE * 5)).length, 0);
  assert.equal(phrases(sound({}), () => true).length, 0);
  // Interrupting partway keeps the words around the interruption.
  assert.equal(phrases(sound({}), t => t < 2.3).length, 1);
});
test('a stuck speaking flag cannot leave the microphone ignored', () => {
  let now = 1000, cancelled = 0;
  const context = vm.createContext({ Date: { now: () => now }, String, Math, nativeSpeaking: false, window: { speechSynthesis: { speaking: true, paused: false, cancel() { cancelled++; } } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src/voice/barge-in.js'), 'utf8'), context);
  vm.runInContext("expectSpeech('Done.')", context);
  assert.equal(vm.runInContext('speechPlaying()', context), true);
  now += 10000; assert.equal(vm.runInContext('speechPlaying()', context), false); assert.equal(cancelled, 1);
});
