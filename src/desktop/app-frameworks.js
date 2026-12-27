'use strict';
// What each kind of Windows app tells about itself, so the model picks the way that works there.
const office = { winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', outlook: 'Outlook', onenote: 'OneNote' };
const kinds = {
  Chrome: ['Electron or Chromium app', 'Its controls come from a web page. Links and buttons may have no name; use the picture for those. After typing in a search box, press ENTER.'],
  Gecko: ['Firefox', 'Its controls come from a web page. Use the picture for controls without a name.'],
  XAML: ['modern Windows app', 'Its controls are named. Lists load as you scroll, so scroll when an item is missing.'],
  WPF: ['WPF app', 'Its controls are usually named. List rows may need a double-click to open.'],
  WinForm: ['classic Windows app', 'Its controls are named and work directly.'],
  Win32: ['classic Windows app', 'Menus open with ALT and the underlined letter. Toolbars may have no names; use the picture.'],
  DirectUI: ['Windows system view', 'Open an item with a double-click or ENTER.']
};
function describeApp({ framework = '', program = '' } = {}, elements = []) {
  const suite = office[String(program).toLowerCase()];
  const known = suite ? ['Microsoft Office ' + suite, 'Keyboard shortcuts are the most reliable way here, for example CTRL+S. ALT shows the ribbon keys. The page itself is one document, not single controls.'] : kinds[framework];
  if (!known) return '';
  const usable = (Array.isArray(elements) ? elements : []).filter(item => /button|edit|combobox|checkbox|radiobutton|menuitem|tabitem|listitem|hyperlink|slider|spinner|document/i.test(item.role || '')).length;
  return known[0] + '. ' + known[1] + (usable < 4 ? ' It lists very few controls right now, so rely on the picture and the pointer.' : '');
}
module.exports = { describeApp };
