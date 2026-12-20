'use strict';
const child_process = require('child_process');
const os = require('os');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const MAX_BYTES = 1024 * 1024;

function fail(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

function validateExe(exe) {
  if (typeof exe !== 'string' || !exe) throw fail('NO_CLI', 'invalid executable');
  if (/^\\\\/.test(exe) || /^\/\//.test(exe)) throw fail('NO_CLI', 'UNC path rejected');
  if (/[&|<>^]/.test(exe)) throw fail('NO_CLI', 'shell metacharacters rejected');
  if (process.platform === 'win32') {
    if (!path.win32.isAbsolute(exe) || !/^[A-Za-z]:[\\/]/.test(exe) || path.extname(exe).toLowerCase() !== '.exe') {
      throw fail('NO_CLI', 'invalid win32 exe path');
    }
  } else if (!path.posix.isAbsolute(exe)) {
    throw fail('NO_CLI', 'exe must be absolute');
  }
}

function isAbortSignal(s) {
  return s && typeof s === 'object' && typeof s.aborted === 'boolean' &&
    typeof s.addEventListener === 'function' && typeof s.removeEventListener === 'function';
}

function readLimits(exe, { timeoutMs = 10000, signal, spawnImpl = child_process.spawn } = {}) {
  return new Promise((resolve, reject) => {
    try { validateExe(exe); } catch (e) { return reject(e); }
    if (signal !== undefined && !isAbortSignal(signal)) {
      return reject(fail('ERROR', 'invalid signal'));
    }
    if (signal && signal.aborted) return reject(fail('CANCELLED', 'cancelled'));

    let child = null, settled = false, bufSize = 0;
    const dec = new StringDecoder('utf8');
    let buf = '';
    let stage = 'init';
    let timer = null, outcome = null, childClosed = false, closeTimer = null;

    const settle = () => {
      if (closeTimer) clearTimeout(closeTimer);
      const [err, val] = outcome;
      err ? reject(err) : resolve(val);
    };

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      outcome = [err, val];
      if (!child || childClosed) return settle();
      closeTimer = setTimeout(() => { outcome = [fail('ERROR', 'process did not close')]; settle(); }, 1000);
      try { child.kill('SIGKILL'); } catch (_) {}
    };
    const onAbort = () => finish(fail('CANCELLED', 'cancelled'));

    try {
      child = spawnImpl(exe, ['app-server', '--listen', 'stdio://'], {
        stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, shell: false, cwd: os.tmpdir()
      });
    } catch (e) { return finish(fail('NO_CLI', 'spawn failed')); }

    timer = setTimeout(() => finish(fail('TIMEOUT', 'timeout')), timeoutMs);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    child.on('error', () => finish(fail('NO_CLI', 'spawn error')));
    child.once('close', () => {
      childClosed = true;
      if (settled) settle();
      else finish(fail('ERROR', 'process exited early'));
    });
    if (child.stdin) {
      child.stdin.on('error', () => finish(fail('ERROR', 'stdin error')));
      if (typeof child.stdin.on === 'function') child.stdin.on('close', () => finish(fail('ERROR', 'stdin closed')));
    } else { return finish(fail('ERROR', 'no stdin')); }
    if (child.stdout) {
      child.stdout.on('error', () => finish(fail('ERROR', 'stdout error')));
      child.stdout.on('data', onData);
    } else { return finish(fail('ERROR', 'no stdout')); }

    const send = (obj) => {
      if (settled) return;
      try { child.stdin.write(JSON.stringify(obj) + '\n'); }
      catch (_) { finish(fail('ERROR', 'write failed')); }
    };

    function onData(chunk) {
      if (settled) return;
      bufSize += chunk.length;
      if (bufSize > MAX_BYTES) return finish(fail('ERROR', 'response too large'));
      buf += dec.write(chunk);
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) handleLine(line);
        if (settled) return;
      }
    }

    function parseLine(line) {
      let msg;
      try { msg = JSON.parse(line); } catch (_) { finish(fail('ERROR', 'malformed JSON')); return null; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) { finish(fail('ERROR', 'malformed response')); return null; }
      if (!('id' in msg) && typeof msg.method === 'string') return null;
      const expected = stage === 'init' ? 1 : stage === 'account' ? 2 : 3;
      if (msg.id !== expected) return null;
      const hasResult = Object.prototype.hasOwnProperty.call(msg, 'result');
      const hasError = Object.prototype.hasOwnProperty.call(msg, 'error') && msg.error != null;
      if (hasResult === hasError) { finish(fail('ERROR', 'malformed response')); return null; }
      if (hasError) {
        const err = msg.error;
        const code = err && typeof err === 'object' ? String(err.code || err.type || '') : '';
        const msgText = err && typeof err === 'object' ? String(err.message || '') : '';
        if (code === '401' || /unauthori[sz]ed|not.?authenticated|login.?required|signed.?out/i.test(code + ' ' + msgText)) {
          finish(fail('LOGIN', 'login required'));
        } else {
          finish(fail('ERROR', 'rpc error'));
        }
        return null;
      }
      return msg;
    }

    function handleLine(line) {
      const msg = parseLine(line);
      if (!msg || settled) return;
      if (stage === 'init' && msg.id === 1) {
        if (!msg.result || typeof msg.result !== 'object' || Array.isArray(msg.result)) return finish(fail('ERROR', 'malformed init result'));
        stage = 'account';
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/read', params: { refreshToken: false } });
        return;
      }
      if (stage === 'account' && msg.id === 2) {
        const r = msg.result;
        if (!r || typeof r !== 'object' || !('account' in r)) return finish(fail('ERROR', 'malformed account result'));
        const acct = r.account;
        if (acct && typeof acct === 'object' && acct.type === 'apiKey') return finish(fail('LOGIN', 'login required'));
        if (acct === null) {
          if (r.requiresOpenaiAuth === true) return finish(fail('LOGIN', 'login required'));
          return finish(fail('ERROR', 'no account'));
        }
        if (acct && typeof acct === 'object' && (acct.type === 'chatgpt' || acct.type === 'chatgptAuthTokens')) {
          stage = 'limits';
          send({ id: 3, method: 'account/rateLimits/read' });
          return;
        }
        return finish(fail('ERROR', 'unsupported account'));
      }
      if (stage === 'limits' && msg.id === 3) {
        if (!msg.result?.rateLimits || typeof msg.result.rateLimits !== 'object' || Array.isArray(msg.result.rateLimits)) return finish(fail('ERROR', 'malformed limits result'));
        return finish(null, msg.result);
      }
      // out-of-order or unknown id: ignore
    }

    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'redragon_codex_limits', title: 'Redragon Codex Limits', version: '1.0.0' } } });
  });
}

module.exports = { readLimits };
