'use strict';
const zlib = require('zlib');
const { normalizeAppearance, buildStyledImage, glyphBits } = require('./appearance');
const { colorsFor } = require('./palette');

function clamp(s, n) { s = String(s == null ? '' : s).toUpperCase(); return s.slice(0, n); }
function tw(str, sc) { return str.length ? (str.length * 6 - 1) * sc : 0; }

function drawText(img, str, cx, y, sc, color, font) {
  let x = Math.round(cx - tw(str, sc) / 2);
  for (let i = 0; i < str.length; i++) {
    const g = glyphBits(font, str[i]);
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (!(g[r] & (1 << (4 - c)))) continue;
      for (let sy = 0; sy < sc; sy++) for (let sx = 0; sx < sc; sx++)
        img.setPixel(x + c * sc + sx, y + r * sc + sy, color);
    }
    x += 6 * sc;
  }
}

function fitScale(str, maxW, maxH) {
  let s = 5;
  while (s > 1 && (tw(str, s) > maxW || 7 * s > maxH)) s--;
  return s;
}

function buildClassicBar(title, pctLine, statusLine, appearance) {
  const buf = Buffer.alloc(100 * 100 * 3);
  const img = {
    setPixel(x, y, c) {
      if (x < 0 || x >= 100 || y < 0 || y >= 100) return;
      const i = (y * 100 + x) * 3;
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
    },
    fillRect(x0, y0, w, h, c) {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.setPixel(x, y, c);
    }
  };
  const t = clamp(title, 12);
  let pctVal = null;
  const pm = /^\s*(\d+(?:\.\d+)?)\s*%?\s*$/.exec(String(pctLine == null ? '' : pctLine));
  if (pm) pctVal = Math.max(0, Math.min(100, Math.round(Number(pm[1]))));
  const pctText = pctVal == null ? '--' : pctVal + '%';
  let st = clamp(statusLine, 10);
  if (!st) st = '--';
  const c = colorsFor(appearance, pctVal, st);
  img.fillRect(0, 0, 100, 100, c.bg);
  drawText(img, t, 50, 9, fitScale(t, 92, 14), c.heading, appearance.font);
  drawText(img, pctText, 50, 35, fitScale(pctText, 94, 28), c.value, appearance.font);
  drawText(img, st, 50, 71, fitScale(st, 94, 14), c.caption, appearance.font);

  if (pctVal != null) {
    img.fillRect(0, 89, 100, 1, c.track);
    img.fillRect(0, 91, 100, 5, c.track);
    const w = Math.round(pctVal);
    if (w > 0) img.fillRect(0, 91, w, 5, c.active);
  }
  return buf;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    crc ^= buf[n];
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const tb = Buffer.from(type, 'ascii');
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([len, tb, data, cb]);
}

function encodePng(rgb) {
  const W = 100, H = 100;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) rgb.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function renderPng(input, rawAppearance) {
  const appearance = normalizeAppearance(rawAppearance);
  if (appearance.design !== 'bar') {
    return encodePng(buildStyledImage(input, appearance));
  }
  const lines = String(input == null ? '' : input).split(/\r?\n/);
  return encodePng(buildClassicBar(lines[0] || '', lines[1] || '', lines[2] || '', appearance));
}

module.exports = { renderPng };
