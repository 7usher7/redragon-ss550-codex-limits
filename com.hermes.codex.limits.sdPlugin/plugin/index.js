'use strict';
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const rpc = require('./rpc');
const { createController } = require('./quota');
const { renderPng } = require('./lcd');
const { normalizeAppearance } = require('./appearance');

const SHORT = 'com.hermes.codex.limits.short';
const WEEK = 'com.hermes.codex.limits.week';
const MAX_CFG = 64 * 1024;
const MAX_PAYLOAD = 4 * 1024 * 1024;
const ACTIONS = new Set([SHORT, WEEK]);

class NoCliError extends Error {
  constructor(message) { super(message); this.code = 'NO_CLI'; }
}

function isLocalExe(p) {
  return typeof p === 'string' && /^[A-Za-z]:\\/.test(p) && /\.exe$/i.test(p) &&
    !p.startsWith('\\\\') && path.win32.isAbsolute(p) &&
    path.win32.basename(p).toLowerCase() === 'codex.exe';
}

function resolveExe() {
  const manifestDir = path.dirname(__dirname);
  const cfgPath = path.join(manifestDir, 'config.json');
  let raw = null;
  try {
    const st = fs.lstatSync(cfgPath);
    if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_CFG) throw new NoCliError('bad config');
    raw = fs.readFileSync(cfgPath, 'utf8');
  } catch (e) {
    if (e instanceof NoCliError) throw e;
    if (e && e.code !== 'ENOENT') throw new NoCliError('config unreadable');
  }
  if (raw !== null) {
    let cfg;
    try {
      cfg = JSON.parse(raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw);
    } catch (_) { throw new NoCliError('config parse'); }
    if (!cfg || typeof cfg.exe !== 'string' || !isLocalExe(cfg.exe)) throw new NoCliError('config exe');
    const exe = path.win32.normalize(cfg.exe);
    try { if (!fs.statSync(exe).isFile()) throw new NoCliError('exe missing'); }
    catch (e) { if (e instanceof NoCliError) throw e; throw new NoCliError('exe missing'); }
    return exe;
  }
  throw new NoCliError('config missing');
}

function parsePort(raw) {
  if (typeof raw !== 'string' || !/^[0-9]{1,5}$/.test(raw)) throw new Error('invalid port');
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid port');
  return port;
}

function parseToken(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 128 || !/^[\x21-\x7e]+$/.test(raw)) throw new Error('invalid token');
  return raw;
}

function parseArgs(args) {
  if (!Array.isArray(args)) throw new Error('bad args');
  const isFlag = (a) => typeof a === 'string' && /^-[A-Za-z]+$/.test(a);
  if (args.length === 8 && args.every((a, i) => i % 2 === 0 ? isFlag(a) : typeof a === 'string')) {
    const map = new Map();
    for (let i = 0; i < 8; i += 2) {
      const key = args[i].toLowerCase();
      if (map.has(key)) throw new Error('duplicate flag');
      map.set(key, args[i + 1]);
    }
    const port = parsePort(map.get('-port'));
    const uuid = parseToken(map.get('-pluginuuid'));
    const event = parseToken(map.get('-registerevent'));
    if (!map.has('-info')) throw new Error('missing info');
    return { port, uuid, event };
  }
  if (args.length === 4) {
    parseToken(args[3]);
    return { port: parsePort(args[0]), uuid: parseToken(args[1]), event: parseToken(args[2]) };
  }
  throw new Error('unrecognized args');
}

function defaultRead({ signal } = {}) {
  return rpc.readLimits(resolveExe(), { signal });
}

function sendImage(socket, context, buf) {
  if (!Buffer.isBuffer(buf)) throw new Error('not buffer');
  if (socket.readyState !== 1) return;
  socket.send(JSON.stringify({
    event: 'setImage',
    context,
    payload: { target: 0, image: 'data:image/png;base64,' + buf.toString('base64') }
  }));
}

function sameSettings(a, b) {
  return a.design === b.design && a.font === b.font && a.background === b.background &&
    a.textMode === b.textMode && a.textColor === b.textColor && a.headingColor === b.headingColor;
}

