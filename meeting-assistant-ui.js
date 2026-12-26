// The "Meeting" button: send Scold to a call, follow what is said, step in or leave.
if (typeof document !== 'undefined' && document.querySelector('#attend-dialog')) {
  const box = name => document.querySelector('#attend-' + name);
  const note = text => { box('note').textContent = text; };
  const guarded = work => async event => { event?.preventDefault?.(); try { await work(event); } catch (error) { note(error.message || 'That did not work.'); } };
  const live = state => !['idle', 'ended', 'failed'].includes(state);
  let meetingId = '', meetingTitle = '', shownLines = '';
  const showSession = session => {
    const busy = live(session.state);
    box('form').hidden = busy; box('live').hidden = !busy && !session.lines.length;
    box('state').textContent = session.message || ''; box('controls').hidden = !busy; box('say-form').hidden = session.state !== 'in-call';
    box('mute').textContent = session.muted ? 'Let Scold answer' : 'Only listen'; box('mute').setAttribute('aria-pressed', String(!!session.muted));
    document.querySelector('#attend-open').classList.toggle('in-meeting', busy);
    const key = JSON.stringify([session.id, session.lines.length, session.passOn.length]);
    if (key === shownLines) return;
    shownLines = key;
    const row = (who, text) => { const item = document.createElement('li'), name = document.createElement('strong'); item.className = 'said-by-' + who; name.textContent = { scold: 'Scold', meeting: 'Meeting', note: 'Note' }[who] + ': '; item.append(name, text); return item; };
    box('lines').replaceChildren(...session.lines.map(line => row(line.who, line.text))); box('lines').scrollTop = box('lines').scrollHeight;
    box('questions').replaceChildren(...session.passOn.map(entry => { const item = document.createElement('li'); item.textContent = entry.text; return item; }));
    box('waiting').hidden = !session.passOn.length;
  };
  const refresh = async (values = {}) => {
    const setup = await window.fluffy.meetingAssistant('setup');
    for (const name of ['user', 'others', 'brief']) if (!box(name).value) box(name).value = setup[name];
    if (values.link) box('link').value = values.link;
    if (values.brief) box('brief').value = values.brief;
    box('hears').textContent = setup.destination.hears || 'the speech service you choose in Settings'; box('thinks').textContent = setup.destination.thinks;
    if (!setup.destination.hears) note('Scold needs a Gemini or Groq key to hear a meeting. Add one in Settings first.');
    box('consent').checked = setup.agreed; showSession(setup.session);
    return setup;
  };
  const openAttend = async (values = {}) => {
    meetingId = values.meetingId || ''; meetingTitle = values.title || ''; note(meetingId ? 'Ready for “' + meetingTitle + '”.' : '');
    box('link-row').hidden = !!meetingId;
    if (!box('dialog').open) box('dialog').showModal();
    return refresh(values);
  };
  const join = async () => {
    if (!box('consent').checked) throw new Error('Tick the box about how the meeting is processed first.');
    note('');
    showSession(await window.fluffy.meetingAssistant('join', { link: box('link').value.trim(), meetingId, title: meetingTitle, user: box('user').value.trim(), others: box('others').value.trim(), brief: box('brief').value.trim(), consent: true }));
  };
  // Used by a chat or voice request. It joins at once only after the user has agreed before.
  globalThis.attendMeeting = async ({ link = '', brief = '' } = {}) => {
    if (!link) { const { meetings = [] } = await window.fluffy.meetings('status').catch(() => ({})); const due = meetings.find(item => item.joinAvailable); if (due) { meetingId = due.id; meetingTitle = due.title; } else { await openAttend({ brief }); return { joined: false, needs: 'Paste the meeting link in the Meeting window. No calendar meeting is starting now.' }; } }
    const chosen = { link, brief, meetingId: link ? '' : meetingId, title: link ? '' : meetingTitle }, setup = await openAttend(chosen);
    if (!setup.agreed || !setup.user) return { joined: false, needs: 'Check your name and the notice in the Meeting window, then press Join for me.' };
    // Notes may be left from another meeting or worded by the model, so the user sees them first.
    if (box('brief').value.trim()) return { joined: false, needs: 'Check what Scold may tell people in the Meeting window, then press Join for me.' };
    await join();
    return { joined: false, started: true, message: 'Scold is joining. The Meeting window shows when it is in.' };
  };
  globalThis.openAttendDialog = openAttend;
  document.querySelector('#attend-open').onclick = guarded(() => openAttend());
  box('close').onclick = () => box('dialog').close();
  box('form').onsubmit = guarded(join);
  for (const account of ['google', 'microsoft', 'zoom']) box('sign-' + account).onclick = guarded(async () => { note('Opening the sign-in page…'); await window.fluffy.meetingAssistant('sign-in', account); note('Sign in in the window that opened. Scold never sees your password. You only do this once.'); });
  box('leave').onclick = guarded(async () => showSession(await window.fluffy.meetingAssistant('leave')));
  box('mute').onclick = guarded(async () => showSession(await window.fluffy.meetingAssistant('mute', box('mute').getAttribute('aria-pressed') !== 'true')));
  box('say-form').onsubmit = guarded(async () => { const text = box('say').value; box('say').value = ''; note(''); await window.fluffy.meetingAssistant('say', text); });
  window.fluffy.onMeetingAssistant(showSession);
}
