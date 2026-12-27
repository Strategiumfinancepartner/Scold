'use strict';
// Window titles are hints only. The user selects the target and approves its preview.
function normalizeWindowName(value) {
  return String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function windowsNamed(windows, target) {
  const query=normalizeWindowName(target);
  if (!query || query.length<2) return [];
  const words=query.split(' ');
  return (Array.isArray(windows)?windows:[]).filter(item=>{
    const title=normalizeWindowName(item.name);
    return item.id && !String(item.id).startsWith('screen:') && words.every(word=>(' '+title+' ').includes(' '+word+' '));
  });
}
function suggestWindow(windows, target) {
  const matches=windowsNamed(windows,target);
  return matches.length===1 ? matches[0].id : '';
}
const targets={normalizeWindowName,windowsNamed,suggestWindow};
if (typeof module==='object' && module.exports) module.exports=targets;
else globalThis.ScoldWindowTargets=targets;
