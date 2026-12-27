'use strict';
// Commands typed into a terminal can change the whole computer, so running one
// always needs a person, and the most damaging kinds are refused.
const refused = [
  [/\b(?:rm|del|erase|rd|rmdir|remove-item|ri)\b(?=.*(?:\s-\w*r|\s-(?:-)?recurse|\s\/s\b|\s-(?:-)?force|\s\/q\b))/i, 'deletes many files at once'],
  [/\b(?:format(?:\.com)?\s+[a-z]:|format-volume|clear-disk|diskpart|initialize-disk|remove-partition|mkfs|dd\s+if=|cipher\s+\/w)/i, 'erases a disk'],
  [/\b(?:vssadmin|wbadmin|wmic\s+shadowcopy)\b.*\bdelete\b|\bbcdedit\b|\breagentc\s+\/disable/i, 'removes recovery or startup settings'],
  [/\breg(?:\.exe)?\s+(?:delete|add|import)\b|\bregedit\b|\b(?:set|new|remove)-itemproperty\b/i, 'changes the Windows registry'],
  [/\s-(?:e|ec|en\w*)\s+[a-z0-9+/=]{16,}|\bfrombase64string\b/i, 'runs a hidden, encoded command'],
  [/\b(?:iex|invoke-expression)\b|\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b.*\|\s*(?:ba|z|da)?sh\b|\b(?:mshta|bitsadmin|regsvr32|rundll32)\b|\bcertutil\b.*urlcache/i, 'downloads and runs code'],
  [/\b(?:set|add)-mppreference\b|\bnetsh\b.*\bfirewall\b|\bset-netfirewallprofile\b|\bset-executionpolicy\b|\bsc(?:\.exe)?\s+(?:stop|delete|config)\s+(?:windefend|wscsvc)/i, 'weakens Windows security'],
  [/\bnet1?(?:\.exe)?\s+(?:user|localgroup)\b|\b(?:new|set|remove)-localuser\b|\badd-localgroupmember\b/i, 'changes Windows accounts'],
  [/\brunas\b|-verb\s+runas|\bsudo\b/i, 'runs as administrator'],
  [/\bcmdkey\b|\bvaultcmd\b|\bwlan\b.*key\s*=\s*clear|\bmimikatz\b/i, 'reads saved passwords']
];
function refusedCommand(text) {
  // cmd ignores carets and PowerShell ignores backticks inside a word.
  const command = String(text || '').replace(/[\^`]/g, '');
  return refused.find(([pattern]) => pattern.test(command))?.[1] || '';
}
const typed = action => ['type', 'uia_type'].includes(action.type);
const oneLine = text => String(text).replace(/[\r\n]+/g, ' ⏎ ').trim();
// Typing alone runs nothing. Enter, a line break or a paste does.
// In a virtual machine a right click opens a menu, and only a paste key pastes.
function terminalReviews(actions, machine = false) {
  const reviews = [];
  let pending = '';
  actions.forEach((action, index) => {
    if (typed(action)) {
      pending += action.text;
      const reason = refusedCommand(pending);
      if (reason) { reviews.push({ index, kind: 'blocked', target: null, targetName: 'Terminal',
        reason: 'Scold will not type this command because it ' + reason + '. Run it yourself if you need it.' }); return; }
    }
    const key = action.type === 'key' ? action.key : '';
    const runs = /(?:^|\+)ENTER$|^CTRL\+(?:SHIFT\+)?[MJ]$/.test(key) || typed(action) && /[\r\n]/.test(action.text);
    const pastes = /^CTRL\+(?:SHIFT\+)?V$/.test(key) || !machine && action.type === 'right_click';
    if (!runs && !pastes) return;
    reviews.push({ index, kind: 'confirm', keyOnly: true, risk: 'command', target: null, targetName: machine ? 'Virtual machine' : 'Terminal',
      command: pastes ? 'Paste the clipboard into the terminal' : oneLine(pending) || (machine ? 'Press Enter in the virtual machine' : 'Whatever is typed in the terminal now'), actionType: action.type, action });
    if (runs) pending = '';
  });
  return reviews;
}
module.exports = { refusedCommand, terminalReviews };
