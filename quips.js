(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScoldQuips = api;
})(globalThis, function () {
'use strict';
// A short remark after a simple request worked. No model is asked, and it is never used after a problem.
const lines = {
  sarcastic: {
    open: ['Two whole clicks saved. You must be exhausted.', 'It was right there, but sure, I will get it.', 'Opening things for you is my cardio.', 'There. Now comes the part where you do something with it.'],
    play: ['Working hard, I see.', 'Ah yes, research.', 'Your to-do list says hi.'],
    volume: ['Your neighbours have been informed.', 'My ears are fine, thanks for asking.'],
    any: ['Done. Hold your applause.', 'Done. Another crisis averted.', 'Finished before you could reach the mouse.']
  },
  funny: {
    open: ['Fresh out of the oven.', 'Ta-da! I practised that one.', 'One window, extra cheese.'],
    play: ['Dance break approved.', 'I would sing along, but I am a cloud.', 'Press pause when the snacks run out.'],
    volume: ['Adjusting the thunder.', 'Cloud-approved volume.'],
    any: ['Done! That was my best trick today.', 'Easy. I did not even rain.', 'Done, and nobody got wet.']
  }
};
let last = '';
function quip(style, kind = 'any', random = Math.random) {
  const set = lines[style];
  if (!set) return '';
  const choices = (set[kind] || set.any).filter(line => line !== last);
  // Not every time, or it stops being funny.
  if (random() > 0.6) return '';
  return last = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
}
function kindOf(command) {
  if (command?.type === 'open' || command?.payload?.type === 'navigate' || command?.payload?.type === 'search') return 'open';
  if (command?.payload?.type === 'youtube_play') return 'play';
  if (command?.type === 'control' && command.action === 'volume') return 'volume';
  return ['control', 'pc'].includes(command?.type) ? 'any' : '';
}
return { quip, kindOf };
});
