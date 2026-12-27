'use strict';
// One entry for each recording. "answer" holds the prepared model replies; "run" is what the person does.
const fs = require('node:fs'), path = require('node:path');
const { humanVoice, wavSeconds, serve, meetingPage } = require('./toolkit');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const list = 'Shopping list\n\n- Milk\n- Eggs\n- Bread\n- Tomatoes\n- Coffee';
const textOf = messages => messages.map(item => item.content).join('\n');
const elementsOf = text => JSON.parse(text.match(/Visible accessibility labels and bounds: (\[.*\])/)[1]);
const check = (criterion, goalQuote, evidence, more = {}) => ({ criterion, goalQuote, satisfied: true, evidence, ...more });
function notepad() {
  let plans = 0, rounds = 0;
  return (text, options) => {
    if (options.task === 'planning') return ++plans === 1
      ? { route: 'tools', reply: 'Opening Notepad for your list.', steps: [{ tool: 'open_app', args: { name: 'Notepad' } }], continue: true }
      : { route: 'desktop', reply: 'I’ll write the list now.', targetApp: 'Notepad', steps: [], continue: false };
    if (options.task === 'desktop-planning') {
      const page = elementsOf(text).find(item => /^(?:edit|document)$/i.test(item.role));
      return ++rounds === 1 ? { summary: 'Writing the list in Notepad.', status: 'continue', confidence: 'high', expect: 'Milk', actions: [{ type: 'uia_type', elementId: page.id, expectedName: page.name, text: list, x: Math.round(page.x + page.width / 2), y: Math.round(page.y + page.height / 2) }] }
        : { summary: 'Your shopping list is in Notepad.', status: 'done', confidence: 'high', actions: [], evidence: 'Notepad shows the shopping list with five items.' };
    }
    if (options.task === 'desktop-verification') return { complete: true, checks: [check('Notepad is open', 'Open Notepad', 'The Notepad window is open'), check('The list is written', 'write a shopping list', 'It shows a shopping list with five items')] };
    return null;
  };
}
// Points at the exact words in Scold's own record that settle the question.
function proof(messages, pattern) {
  const seen = JSON.parse(messages.at(-1).content).observations;
  const at = seen.findLastIndex(item => pattern.test(item));
  if (at < 0) throw new Error('The page did not show the fact: ' + JSON.stringify(seen).slice(0, 1500));
  return { observationIndex: at, quote: seen[at].match(pattern)[0] };
}
const scenes = {
  main: () => {
    const groups = { 'Turkey trip': /turkey|istanbul/i, Acme: /acme/i, 'Job search': /cv|cover letter|interview/i, Screenshots: /screenshot/i }, write = notepad();
    return {
      files: ['Turkey flight ticket.pdf', 'Istanbul hotel booking.pdf', 'Turkey packing list.txt', 'Acme invoice October.pdf', 'Acme invoice November.pdf', 'Acme contract.docx',
        'CV 2026.docx', 'Cover letter.docx', 'Interview notes.txt', 'Screenshot 1.png', 'Screenshot 2.png', 'Screenshot 3.png'],
      showWelcome: true,
      answer(messages, options) {
        const text = textOf(messages);
        if (options.task === 'tidy-files') {
          const items = JSON.parse(text).items.map(line => ({ id: Number(line.split(' ')[0]), name: line }));
          return { groups: Object.entries(groups).map(([folder, match]) => ({ folder, items: items.filter(item => match.test(item.name)).map(item => item.id) })) };
        }
        if (options.task === 'planning' && /tidy up my desktop/i.test(text) && !/notepad/i.test(text))
          return { route: 'tools', reply: 'I’ll sort your desktop.', steps: [{ tool: 'tidy_files', args: { folder: 'desktop' } }], continue: false };
        return write(text, options);
      },
      async run({ dom, ask, press, idle, until, save }) {
        await ask('Tidy up my desktop'); await until('the tidy plan', () => dom('!!document.querySelector(".care-panel")')); await wait(2600); await save('tidy');
        await dom('document.querySelector(".care-panel .artifact-controls").scrollIntoView({ behavior: "smooth", block: "end" })'); await wait(1500);
        await press('Tidy ', '.care-panel'); await idle(); await wait(2600);
        await ask('Open Notepad and write a shopping list'); await wait(1500); await idle(); await wait(3500); await save('notepad');
      }
    };
  },
  browser: () => {
    let plans = 0;
    return {
      answer(messages, options) {
        const text = textOf(messages);
        if (options.task === 'planning') {
          if (++plans === 1) return { route: 'tools', reply: 'I’ll look it up.', steps: [{ tool: 'browser_search', args: { query: 'Eiffel Tower height Wikipedia', site: 'bing' } }], continue: true };
          if (plans === 2) return { route: 'tools', reply: 'Opening the article.', steps: [{ tool: 'browser_navigate', args: { url: 'https://en.wikipedia.org/wiki/Eiffel_Tower' } }], continue: true };
          const metres = text.match(/\b(3[23]\d)\s*(?:m\b|metres)/)?.[1]; if (!metres) throw new Error('The page did not give a height.');
          return { route: 'chat', reply: 'The Eiffel Tower is ' + metres + ' metres tall, according to Wikipedia.', steps: [], outcome: 'done', continue: false };
        }
        if (options.task === 'tool-verification') return { complete: true, checks: [check('The height was found', 'how tall the Eiffel Tower is', 'The article gives the height', proof(messages, /[^"\\]{12,60}\b3[23]\d\s*(?:m\b|metres)/))] };
        return null;
      },
      async run({ dom, ask, idle, save }) { await dom('document.querySelector("#background-browser").checked = false'); await ask('Search the web for how tall the Eiffel Tower is'); await wait(1500); await idle(); await wait(4500); await save('browser'); }
    };
  },
  voice: ({ out, sound, heard }) => {
    const write = notepad();
    const lines = ['Set a timer for five minutes.', 'Open Notepad and write a shopping list.'].map(text => ({ text, wav: null }));
    return {
      prepare() { for (const line of lines) line.wav = humanVoice(line.text, out); },
      answer: (messages, options) => write(textOf(messages), options),
      async run({ dom, idle, until, save }) {
        // A build machine has no microphone. This one plays the prepared sentences into the app's real voice code.
        await dom(`(() => { const context = new AudioContext(), mic = context.createMediaStreamDestination(), hiss = context.createBufferSource(), noise = context.createBuffer(1, context.sampleRate, context.sampleRate), data = noise.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = (Math.random() - 0.5) * 0.0008; hiss.buffer = noise; hiss.loop = true; hiss.connect(mic); hiss.start();
          navigator.mediaDevices.getUserMedia = async () => mic.stream.clone();
          window.sayToScold = async sound => { const source = context.createBufferSource(); source.buffer = await context.decodeAudioData(Uint8Array.from(atob(sound), c => c.charCodeAt(0)).buffer); source.connect(mic); source.start(); };
          replyVoice = () => null; return context.resume(); })()`);
        await dom('document.querySelector("#talk").click()'); await until('listening', () => dom('document.body.dataset.voice === "listening"')); await wait(900); await dom(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'OK' && b.offsetParent)?.click()`); await wait(900); await save('voice');
        for (const line of lines) {
          heard(line.text); sound(line.wav); await dom('sayToScold(' + JSON.stringify(line.wav.toString('base64')) + ')');
          await wait(wavSeconds(line.wav) * 1000 + 3500); await idle(); await until('the reply', () => dom('!nativeSpeaking')); await wait(2200);
        }
        await wait(2500);
      }
    };
  },
  meeting: ({ out, sound, heard }) => {
    const lines = { due: 'Scold, when is the report due?', budget: 'Can Sara approve two thousand dollars for the launch?', note: 'Scold, write down that the launch is on Friday.', bye: 'Thank you. Scold, you can leave.' }, said = {};
    let room;
    return {
      prepare() {
        for (const [name, text] of Object.entries(lines)) said[name] = humanVoice(text, out);
        const module = require('../../src/meetings/meeting-window'), create = module.createMeetingWindow, ready = serve({ '/': meetingPage });
        module.createMeetingWindow = options => {
          room = create({ ...options, allow: () => true });
          return { ...room, async open(values) {
            const page = await room.open({ ...values, url: await ready + '/' });
            return { ...page, say(id, data) { sound(Buffer.from(data, 'base64')); return page.say(id, data); } };
          } };
        };
      },
      answer(messages, options) {
        const text = textOf(messages);
        if (options.task === 'meeting-reply') return /two thousand/.test(JSON.parse(messages.at(-1).content).lastSaid)
          ? { answer: true, say: 'Sara will decide that. I’ll pass it on.', passOn: 'Can you approve $2,000 for the launch?' }
          : { answer: true, say: 'The report comes on Thursday.', passOn: '' };
        if (options.task === 'meeting-notes') return { title: 'Launch call', summary: 'Omar asked about the report and the launch budget. The report comes on Thursday.', decisions: ['The launch is on Friday.'], actions: [{ task: 'Send the report', owner: 'Sara', due: 'Thursday' }], followUp: '' };
        return text ? null : null;
      },
      async run({ dom, type, until, save }) {
        await dom('document.querySelector("#attend-open").click()'); await until('the meeting window', () => dom('document.querySelector("#attend-dialog").open')); await wait(900);
        await type('#attend-link', 'https://meet.google.com/abc-defg-hij'); await type('#attend-brief', 'The design is finished. The report comes on Thursday.'); await wait(500);
        await dom('document.querySelector("#attend-consent").checked = true'); await wait(700); await dom('document.querySelector("#attend-form").requestSubmit()');
        const page = code => room.controller().evaluate(code), status = () => dom('window.fluffy.meetingAssistant("status")');
        const quiet = async () => { await until('the reply to end', async () => !(await status()).speaking); await wait(1300); };
        await until('the call', async () => (await status()).state === 'in-call', 60000); await until('the introduction', async () => (await status()).speaking); await quiet();
        for (const name of ['due', 'budget', 'note', 'bye']) {
          const before = (await status()).lines.length; heard(lines[name]); sound(said[name]);
          await page('document.querySelector("#caption").textContent = ' + JSON.stringify('Omar: ' + lines[name])); await page('sayAsOther(' + JSON.stringify(said[name].toString('base64')) + ')');
          await wait(wavSeconds(said[name]) * 1000); await until('it to be heard', async () => (await status()).lines.length > before || (await status()).state !== 'in-call');
          if (name === 'bye') break;
          if (name !== 'note') await until('an answer', async () => (await status()).lines.length > before + 1); await wait(600); await quiet();
          await page('document.querySelector("#caption").textContent = ""'); if (name === 'budget') await save('meeting');
        }
        await until('the notes', () => dom('!document.querySelector("#attend-finished").hidden'), 60000); room.stop();
        await dom('document.querySelector("#attend-finished").scrollIntoView({ behavior: "smooth" })'); await wait(5500); await save('meeting-notes');
      }
    };
  },
  classroom: () => {
    let plans = 0, rounds = 0, place = '';
    const commands = ['mkdir lab1 && cd lab1', 'seq 1 10 > numbers.txt', 'wc -l numbers.txt', "awk '{sum += $1} END {print sum}' numbers.txt"];
    const report = 'Commands I used\n\n' + commands.map((line, index) => index + 1 + '. ' + line).join('\n') + '\n\nResults\n\nThe file has 10 lines.\nThe numbers add up to 55.';
    return {
      width: 536,
      async prepare() { place = await serve({ '/': () => fs.readFileSync(path.join(__dirname, 'class.html')) }); },
      answer(messages, options) {
        const text = textOf(messages);
        if (options.task === 'planning') {
          plans++;
          if (plans === 1) return { route: 'tools', reply: 'I’ll read the assignment first.', steps: [{ tool: 'browser_navigate', args: { url: place + '/' } }], continue: true };
          if (plans === 2) return { route: 'tools', reply: 'Opening the lab.', steps: [{ tool: 'browser_click', args: { text: 'Linux basics lab' } }], continue: true };
          if (plans === 3) return { route: 'tools', reply: 'It needs your Ubuntu machine.', steps: [{ tool: 'virtual_machine', args: { action: 'start', name: 'Ubuntu' } }], continue: true };
          if (plans === 4) return { route: 'desktop', reply: 'I’ll do the four steps in Ubuntu.', targetApp: 'Ubuntu [Running]', steps: [], continue: false };
          if (plans > 5) return { route: 'chat', reply: 'Your draft is ready. Check it, then hand it in yourself.', steps: [], outcome: 'done', continue: false };
          return { route: 'tools', reply: 'I’ll write it up for you to check.', steps: [{ tool: 'create_artifact', args: { kind: 'document', title: 'Linux basics lab', body: report } }], continue: false };
        }
        if (options.task === 'desktop-planning') {
          const command = commands[rounds++];
          return command ? { summary: ['Making the folder.', 'Writing the numbers 1 to 10.', 'Counting the lines.', 'Adding the numbers up.'][rounds - 1], status: 'continue', confidence: 'high', actions: [{ type: 'type', text: command }, { type: 'key', key: 'ENTER' }] }
            : { summary: 'The lab is finished in Ubuntu: 10 lines, and the numbers add up to 55.', status: 'done', confidence: 'high', actions: [], evidence: 'The terminal shows 10 numbers.txt and 55.' };
        }
        if (options.task === 'tool-verification') return { complete: true, checks: [check('The write-up exists', 'Write it up in a document', 'Scold made the document', proof(messages, /[^"\\]{0,30}Linux basics lab/))] };
        if (options.task === 'desktop-verification') return { complete: true, checks: [check('The lab is done in Ubuntu', 'Do my Linux lab', 'The terminal shows 10 and 55'), check('It was done in the machine', 'in my Ubuntu machine', 'The Ubuntu window shows the commands')] };
        return null;
      },
      async run({ dom, ask, idle, save }) {
        await dom('document.querySelector("#background-browser").checked = false');
        await ask('Do my Linux lab from class in my Ubuntu machine'); await wait(1500); await idle(180000); await wait(3000); await save('classroom');
        await ask('Write it up in a document for me to check'); await wait(1500); await idle(); await wait(4500); await save('classroom-document');
      }
    };
  }
};
module.exports = { scenes };
