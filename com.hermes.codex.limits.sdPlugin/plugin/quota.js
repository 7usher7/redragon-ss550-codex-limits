'use strict';

const WINDOWS = { short: 300, week: 10080 };
const NAMES = { short: '5H', week: '7D' };
const STALE_MS = 15 * 60 * 1000;
const MIN_POLL_MS = 10 * 1000;
const POLL_MS = 60 * 1000;
const TICK_MS = 15 * 1000;

function validPct(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
}

function validReset(v) {
  return Number.isSafeInteger(v) && v > 0 && v <= 253402300799 ? v : null;
}

function parseWindow(w) {
  if (!w || typeof w !== 'object') return null;
  if (!validPct(w.usedPercent)) return null;
  return { remaining: 100 - w.usedPercent, resetsAt: validReset(w.resetsAt) };
}

function pickSource(data) {
  const map = data.rateLimitsByLimitId;
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    if (Object.prototype.hasOwnProperty.call(map, 'codex') && map.codex && typeof map.codex === 'object') {
      const b = map.codex;
      return !Array.isArray(b) && (b.limitId == null || b.limitId === 'codex') ? b : null;
    }
  }
  const rl = data.rateLimits;
  if (rl && typeof rl === 'object') {
    const id = rl.limitId;
    if (id === undefined || id === null || id === 'codex') return rl;
  }
  return null;
}

function parseSnapshot(data) {
  const out = { blocked: false, windows: { short: null, week: null } };
  if (!data || typeof data !== 'object') return out;

  const source = pickSource(data);
  if (source) {
    const cands = [source.primary, source.secondary];
    const seen = { short: 0, week: 0 };
    for (const w of cands) {
      if (!w || typeof w !== 'object') continue;
      const mins = w.windowDurationMins;
      if (typeof mins !== 'number' || !Number.isFinite(mins)) continue;
      let key = null;
      if (mins === WINDOWS.short) key = 'short';
      else if (mins === WINDOWS.week) key = 'week';
      if (!key) continue;
      seen[key]++;
      if (seen[key] > 1) { out.windows[key] = null; continue; }
      out.windows[key] = parseWindow(w);
    }
  }

  out.blocked = data.ordinaryUsageAllowed === false || source?.spendControlReached === true;
  return out;
}

function countdown(resetsAt, nowMs) {
  if (resetsAt === null || resetsAt === undefined || typeof resetsAt !== 'number' || !Number.isFinite(resetsAt)) return null;
  const diff = resetsAt * 1000 - nowMs;
  if (!(diff > 0)) return null;
  const totalMin = Math.floor(diff / 60000);
  if (totalMin < 1) return '<1m';
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d >= 1) return `${d}d${String(h).padStart(2, '0')}h`;
  if (h >= 1) return `${h}h${String(m).padStart(2, '0')}m`;
  return `${m}m`;
}

function titleFor(snapshot, key, opts) {
  const o = opts || {};
  const nowMs = o.nowMs !== undefined ? o.nowMs : Date.now();
  const fault = o.fault || null;
  const ageMs = o.ageMs || 0;
  const name = key === 'week' ? NAMES.week : NAMES.short;

  if (fault === 'no-cli') return `${name}\n--\nNO CLI`;
  if (fault === 'login') return `${name}\n--\nLOGIN`;
  if (fault === 'error') return `${name}\n--\nERROR`;
  const win = snapshot && snapshot.windows ? snapshot.windows[key] : null;
  const hasWin = win && typeof win === 'object';
  const cd = hasWin ? countdown(win.resetsAt, nowMs) : null;
  const hasReset = hasWin && win.resetsAt !== null && win.resetsAt !== undefined;
  const expired = hasReset && cd === null;

  const pct = hasWin && !expired ? win.remaining : null;
  const pctStr = pct == null ? '--' : `${pct === 0 || pct === 100 ? pct : Math.max(1, Math.min(99, Math.round(pct)))}%`;
  if (fault === 'stale' && (!hasWin || ageMs >= STALE_MS || expired)) return `${name}\n--\nERROR`;
  if (snapshot?.blocked) return `${name}\n${pctStr}\nBLOCKED`;
  if (!snapshot) return `${name}\n--\nWAIT`;
  if (!hasWin) return `${name}\n--\nN/A`;
  if (fault === 'stale') return `${name}\n${pctStr}\nSTALE`;
  if (expired) return `${name}\n--\nREFRESH`;
  return `${name}\n${pctStr}\n${cd ?? '--'}`;
}

