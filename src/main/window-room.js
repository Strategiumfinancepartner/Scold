'use strict';
// Keeps Scold out of the way of what it opens. A small window may stay above other apps;
// one that covers much of the screen may not, and it steps aside when Scold opens something.
const COVERS = 0.4;
function isLarge(window, area) {
  if (window.isMaximized() || window.isFullScreen()) return true;
  const { width, height } = window.getBounds();
  return width * height >= area.width * area.height * COVERS;
}
function keepRoom(window, areaOf) {
  let above = null;
  const update = () => {
    if (window.isDestroyed()) return;
    const next = !isLarge(window, areaOf(window));
    if (next !== above) { above = next; window.setAlwaysOnTop(next, 'floating'); }
  };
  for (const name of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'resize', 'show']) window.on(name, update);
  update();
}
// Returns true when the window was large and has moved to its small corner view.
function stepAside(window, area, small) {
  if (!window || window.isDestroyed() || !window.isVisible() || window.isMinimized() || !isLarge(window, area)) return false;
  if (window.isFullScreen()) window.setFullScreen(false);
  if (window.isMaximized()) window.unmaximize();
  window.setBounds(small);
  return true;
}
module.exports = { isLarge, keepRoom, stepAside };