function connect({ port, uuid, event }, { read = defaultRead, WebSocketImpl = WebSocket } = {}) {
  const socket = new WebSocketImpl(`ws://127.0.0.1:${port}`, {
    maxPayload: MAX_PAYLOAD, handshakeTimeout: 10000
  });
  let controller = null;
  let closed = false;
  const visibility = new Map();   // context -> { action, settings }
  const lastTitle = new Map();    // context -> title
  const lastSent = new Map();     // context -> title and appearance

  const cleanup = () => {
    if (closed) return;
    closed = true;
    const c = controller;
    controller = null;
    try { if (c) c.close(); } catch (_) {}
    visibility.clear();
    lastTitle.clear();
    lastSent.clear();
  };

  const setImageFromCache = (context) => {
    const app = visibility.get(context);
    const title = lastTitle.get(context);
    if (!app || !title) return;
    const fingerprint = JSON.stringify([title, app.settings]);
    if (lastSent.get(context) === fingerprint || socket.readyState !== 1) return;
    sendImage(socket, context, renderPng(title, app.settings));
    lastSent.set(context, fingerprint);
  };

  const repaintContext = (context, settings) => {
    const prev = visibility.get(context);
    if (prev && sameSettings(prev.settings, settings)) return;
    if (prev) prev.settings = settings;
    setImageFromCache(context);
  };

  const handleAppear = (context, action, settings) => {
    const model = action === WEEK ? 'week' : 'short';
    const an = normalizeAppearance(settings);
    if (!controller) {
      controller = createController({
        read,
        render: (ctx, title) => {
          lastTitle.set(ctx, title);
          setImageFromCache(ctx);
        }
      });
    }
    visibility.set(context, { action, settings: an });
    controller.appear(context, model);
    setImageFromCache(context);
  };

  socket.on('open', () => {
    if (closed) return;
    try { socket.send(JSON.stringify({ event, uuid })); }
    catch (_) { cleanup(); socket.terminate(); }
  });

  socket.on('message', (data) => {
    if (closed) return;
    let msg;
    try {
      msg = JSON.parse(typeof data === 'string' ? data : Buffer.from(data).toString('utf8'));
    } catch (_) { return; }
    if (!msg || typeof msg !== 'object') return;
    const ev = msg.event;
    const context = msg.context;
    const action = msg.action;
    if (typeof context !== 'string' || context.length === 0 || context.length > 512) return;

    if (ev === 'willAppear' || ev === 'keyDown') {
      if (typeof action !== 'string' || !ACTIONS.has(action)) return;
      try {
        if (ev === 'willAppear') {
          const payloadSettings = msg.payload && typeof msg.payload === 'object' ? msg.payload.settings : undefined;
          handleAppear(context, action, payloadSettings);
        } else {
          if (!controller) return;
          const app = visibility.get(context);
          if (!app || action !== app.action) return;
          controller.press(context);
        }
      } catch (_) {}
    } else if (ev === 'didReceiveSettings') {
      const app = visibility.get(context);
      if (!app) return;
      if (action !== undefined && action !== app.action) return;
      const raw = msg.payload && typeof msg.payload === 'object' ? msg.payload.settings : undefined;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        try { repaintContext(context, normalizeAppearance(raw)); } catch (_) {}
      }
    } else if (ev === 'sendToPlugin') {
      const app = visibility.get(context);
      if (!app) return;
      if (action !== app.action) return;
      const p = msg.payload && typeof msg.payload === 'object' ? msg.payload : null;
      if (!p || p.kind !== 'previewAppearance') return;
      const raw = p.appearance;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        try { repaintContext(context, normalizeAppearance(raw)); } catch (_) {}
      }
    } else if (ev === 'willDisappear' || ev === 'deleteAction') {
      visibility.delete(context);
      lastTitle.delete(context);
      lastSent.delete(context);
      try { if (controller) controller.disappear(context); } catch (_) {}
    }
  });

  socket.on('error', cleanup);
  socket.on('close', cleanup);
  return socket;
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (_) { process.exitCode = 1; return; }
  try { connect(opts); } catch (_) { process.exitCode = 1; }
}

if (require.main === module) main();

module.exports = { parseArgs, connect, defaultRead };
