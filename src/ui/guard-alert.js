const part = id => document.getElementById(id);
window.guardAlert.onShow(({ kind, title, text }) => {
  part('title').textContent = title; part('text').textContent = text;
  part('mute').hidden = kind === 'preview';
  window.guardAlert.resize(Math.ceil(document.querySelector('main').getBoundingClientRect().height) + 20);
});
part('ok').onclick = () => window.guardAlert.answer('ok');
part('mute').onclick = () => window.guardAlert.answer('mute');