function createController(opts) {
  const read = opts.read;
  const render = opts.render;
  const now = opts.now || Date.now;
  const setIntervalFn = opts.setIntervalFn || setInterval;
  const clearIntervalFn = opts.clearIntervalFn || clearInterval;

  let gen = 0;
  let contexts = new Map();
  let interval = null;
  let inFlight = null;
  let lastAttempt = -Infinity;
  let lastSuccess = null;
  let lastSnapshot = null;
  let lastFault = null;
  let abortCtrl = null;
  let lastRendered = new Map();
  let needsInitial = true;
  let nextAutoAt = Infinity;

  function clearTimers() {
    if (interval !== null) { try { clearIntervalFn(interval); } catch (_) {} interval = null; }
  }

  function abortInFlight() {
    if (abortCtrl) { try { abortCtrl.abort(); } catch (_) {} abortCtrl = null; }
  }

  function renderAll() {
    const nowMs = now();
    const ageMs = lastSuccess !== null ? nowMs - lastSuccess : 0;
    for (const [ctx, key] of contexts.entries()) {
      let title;
      try { title = titleFor(lastSnapshot, key, { nowMs, fault: lastFault, ageMs }); } catch (_) { continue; }
      if (lastRendered.get(ctx) === title) continue;
      try { render(ctx, title); lastRendered.set(ctx, title); } catch (_) {}
    }
  }

  function poll() {
    if (!read || contexts.size === 0) return Promise.resolve();
    if (inFlight) return inFlight;
    const nowMs = now();
    if (nowMs - lastAttempt < MIN_POLL_MS) return Promise.resolve();
    lastAttempt = nowMs;
    needsInitial = false;
    const myGen = gen;
    abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const signal = abortCtrl ? abortCtrl.signal : undefined;
    const p = Promise.resolve().then(() => myGen === gen ? read({ signal }) : null);
    inFlight = p.then((data) => {
      if (myGen !== gen) return;
      inFlight = null;
      abortCtrl = null;
      if (!data || typeof data.rateLimits !== 'object' || data.rateLimits === null || Array.isArray(data.rateLimits)) {
        recordFault();
      } else {
        lastSnapshot = parseSnapshot(data);
        lastSuccess = now();
        lastFault = null;
      }
      renderAll();
    }, (e) => {
      if (myGen !== gen) return;
      inFlight = null;
      abortCtrl = null;
      recordFault(e);
      renderAll();
    });
    return inFlight;
  }

  function recordFault(e) {
    const c = e && typeof e === 'object' ? e.code : null;
    if (c === 'NO_CLI' || c === 'LOGIN') {
      lastSnapshot = null;
      lastSuccess = null;
      lastFault = c === 'LOGIN' ? 'login' : 'no-cli';
    } else lastFault = lastSnapshot ? 'stale' : 'error';
  }

  function ensureInterval() {
    if (contexts.size === 0) { clearTimers(); return; }
    if (interval === null) interval = setIntervalFn(() => { tick(); }, TICK_MS);
  }

  function tick() {
    if (contexts.size === 0) return;
    const nowMs = now();
    renderAll();
    let due = needsInitial;
    if (lastSnapshot) {
      for (const k of Object.keys(lastSnapshot.windows || {})) {
        const w = lastSnapshot.windows[k];
        if (w?.resetsAt && lastAttempt < w.resetsAt * 1000 && nowMs >= w.resetsAt * 1000) due = true;
      }
    }
    if (nowMs >= nextAutoAt && (inFlight || nowMs - lastAttempt >= MIN_POLL_MS)) {
      // Anchor automatic refresh to the first visible key, not manual presses.
      nextAutoAt += (Math.floor((nowMs - nextAutoAt) / POLL_MS) + 1) * POLL_MS;
      due = true;
    }
    if (due) poll();
  }

  function appear(context, key) {
    const wasHidden = contexts.size === 0;
    contexts.set(context, key === 'week' ? 'week' : 'short');
    if (wasHidden) nextAutoAt = now() + POLL_MS;
    ensureInterval();
    renderAll();
    if (wasHidden) {
      poll();
    }
  }

  function disappear(context) {
    contexts.delete(context);
    lastRendered.delete(context);
    if (contexts.size === 0) {
      gen++;
      abortInFlight();
      inFlight = null;
      clearTimers();
      lastSnapshot = null;
      lastSuccess = null;
      lastFault = null;
      needsInitial = true;
      nextAutoAt = Infinity;
    }
  }

  function press(context) {
    return contexts.has(context) ? poll() : Promise.resolve();
  }

  function close() {
    gen++;
    contexts.clear();
    lastRendered.clear();
    abortInFlight();
    inFlight = null;
    clearTimers();
    nextAutoAt = Infinity;
  }

  function refresh() {
    return poll();
  }

  return { appear, disappear, press, close, refresh, tick };
}

module.exports = { WINDOWS, parseSnapshot, countdown, titleFor, createController };
