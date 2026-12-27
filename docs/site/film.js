// The two animations on the page. Every scene is a set of timed browser animations, so it can be
// paused, jumped to and shown as a still for people who prefer less motion.
{
  const still = matchMedia('(prefers-reduced-motion:reduce)'), ease = 'cubic-bezier(.25,.1,.25,1)';
  const icon = (path, width) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  function player({ film, pause, tabs = [], shape, scenes }) {
    const stage = film.querySelector('.screen'), layer = film.querySelector('.scene');
    let W = 0, scene = 0, moves = [], clock = null, stopped = still.matches, away = false;
    const add = move => { move.pause(); moves.push(move); };
    const el = (type, text = '', parent = layer) => { const node = document.createElement('div'); node.className = type; node.textContent = text; parent.append(node); return node; };
    const run = (node, at, time, frames, easing = ease) => { add(node.animate(frames, { delay: at, duration: time, easing, fill: 'both' })); return node; };
    // One quiet way in and one quiet way out, used for everything.
    const come = (node, at) => run(node, at, 600, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }]);
    const go = (node, at) => { add(node.animate([{ opacity: 1 }, { opacity: 0 }], { delay: at, duration: 300, easing: ease, fill: 'forwards' })); return node; };
    const rows = (card, list) => list.map(([name, detail]) => { const row = el('row-item', '', card); el('', name, row); el('detail', detail, row); return row; });
    const tools = { el, run, come, go, rows }, going = () => !stopped && !away && !document.hidden;
    function sync() { for (const move of moves) going() ? move.playState === 'paused' && move.play() : move.pause(); pause.textContent = stopped ? 'Play' : 'Pause'; film.classList.toggle('stopped', !going()); }
    function show(index, time = 0) {
      scene = index; for (const move of moves) move.cancel(); moves = []; layer.replaceChildren(); scenes[index].build(tools);
      const { length } = scenes[index]; run(layer, 0, 300, [{ opacity: 0 }, { opacity: 1 }], 'linear'); go(layer, length - 300);
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
      // The line under the scene's name also keeps the time.
      const bar = tabs[index]?.querySelector('i') || layer, mine = clock = bar.animate(tabs.length ? [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }] : [], { duration: length, fill: 'forwards' }); add(mine);
      mine.onfinish = () => { if (mine === clock) show((scene + 1) % scenes.length); };
      if (time) for (const move of moves) move.currentTime = time;
      sync();
    }
    const again = () => show(scene, stopped ? scenes[scene].poster : 0);
    function size() { const [next, height] = shape(film.clientWidth), scale = film.clientWidth / next; film.classList.toggle('wide', next > 900); stage.style.transform = 'scale(' + scale + ')'; stage.style.width = next + 'px'; film.style.height = height * scale + 'px'; if (next !== W) { W = next; if (clock) again(); } }
    const fit = new ResizeObserver(size); fit.observe(film); size();
    tabs.forEach((tab, i) => { tab.onclick = () => show(i, stopped ? scenes[i].poster : 0); });
    pause.onclick = () => { stopped = !stopped; sync(); };
    const seen = new IntersectionObserver(([entry]) => { away = !entry.isIntersecting; sync(); }); seen.observe(film);
    document.addEventListener('visibilitychange', sync);
    still.addEventListener('change', () => { stopped = still.matches; again(); });
    again();
    return { show: (index, time) => { stopped = true; show(index, time); } };
  }

  // The request is typed first, then becomes the first message. Returns when it was sent.
  function ask({ el, run, come, go }, text) {
    const box = el('composer'), hint = el('hint', 'Ask Scold', box), typed = el('typing', '', box), send = el('send', '', box); let at = 700;
    send.innerHTML = icon('M12 19V5M6 11l6-6 6 6', 2.2); run(hint, at, 80, [{ opacity: 1 }, { opacity: 0 }]);
    for (const letter of text) { const part = document.createElement('span'); part.textContent = letter; typed.append(part); run(part, at, 60, [{ opacity: 0 }, { opacity: 1 }]); at += 42; }
    at += 350; run(send, at, 300, [{ transform: 'none' }, { transform: 'scale(.9)' }, { transform: 'none' }]); go(typed, at + 100);
    go(come(el('greet', 'What can I do for you?'), 0), at + 50); run(box, at + 100, 750, [{ transform: 'translateY(-196px)' }, { transform: 'none' }], 'cubic-bezier(.4,0,.1,1)');
    run(el('hint', 'Ask Scold', box), at + 500, 400, [{ opacity: 0 }, { opacity: 1 }]); come(el('asked', text), at + 550); return at + 450;
  }
  const says = ({ el, come, go }, text, at, until, type = 'line') => { const line = come(el(type, text), at); if (until) go(line, until); };
  const button = ({ el, run, come, go }, card, first, then, press, done) => { const foot = el('foot', '', card), one = el('button', first, foot); run(one, press, 320, [{ transform: 'none' }, { transform: 'scale(.96)' }, { transform: 'none' }]); go(one, press + 250); come(el('button plain', then, foot), done); };
  const tasks = [
    { length: 11000, poster: 10200, build(t) {
      const at = ask(t, 'Tidy up my desktop'); says(t, 'Reading 12 file names', at + 500, at + 2000, 'line busy'); says(t, 'I can sort them into four folders.', at + 2300, at + 5000);
      const card = t.come(t.el('card'), at + 2500), list = t.rows(card, [['Turkey trip', '3 files'], ['Acme', '4 files'], ['Job search', '3 files'], ['Screenshots', '2 files']]);
      button(t, card, 'Tidy 12 files', 'Put them back', at + 4700, at + 6300); says(t, 'Done. Your desktop is tidy.', at + 6300);
      list.forEach((row, i) => { t.go(row.lastChild, at + 5100 + i * 220); const mark = t.el('tick', '', row); mark.innerHTML = icon('M5 12.5l4.5 4.5L19 7.5', 2.6); t.come(mark, at + 5250 + i * 220); });
    } },
    { length: 11600, poster: 10800, build(t) {
      const at = ask(t, 'Tell Grace that Thursday works'); says(t, 'Writing a reply', at + 500, at + 2000, 'line busy'); says(t, 'Here is your reply. Shall I send it?', at + 2300, at + 5300);
      const card = t.come(t.el('card mail'), at + 2500); t.rows(card, [['To Grace', 'Thursday meeting']]); t.el('text', 'Hi Grace,\nThursday at 15:30 works well for me. See you then.\nSam', card);
      button(t, card, 'Send', 'Sent', at + 5000, at + 5900); says(t, 'Sent to Grace.', at + 5900);
    } },
    { length: 11600, poster: 10800, build(t) {
      const at = ask(t, 'Take notes in my 3 pm meeting'); says(t, 'Joining as your AI assistant', at + 500, at + 2000, 'line busy'); says(t, 'I’m in the meeting and taking notes.', at + 2300, at + 6500);
      const card = t.come(t.el('card'), at + 2500); t.rows(card, [['Launch moves to Monday', 'Decision'], ['Omar sends the report', 'To do'], ['Approve the budget?', 'For you']]).forEach((row, i) => { t.come(row, at + 3100 + i * 1000); if (i === 2) row.classList.add('open'); });
      says(t, 'It ended. One question is for you.', at + 6500);
    } }
  ];
  const call = [{ length: 19500, poster: 17500, build(t) {
    const tiles = t.el('tiles'), tile = name => { const box = t.el('tile', '', tiles); t.el('ring', '', box); return { name, box }; };
    const person = name => { const who = tile(name); t.el('face', name[0], who.box); t.el('name', name, who.box); return who; };
    const grace = person('Grace'), omar = person('Omar'), scold = tile('Scold'), cloud = new Image();
    cloud.src = document.getElementById('cloud').src; cloud.alt = ''; scold.box.append(cloud); t.el('name', 'Scold, AI', scold.box); t.come(scold.box, 700);
    const talk = (who, text, at, until) => { const line = t.el('caption'), name = document.createElement('b'); name.textContent = who.name; line.append(name, ' ' + text); t.go(t.come(line, at), until); t.run(who.box.firstChild, at, until - at + 200, [{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .9 }, { opacity: 0 }]); };
    const card = t.el('card notes'); t.el('head', 'Scold’s notes', card);
    const notes = t.rows(card, [['Launch moves to Monday', 'Decision'], ['Report ready on Thursday', 'Answered'], ['Approve the budget?', 'For you']]); notes[2].classList.add('open');
    talk(scold, 'Hi, I’m Scold, an AI assistant for Sam.', 1500, 4000); talk(omar, 'The launch moves to Monday.', 4300, 6700); t.come(notes[0], 5900);
    talk(grace, 'Scold, when is the report ready?', 7000, 9300); talk(scold, 'It is ready on Thursday.', 9600, 11900); t.come(notes[1], 11000);
    talk(grace, 'Scold, can Sam approve the budget?', 12200, 14500); talk(scold, 'I can’t agree to that for Sam. I’ll pass it on.', 14800, 18900); t.come(notes[2], 16300);
  } }];
  const at = id => document.getElementById(id);
  globalThis.scoldFilm = player({ film: at('film'), pause: at('film-pause'), tabs: [...document.querySelectorAll('#film-tabs button')], shape: width => [width < 480 ? 420 : 620, 560], scenes: tasks });
  globalThis.scoldMeeting = player({ film: at('call'), pause: at('call-pause'), shape: width => width < 480 ? [420, 494] : width < 760 ? [620, 494] : [1040, 400], scenes: call });
}
