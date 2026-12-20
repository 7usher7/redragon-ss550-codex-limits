(function () {
  'use strict';

  const ACTIONS = new Set(['com.hermes.codex.limits.short', 'com.hermes.codex.limits.week']);
  const DESIGNS = new Set(['bar', 'bar-wide', 'ring', 'minimal']);
  const FONTS = new Set(['pixel', 'rounded', 'mono']);
  const TEXT_MODES = new Set(['default', 'limit', 'custom']);
  const HEX = /^#[0-9a-f]{6}$/i;
  const DEFAULT = '#0a1a30';
  const DEFAULT_TEXT = '#ffffff';
  const DEFAULT_HEADING = '#78beeb';
  const field = id => document.getElementById(id);
  const options = field('options');
  const design = field('design'), font = field('font');
  const color = field('background'), hex = field('hex');
  const textMode = field('text-mode'), textPicker = field('text-picker'), textHex = field('text-hex');
  const textRow = field('text-color-row');
  const headingPicker = field('heading-picker'), headingHex = field('heading-hex'), headingReset = field('heading-reset');
  const reset = field('reset'), status = field('status');
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const token = v => typeof v === 'string' && v.length > 0 && v.length <= 512;
  let connection = null;
  let saved = Object.create(null);

  function normalize(value) {
    const tc = typeof value?.textColor === 'string' && HEX.test(value.textColor) ? value.textColor.toLowerCase() : DEFAULT_TEXT;
    return {
      design: DESIGNS.has(value?.design) ? value.design : 'bar',
      font: FONTS.has(value?.font) ? value.font : 'pixel',
      background: typeof value?.background === 'string' && HEX.test(value.background) ? value.background.toLowerCase() : '',
      textMode: TEXT_MODES.has(value?.textMode) ? value.textMode : 'default',
      textColor: tc,
      headingColor: typeof value?.headingColor === 'string' && HEX.test(value.headingColor) ? value.headingColor.toLowerCase() : ''
    };
  }
  function display(value) {
    const s = normalize(value);
    design.value = s.design;
    font.value = s.font;
    hex.value = s.background;
    color.value = s.background || DEFAULT;
    textMode.value = s.textMode;
    textHex.value = s.textColor;
    textPicker.value = s.textColor;
    textRow.hidden = s.textMode !== 'custom';
    headingHex.value = s.headingColor;
    headingPicker.value = s.headingColor || (s.textMode === 'custom' ? s.textColor : DEFAULT_HEADING);
  }
  function message(text) { status.textContent = text; }
  function send(c, value) {
    if (connection !== c || c.ws.readyState !== 1) return false;
    try { c.ws.send(JSON.stringify(value)); return true; } catch (_) { return false; }
  }
  function receive(value) {
    if (!object(value)) return false;
    saved = Object.assign(Object.create(null), value);
    display(saved);
    options.disabled = false;
    message('Quota refreshes automatically every minute.');
    return true;
  }
  function commit(change) {
    if (options.disabled) return;
    const appearance = normalize(Object.assign(Object.create(null), saved, change));
    const c = connection;
    const payload = Object.assign(Object.create(null), saved, appearance);
    if (!c || !send(c, { event:'setSettings', context:c.uuid, payload })) {
      display(saved);
      message('Not saved: disconnected.');
      return;
    }
    saved = payload;
    display(appearance);
    if (c.context) send(c, { event:'sendToPlugin', action:c.action, context:c.context, payload:{kind:'previewAppearance',appearance} });
    message('Appearance saved for this key.');
  }
  function commitColor(key, raw) {
    const value = raw.trim();
    if (!((key === 'background' || key === 'headingColor') && value === '') && !HEX.test(value)) {
      message('Enter a color as #RRGGBB.'); return;
    }
    commit({ [key]: value });
  }
  design.addEventListener('change', () => commit({design: design.value}));
  font.addEventListener('change', () => commit({font: font.value}));
  color.addEventListener('change', () => commitColor('background', color.value));
  hex.addEventListener('change', () => commitColor('background', hex.value));
  hex.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); hex.blur(); } });
  textMode.addEventListener('change', () => commit({textMode: textMode.value}));
  textPicker.addEventListener('change', () => commitColor('textColor', textPicker.value));
  textHex.addEventListener('change', () => commitColor('textColor', textHex.value));
  textHex.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); textHex.blur(); } });
  headingPicker.addEventListener('change', () => commitColor('headingColor', headingPicker.value));
  headingHex.addEventListener('change', () => commitColor('headingColor', headingHex.value));
  headingHex.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); headingHex.blur(); } });
  headingReset.addEventListener('click', () => commit({headingColor: ''}));
  reset.addEventListener('click', () => commit({background: ''}));
  display(saved);

  function connect(port, uuid, event, _app, infoJson) {
    let info;
    try { info = typeof infoJson === 'string' ? JSON.parse(infoJson) : infoJson; } catch (_) { return; }
    if (!object(info) || !ACTIONS.has(info.action) || !token(uuid) || !token(event)) return;
    if (!['string','number'].includes(typeof port) || !/^\d{1,5}$/.test(String(port))) return;
    const p = Number(port);
    if (p < 1 || p > 65535) return;
    if (connection) { try { connection.ws.close(); } catch (_) {} }
    connection = null;
    saved = Object.create(null);
    display(saved);
    options.disabled = true;
    message('Waiting for Redragon Stream Station…');
    let ws;
    try { ws = new WebSocket(`ws://127.0.0.1:${p}`); } catch (_) { message('Could not connect.'); return; }
    const c = { ws, uuid, event, action:info.action, context:token(info.context) ? info.context : null };
    connection = c;
    ws.addEventListener('open', () => {
      if (!send(c,{ event, uuid })) return;
      if (!receive(info.payload?.settings)) message('Waiting for key settings…');
      send(c,{ event:'getSettings', context:uuid });
    });
    ws.addEventListener('message', evt => {
      if (connection !== c || typeof evt.data !== 'string' || evt.data.length > 65536) return;
      let msg;
      try { msg = JSON.parse(evt.data); } catch (_) { return; }
      if (msg?.event !== 'didReceiveSettings') return;
      if (msg.context != null && msg.context !== c.uuid && msg.context !== c.context) return;
      if (msg.action != null && msg.action !== c.action) return;
      receive(msg.payload?.settings);
    });
    function disconnected() {
      if (connection !== c) return;
      options.disabled = true;
      message('Disconnected. Reopen this key’s settings.');
    }
    ws.addEventListener('close', disconnected);
    ws.addEventListener('error', disconnected);
  }

  window.connectElgatoStreamDeckSocket = window.connectSocket = connect;
})();
