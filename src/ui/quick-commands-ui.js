// Runs the spoken shortcuts that local-commands.js recognises, and says when a timer is over.
{
  const words = ms => { const seconds = Math.round(ms / 1000), parts = [[Math.floor(seconds / 3600), 'hour'], [Math.floor(seconds / 60) % 60, 'minute'], [seconds % 60, 'second']].filter(([value]) => value).slice(0, 2); return parts.map(([value, unit]) => value + ' ' + unit + (value === 1 ? '' : 's')).join(' ') || 'less than a second'; };
  const meeting = (action, value) => window.fluffy.meetingAssistant(action, value);
  globalThis.runQuickCommand = async command => {
    if (command.type === 'pc') { await window.fluffy.quickAction('pc', { name: command.name, value: command.value }); return command.label; }
    if (command.type === 'control') return (await window.fluffy.pcControl({ action: command.action, target: command.target, value: command.value })).message;
    if (command.type === 'timer') {
      if (command.action === 'cancel') { const total = await window.fluffy.quickAction('timer-cancel'); return total ? (total === 1 ? 'Timer cancelled.' : total + ' timers cancelled.') : 'No timer is running.'; }
      if (command.action === 'left') { const timers = await window.fluffy.quickAction('timer-list'); return timers.length ? timers.map(item => words(item.left) + ' left' + (item.text ? ' for “' + item.text + '”' : '')).join('. ') + '.' : 'No timer is running.'; }
      await window.fluffy.quickAction('timer-start', { ms: command.ms, text: command.text });
      return (command.text ? 'I’ll remind you in ' + words(command.ms) + ': ' + command.text : 'Timer set for ' + words(command.ms)) + '.';
    }
    // A failure here is told as it is. Handing it to the planner would only repeat it.
    try {
      if (command.action === 'catch-up') { setAgentMood('analyzing', 'Reading what was said…'); return await meeting('catch-up') || 'Nothing has been said yet.'; }
      if (command.action === 'leave') { const session = await meeting('leave'); return session.message || 'Scold left the meeting.'; }
      if (command.action === 'mute') { await meeting('mute', command.on); return command.on ? 'I’ll only listen in the meeting.' : 'I’ll answer in the meeting again.'; }
      if (command.action === 'say') { await meeting('say', command.text); return 'I told the meeting: ' + command.text; }
      if (command.action === 'mark') { await meeting('mark', command.text); return 'Noted for the meeting: ' + command.text; }
      const { passOn } = await meeting('status');
      if (command.action === 'questions') return passOn.length ? (passOn.length === 1 ? 'One question is waiting: ' : passOn.length + ' questions are waiting: ') + passOn.map(item => item.text).join(' ') : 'No question is waiting for you.';
      if (!passOn.length) return 'No question is waiting for you. Say “tell them” to speak in the meeting.';
      if (passOn.length > 1) return 'More than one question is waiting, so please answer in the Meeting window.';
      await meeting('answer', { id: passOn[0].id, text: command.text }); return 'I passed on your answer: ' + command.text;
    } catch (error) { return error.message || 'That did not work in the meeting.'; }
  };
  window.fluffy.onTimer?.(({ text }) => {
    const said = text ? 'Reminder: ' + text : 'Your timer is over.';
    addMessage('assistant', said); persistAgentThread(); speakAgentReply(said, true); setAgentMood('happy', said.slice(0, 80));
  });
}
