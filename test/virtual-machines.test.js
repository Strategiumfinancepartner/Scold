'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createVirtualMachines } = require('../src/main/virtual-machines'), { terminalReviews } = require('../src/main/terminal-safety');
const risk = require('../src/tasks/action-risk'), { buildInstructions } = require('../src/ai/planner-instructions'), { validStep } = require('../src/ai/plan-validation');
const ubuntu = '"Ubuntu" {11111111-1111-1111-1111-111111111111}\r\n', kali = '"Kali lab" {22222222-2222-2222-2222-222222222222}\r\n';
function machines({ running = '', hyper = '[]', wsl = '' } = {}) {
  const calls = [], opened = [];
  return { calls, opened, vm: createVirtualMachines({ platform: 'win32', env: {}, open: (...args) => opened.push(args), run: async (file, args) => {
    calls.push([file, ...args].join(' '));
    if (/VBoxManage/.test(file)) return args[1] === 'runningvms' ? running : args[1] === 'vms' ? ubuntu + kali : '';
    if (/powershell/.test(file)) { if (hyper instanceof Error) throw hyper; return hyper; }
    return wsl;
  } }) };
}
test('lists VirtualBox, Hyper-V and Linux in Windows together', async () => {
  const { vm } = machines({ running: ubuntu, hyper: '[{"name":"Debian","id":"33333333-3333-3333-3333-333333333333","running":false}]', wsl: 'Ubuntu-24.04\r\ndocker-desktop\r\n' });
  assert.deepEqual((await vm.list()).machines.map(item => [item.name, item.kind, item.running]),
    [['Ubuntu', 'virtualbox', true], ['Kali lab', 'virtualbox', false], ['Debian', 'hyperv', false], ['Ubuntu-24.04', 'wsl', true]]);
});
test('starts one machine by its id and names its window', async () => {
  const { vm, calls } = machines();
  assert.equal((await vm.start('kali')).window, 'Kali lab [Running]');
  assert.match(calls.at(-1), /startvm 22222222-2222-2222-2222-222222222222 --type gui$/);
  const running = machines({ running: ubuntu }); assert.equal((await running.vm.start('Ubuntu')).alreadyRunning, true);
  assert.ok(!running.calls.some(call => /startvm/.test(call)));
});
test('opens a Hyper-V machine in its own window', async () => {
  const { vm, opened } = machines({ hyper: '[{"name":"Debian","id":"33333333-3333-3333-3333-333333333333","running":true}]' });
  assert.equal((await vm.start('debian')).window, 'Debian Virtual Machine Connection');
  assert.deepEqual(opened, [['vmconnect.exe', ['localhost', '-G', '33333333-3333-3333-3333-333333333333']]]);
});
test('never guesses between machines and explains a refusal', async () => {
  await assert.rejects(machines({ wsl: 'Ubuntu-24.04' }).vm.start('arch'), /Available: Ubuntu, Kali lab, Ubuntu-24.04/);
  await assert.rejects(machines().vm.start('b'), /No virtual machine has that name|Several/);
  await assert.rejects(machines().vm.start(''), /No virtual machine/);
  assert.match((await machines({ hyper: new Error('You do not have the required permission') }).vm.list()).note, /does not let this account/);
  await assert.rejects(createVirtualMachines({ platform: 'linux' }).list(), /only be controlled on Windows/);
});
test('commands in a virtual machine are reviewed like in a terminal', () => {
  const run = text => terminalReviews([{ type: 'type', text }, { type: 'key', key: 'ENTER' }], true);
  assert.equal(run('ls -l')[0].command, 'ls -l'); assert.equal(run('ls -l')[0].targetName, 'Virtual machine');
  assert.equal(run('sudo reboot')[0].kind, 'blocked');
  assert.equal(terminalReviews([{ type: 'right_click', x: 1, y: 1 }], true).length, 0);
  assert.equal(terminalReviews([{ type: 'right_click', x: 1, y: 1 }]).length, 1);
});
test('handing in always asks, even with the other questions turned off', () => {
  for (const label of ['Turn in', 'Hand in', 'Mark as done', 'Submit assignment']) {
    assert.equal(risk.classifyControl({ label }), 'handin'); assert.equal(risk.mustAsk('handin', { askIrreversible: false }), true);
  }
  assert.equal(risk.classifyControl({ label: 'Turn in late work policy', href: 'https://x.test' }), null);
  assert.equal(risk.labelRisk('Send'), 'send');
});
test('the planner knows the tool and the Classroom rules', () => {
  const plain = buildInstructions({ windows: true, task: 'Open Notepad' }), guide = buildInstructions({ windows: true, task: 'Do my Linux homework in Ubuntu' });
  assert.match(plain, /virtual_machine\(\{action/); assert.match(plain, /Hand in school work only when/);
  assert.doesNotMatch(plain, /forbid AI help/); assert.match(guide, /forbid AI help/); assert.match(guide, /never do the work on Windows instead/);
  assert.doesNotMatch(buildInstructions({ windows: false }), /virtual_machine/);
  assert.ok(validStep({ tool: 'virtual_machine', args: { action: 'start', name: 'Ubuntu' } })); assert.ok(!validStep({ tool: 'virtual_machine', args: { action: 'start' } }));
});
test('a fact far down a long page still reaches the answer check', () => {
  const { compactPageObservation } = require('../src/main/page-observation');
  const text = 'Menu and links. '.repeat(300) + 'The tower is 330 metres (1,083 ft) tall.' + ' More history.'.repeat(300);
  const item = 'Read page: ' + JSON.stringify({ title: 'Tower', url: 'https://x.test', headings: [], fields: [], buttons: [], links: [], text });
  assert.doesNotMatch(compactPageObservation(item, 2500), /330 metres/);
  const seen = compactPageObservation(item, 2500, 'The tower is 330 metres tall.');
  assert.match(seen, /The tower is 330 metres/); assert.ok(seen.length <= 2500);
});
