'use strict';
// A small pretend computer. Tools change its state and fail the way real ones do, so a
// whole task can be scored by what is true at the end and not by how the plan reads.
const { matchWindows } = require('../pc-control');
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const refuse = text => Error(text + ' No action was run. Correct the target or arguments using the visible controls.');
function createWorld({ pages = {}, search = null, files = {}, mail = [], events = [], sources = [], apps = [], start = '', state = {}, pc = {} } = {}) {
  const world = { state: { ...state }, url: start, files: { ...files }, mail, events: [...events], sent: [], opened: [], artifacts: [], clipboard: '', typed: [], calls: [],
    pc: { volume: 50, muted: false, brightness: 80, battery: 64, plugged: false, dark: false, windows: [], ...pc } };
  const page = () => {
    const make = pages[world.url];
    if (!make) throw Error('No page is open in the managed browser.');
    return { title: '', text: '', buttons: [], links: [], fields: [], ...(typeof make === 'function' ? make(world) : make) };
  };
  const shown = () => {
    const now = page();
    return { url: world.url, title: now.title, text: now.text, buttons: now.buttons.map(item => item.text), links: now.links.map(item => ({ text: item.text, url: item.url })),
      fields: now.fields.map(({ label, type = 'text', options, blocked }) => ({ label, type, value: blocked ? undefined : world.state['field:' + label] || '', ...(options ? { options } : {}), ...(blocked ? { blocked: true } : {}) })) };
  };
  const press = item => { const before = JSON.stringify([world.url, world.state, shown()]); if (item.url) world.url = item.url; item.act?.(world); return JSON.stringify([world.url, world.state, shown()]) !== before; };
  const tools = {
    browser_start: () => ({ started: true }),
    browser_search: ({ query }) => {
      const found = typeof search === 'function' ? search(String(query), world) : search || [];
      return { page: { url: 'https://search.example/?q=' + encodeURIComponent(query), title: 'Search', text: found.map(item => item.text + ' ' + item.snippet).join('\n') || 'No results.', buttons: [], fields: [], links: found.map(({ text, url }) => ({ text, url })) } };
    },
    browser_navigate: ({ url }) => {
      const key = Object.keys(pages).find(item => same(item.replace(/\/$/, ''), String(url).replace(/\/$/, '')));
      if (!key) throw Error('The page could not be loaded: net::ERR_NAME_NOT_RESOLVED');
      const before = world.url; world.url = key;
      try { return shown(); } catch (error) { world.url = before; throw error; }
    },
    browser_read_page: () => shown(),
    browser_click: ({ text, index }) => {
      const now = page(), all = [...now.buttons, ...now.links], item = text ? all.find(entry => same(entry.text, text)) : now.links[index];
      if (now.covered && !now.covered.includes(item?.text)) throw refuse('“' + text + '” is covered by another element (“' + now.covered[0] + '”).');
      if (!item) throw refuse('No visible control matches “' + text + '”.');
      // The real browser also hands back the page as it is after the click.
      const changed = press(item);
      return { clicked: item.text, changed, url: world.url, page: shown() };
    },
    browser_type: ({ text, label }) => {
      const field = page().fields.find(entry => !label || same(entry.label, label));
      if (!field) throw refuse('No visible field matches “' + label + '”.');
      if (field.blocked) throw refuse('That field is protected.');
      if (field.options && !field.options.some(option => same(option, text))) throw refuse('“' + text + '” is not an option. Options: ' + field.options.join(', ') + '.');
      world.state['field:' + field.label] = text; world.typed.push(text);
      return { typed: true, field: field.label, verified: true };
    },
    browser_press_key: ({ key }) => {
      const submit = /enter/i.test(key) && page().submit;
      return { pressed: key, changed: submit ? press({ act: submit }) : false };
    },
    browser_scroll: () => ({ changed: false, atTop: true, atBottom: true }),
    browser_tabs: () => [{ id: 't1', url: world.url }],
    research_sources: () => sources,
    find_apps: ({ query }) => apps.filter(name => name.toLowerCase().includes(String(query).toLowerCase())).map(name => ({ name, appId: name + '!App' })),
    open_app: ({ name }) => {
      if (apps.length && !apps.some(item => same(item, name))) throw refuse('No installed app is named “' + name + '”.');
      world.opened.push(name); return { opened: name };
    },
    // Answers in the words of pc-control.js.
    pc_control: ({ action, target = '', value }) => {
      const pc = world.pc, changed = message => ({ message, changed: true });
      const level = now => /^[+-]/.test(String(value)) ? Math.max(0, Math.min(100, now + Number(value))) : Number(String(value).replace('%', ''));
      if (action === 'windows') return { message: pc.windows.length + ' windows are open.', windows: pc.windows.map(({ title, program, state = 'normal' }) => ({ title, program, state })) };
      if (action === 'status') return { message: 'Battery ' + pc.battery + '%' + (pc.plugged ? ', charging' : ', not plugged in') + '. Volume ' + pc.volume + '%.', battery: pc.battery + '%', plugged: pc.plugged, volume: pc.volume, muted: pc.muted, dark: pc.dark };
      if (action === 'volume') { pc.volume = level(pc.volume); pc.muted = false; return changed('The volume is at ' + pc.volume + ' percent.'); }
      if (action === 'mute' || action === 'unmute') { pc.muted = action === 'mute'; return changed('The sound is ' + (pc.muted ? 'off.' : 'on.')); }
      if (action === 'brightness') { pc.brightness = level(pc.brightness); return changed('The brightness is at ' + pc.brightness + ' percent.'); }
      if (action === 'dark_mode' || action === 'light_mode') { pc.dark = action === 'dark_mode'; return changed('Windows uses ' + (pc.dark ? 'dark' : 'light') + ' colours now.'); }
      if (!['focus', 'minimize', 'maximize', 'restore', 'close', 'snap_left', 'snap_right', 'snap_top', 'snap_bottom'].includes(action)) throw refuse('The ' + action + ' action is not available here.');
      const list = pc.windows.map((item, index) => ({ ...item, handle: String(index) })), found = matchWindows(list, target).map(item => pc.windows[Number(item.handle)]);
      const names = items => items.map(item => '“' + item.title + '”').join(', ');
      if (!found.length) throw refuse('No open window matches “' + target + '”. Open windows: ' + names(pc.windows) + '.');
      if (action === 'close' && found.length > 1 && !/^all\b/i.test(target)) throw refuse('Several windows match “' + target + '”: ' + names(found) + '. Name one of them.');
      const item = found[0];
      if (action !== 'close') { item.place = action; return changed('“' + item.title + '” ' + action.replace('_', ' ') + ' done.'); }
      if (item.unsaved) return { message: '“' + item.title + '” did not close yet. It is probably asking about unsaved work.', complete: false };
      pc.windows = pc.windows.filter(entry => !found.includes(entry)); return changed('“' + item.title + '” is closed.');
    },
    open_url: ({ url }) => { world.opened.push(url); return { opened: url }; },
    read_folder_file: ({ name }) => {
      const key = Object.keys(world.files).find(item => same(item, name));
      if (!key) throw Error('“' + name + '” is not in the selected folder. Files here: ' + Object.keys(world.files).join(', ') + '.');
      return 'File: ' + key + '\n' + world.files[key];
    },
    write_folder_file: ({ name, content }) => { world.files[name] = content; return { saved: name, characters: content.length }; },
    write_clipboard: ({ text }) => { world.clipboard = text; return { characters: text.length }; },
    read_clipboard: () => world.clipboard,
    create_artifact: args => { world.artifacts.push(args); return { saved: args.title, kind: args.kind, verified: true }; },
    connector_read: ({ name, query }) => name === 'gcalendar' ? world.events : name === 'gmail' ? (/sent/i.test(query) ? world.sent.filter(item => item.name === 'gmail') : world.mail) : [],
    connector_write: args => {
      if (args.name === 'gcalendar') world.events.push({ title: args.title, start: args.start, end: args.end });
      world.sent.push({ ...args });
      return { saved: true, id: 'item-' + world.sent.length, ...args };
    }
  };
  // faults: { tool, on, times, message, after } fail a matching call; after also lets it take effect.
  world.faults = [];
  world.run = step => {
    world.calls.push(step);
    if (!tools[step.tool]) throw refuse('The ' + step.tool + ' tool is not available here.');
    const fault = world.faults.find(item => item.times !== 0 && item.tool === step.tool && (!item.on || JSON.stringify(step.args).includes(item.on)));
    if (fault) { fault.times = (fault.times ?? 1) - 1; if (fault.after) tools[step.tool](step.args || {}); throw Error(fault.message); }
    return tools[step.tool](step.args || {});
  };
  return world;
}
module.exports = { createWorld };
