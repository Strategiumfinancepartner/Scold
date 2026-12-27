'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { EventEmitter } = require('node:events');
const { keepRoom, stepAside } = require('../src/main/window-room'), { rankResults } = require('../src/main/search-results'), quips = require('../src/ui/quips'), { retryAfterMs } = require('../src/ai/model-switching');
const { buildInstructions } = require('../src/ai/planner-instructions');
const area = { x: 0, y: 0, width: 1920, height: 1040 };
function fakeWindow(bounds) {
  const w = Object.assign(new EventEmitter(), { bounds, max: false, top: null, isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, isFullScreen: () => false,
    isMaximized: () => w.max, getBounds: () => w.max ? area : w.bounds, setBounds: next => { w.bounds = next; w.emit('resize'); }, unmaximize: () => { w.max = false; w.emit('unmaximize'); }, setAlwaysOnTop: value => { w.top = value; } });
  return w;
}
test('a large Scold does not stay above other apps, and moves aside for what it opens', () => {
  const w = fakeWindow({ x: 0, y: 0, width: 600, height: 760 }), small = { x: 1400, y: 500, width: 360, height: 480 };
  keepRoom(w, () => area); assert.equal(w.top, true);
  assert.equal(stepAside(w, area, small), false, 'a small window stays where it is');
  w.max = true; w.emit('maximize'); assert.equal(w.top, false);
  assert.equal(stepAside(w, area, small), true); assert.deepEqual(w.bounds, small); assert.equal(w.top, true);
});
test('the most relevant result comes first, without repeats or unusable links', () => {
  const list = rankResults('python download official site', [
    { title: 'Ten best snakes to keep', url: 'https://pets.example/snakes', text: 'python care' },
    { title: 'Download Python for free', url: 'https://mirror.example/py', text: 'Get python here' },
    { title: 'Download Python | Python.org', url: 'https://www.python.org/downloads/', text: 'The official home of Python' },
    { title: 'Download Python | Python.org', url: 'https://www.python.org/downloads/#x', text: '' }, { title: 'x', url: 'javascript:alert(1)' }]);
  assert.equal(list[0].url, 'https://www.python.org/downloads/'); assert.equal(list.length, 3);
  assert.deepEqual(rankResults('anything', null), []);
  assert.equal(rankResults('zzz', [{ title: 'First', url: 'https://a.example/' }, { title: 'Second', url: 'https://b.example/' }])[0].title, 'First', 'the order of the search engine breaks ties');
});
test('remarks appear only in the styles that ask for them and do not repeat', () => {
  for (const style of ['adaptive', 'focused', 'encouraging']) assert.equal(quips.quip(style, 'open', () => 0), '');
  const one = quips.quip('sarcastic', 'open', () => 0), two = quips.quip('sarcastic', 'open', () => 0);
  assert.ok(one && two && one !== two); assert.equal(quips.quip('funny', 'open', () => 0.9), '');
  assert.equal(quips.kindOf({ type: 'timer' }), '');
});
test('a teasing style keeps the full answer and its limits', () => {
  const text = buildInstructions({ personality: 'sarcastic' });
  assert.match(text, /Personality: dry and sarcastic.*full, correct answer.*Never tease about.*drop the humour/);
  assert.match(buildInstructions({ personality: 'nonsense' }), /Personality: adaptive/);
});
test('the wait Groq names in its message is understood', () => {
  const wait = message => Math.round(retryAfterMs({}, { error: { message } }));
  assert.equal(wait('Please try again in 7.66s. Need more?'), 7660); assert.equal(wait('try again in 2m3.5s'), 123500); assert.equal(wait('try again in 450ms'), 450); assert.equal(wait('limit'), 0);
});
