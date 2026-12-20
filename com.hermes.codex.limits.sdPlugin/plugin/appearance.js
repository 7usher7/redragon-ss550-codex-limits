'use strict';
const baseFont = require('./font');
const { colorsFor } = require('./palette');

const DESIGNS = ['bar', 'bar-wide', 'ring', 'minimal'];
const FONTS = ['pixel', 'rounded', 'mono'];
const TEXT_MODES = ['default', 'limit', 'custom'];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function normalizeAppearance(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const design = DESIGNS.includes(src.design) && typeof src.design === 'string' ? src.design : 'bar';
  const font = FONTS.includes(src.font) && typeof src.font === 'string' ? src.font : 'pixel';
  const hex = (value, fallback) => typeof value === 'string' && HEX_RE.test(value) ? value.toLowerCase() : fallback;
  const textMode = TEXT_MODES.includes(src.textMode) ? src.textMode : 'default';
  return { design, font, background: hex(src.background, ''), textMode, textColor: hex(src.textColor, '#ffffff'),
    headingColor: hex(src.headingColor, '') };
}

// ---------- glyph tables ----------
// Each glyph is an array of strings, rows top->bottom, '#' filled.
// Pixel: original chunky bitmap 5x7.
const PIXEL = {
  '0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  '2': [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  '3': [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
  '4': ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  '6': [' ### ', '#    ', '#### ', '#   #', '#   #', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
  '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  '9': [' ### ', '#   #', '#   #', ' ####', '    #', '    #', ' ### '],
  '%': ['#   #', '#  # ', '   # ', '  #  ', ' #   ', ' #  #', '#   #'],
  '-': ['     ', '     ', '     ', ' ### ', '     ', '     ', '     '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ##  '],
  ':': ['     ', ' ##  ', ' ##  ', '     ', ' ##  ', ' ##  ', '     '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
  'H': ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'D': ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  'N': ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  'O': [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  'C': [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '],
  'L': ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  'I': [' ### ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  'B': ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  'K': ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  'E': ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  'A': [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'Z': ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  'X': ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
};

// Rounded: 5x7, softened rounded corners with thicker 2-px terminals.
const ROUNDED = {
  '0': [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  '2': [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'],
  '3': [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
  '4': ['   ##', '  # #', ' #  #', '#   #', '#####', '    #', '    #'],
  '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  '6': ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '],
  '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  '9': [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
  '%': ['##  #', '## # ', '   # ', '  #  ', ' #   ', ' # ##', '#  ##'],
  '-': ['     ', '     ', '     ', ' ### ', '     ', '     ', '     '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ##  '],
  ':': ['     ', ' ##  ', ' ##  ', '     ', ' ##  ', ' ##  ', '     '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
  'H': ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'D': ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  'N': ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  'O': [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  'C': [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '],
  'L': ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  'I': [' ### ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  'B': ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  'K': ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  'E': ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  'A': [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'Z': ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  'X': ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
};

// Mono: 5x7 fixed-width technical glyphs, square terminals, squarish counters.
const MONO = {
  '0': ['#####', '#   #', '#  ##', '# # #', '##  #', '#   #', '#####'],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  '2': ['#####', '    #', '    #', '#####', '#    ', '#    ', '#####'],
  '3': ['#####', '    #', '    #', '#####', '    #', '    #', '#####'],
  '4': ['#   #', '#   #', '#   #', '#####', '    #', '    #', '    #'],
  '5': ['#####', '#    ', '#    ', '#####', '    #', '    #', '#####'],
  '6': ['#####', '#    ', '#    ', '#####', '#   #', '#   #', '#####'],
  '7': ['#####', '    #', '    #', '    #', '    #', '    #', '    #'],
  '8': ['#####', '#   #', '#   #', '#####', '#   #', '#   #', '#####'],
  '9': ['#####', '#   #', '#   #', '#####', '    #', '    #', '#####'],
  '%': ['##  #', '##  #', '   # ', '  #  ', ' #   ', '#  ##', '#  ##'],
  '-': ['     ', '     ', '     ', '#####', '     ', '     ', '     '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ### ', ' ### '],
  ':': ['     ', ' ### ', ' ### ', '     ', ' ### ', ' ### ', '     '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
  'H': ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'D': ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  'N': ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  'O': ['#####', '#   #', '#   #', '#   #', '#   #', '#   #', '#####'],
  'C': ['#####', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  'L': ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  'I': ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  'B': ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  'K': ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  'E': ['#####', '#    ', '#    ', '#    ', '#### ', '#    ', '#####'],
  'A': ['#####', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  'Z': ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  'X': ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
};

const TABLES = { pixel: PIXEL, rounded: ROUNDED, mono: MONO };

function glyphBits(font, ch) {
  const rows = font === 'pixel' ? null : TABLES[font]?.[ch];
  return rows ? rows.map(row => [...row].reduce((bits, c) => (bits << 1) | Number(c === '#'), 0))
    : baseFont[ch] || baseFont[' '];
}

const W = 100, H = 100;

// ---------- drawing primitives ----------
function setPx(img, x, y, rgb) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  img[i] = rgb[0]; img[i + 1] = rgb[1]; img[i + 2] = rgb[2];
}
function fillRect(img, x0, y0, w, h, rgb) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPx(img, x, y, rgb);
}
// Draw a glyph string scaled to fit max width, vertically placed at yTop, height fixed ~7*scale.
// Returns {width} drawn.
function drawRow(img, text, font, rgb, yTop, scale, maxWidth) {
  const table = TABLES[font];
  const chars = String(text).toUpperCase().slice(0, 13).split('');
  const gw = 5 * scale, gap = scale;
  let total = chars.length * gw + Math.max(0, chars.length - 1) * gap;
  let s = scale;
  while (total > maxWidth && s > 1) {
    s -= 1;
    total = chars.length * (5 * s) + Math.max(0, chars.length - 1) * s;
  }
  const w = 5 * s, g = s;
  total = chars.length * w + Math.max(0, chars.length - 1) * g;
  let x = Math.floor((W - total) / 2);
  for (const ch of chars) {
    const gdef = table[ch];
    const fallback = baseFont[ch] || baseFont[' '];
    for (let r = 0; r < 7; r++) {
      const row = gdef?.[r];
      for (let c = 0; c < 5; c++) {
        if (row ? row[c] === '#' : fallback[r] & (1 << (4 - c))) {
          fillRect(img, x + c * s, yTop + r * s, s, s, rgb);
        }
      }
    }
    x += w + g;
  }
  return total;
}

// ---------- layout helpers ----------
function parsePercent(title) {
  const lines = String(title || '').split('\n');
  const m = /^(\d{1,3})%$/.exec((lines[1] || '').trim());
  return m && Number(m[1]) <= 100 ? Number(m[1]) : null;
}

function drawRing(img, cx, cy, rOuter, thickness, frac, active, track) {
  const rInner = rOuter - thickness;
  for (let y = cy - rOuter; y <= cy + rOuter; y++) {
    for (let x = cx - rOuter; x <= cx + rOuter; x++) {
      const dx = x - cx + 0.5, dy = y - cy + 0.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= rOuter && d >= rInner) {
        let ang = Math.atan2(dx, -dy); // 0 at top, clockwise
        if (ang < 0) ang += Math.PI * 2;
        const f = ang / (Math.PI * 2);
        setPx(img, x, y, f < frac ? active : track);
      }
    }
  }
}

// ---------- main ----------
function buildStyledImage(title, safe) {
  const app = normalizeAppearance(safe);
  const text = String(title == null ? '' : title).replace(/\r/g, '');
  const lines = text.split('\n');
  const line0 = (lines[0] || '').trim();
  const line1 = (lines[1] || '').trim();
  const line2 = lines[2] !== undefined ? lines[2].trim() : '';
  const pct = parsePercent(text);
  const frac = (pct ?? 0) / 100;
  const { bg, heading, value, caption, active, track } = colorsFor(app, pct, line2);
  const img = Buffer.alloc(W * H * 3);
  fillRect(img, 0, 0, W, H, bg);

  if (app.design === 'bar-wide') {
    drawRow(img, line0, app.font, heading, 6, 2, W - 6);
    drawRow(img, line1, app.font, value, 30, 3, W - 6);
    // bar
    const barY = 62, barH = 8, barX = 8, barW = W - 16;
    if (pct !== null) fillRect(img, barX, barY, barW, barH, track);
    const fillW = Math.round(barW * frac);
    if (fillW > 0) fillRect(img, barX, barY, fillW, barH, active);
    drawRow(img, line2, app.font, caption, 78, 2, W - 6);
  } else if (app.design === 'ring') {
    // Header top, ring center, status bottom
    drawRow(img, line0, app.font, heading, 3, 2, W - 6);
    const cx = 50, cy = 50, rOuter = 30, thick = 5;
    if (pct !== null) drawRing(img, cx, cy, rOuter, thick, frac, active, track);
    // centered percent inside ring; keep within inner diameter
    const innerDia = (rOuter - thick) * 2 - 4;
    const pctText = (line1 || '').replace(/\s+/g, '');
    // choose scale so text width fits inner diameter
    let scale = 2;
    const charCount = Math.max(1, pctText.length);
    while (charCount * 5 * scale + (charCount - 1) * scale > innerDia && scale > 1) scale--;
    const textH = 7 * scale;
    drawRow(img, pctText, app.font, value, cy - Math.floor(textH / 2), scale, innerDia);
    drawRow(img, line2, app.font, caption, 84, 2, W - 6);
  } else {
    // minimal: typography-led, no utilization graphics
    const scale0 = 2;
    drawRow(img, line0, app.font, heading, 10, scale0, W - 6);
    drawRow(img, line1, app.font, value, 30, 4, W - 6);
    drawRow(img, line2, app.font, caption, 70, 2, W - 6);
  }

  return img;
}

module.exports = { normalizeAppearance, buildStyledImage, glyphBits };
