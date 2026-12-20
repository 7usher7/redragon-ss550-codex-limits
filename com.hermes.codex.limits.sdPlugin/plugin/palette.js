'use strict';

// Colors are independent of layout and font. Keep the original Classic palette
// when there is no explicit background, including the static WAIT images.
const DEFAULT_BG = [10, 26, 48];
const CLASSIC_HEAD = [120, 190, 235];
const CLASSIC_TEXT = [235, 245, 255];
const CLASSIC_TRACK = [22, 44, 72];
const GREEN = [70, 210, 110], AMBER = [245, 190, 60], RED = [240, 80, 80];
const BLACK = [0, 0, 0], WHITE = [255, 255, 255];
const ACCENTS = [[96,165,250], [52,211,153], [251,191,36], [248,113,113],
  [167,139,250], [34,211,238], [244,114,182]];

function rgb(hex) {
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
}
function luminance(color) {
  return color.reduce((sum, channel, i) => {
    const s = channel / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x,y) + 0.05) / (Math.min(x,y) + 0.05);
}
function mix(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function readable(color, bg, fg) {
  for (let step = 0; step < 10; step++) {
    const adjusted = mix(color, fg, step / 10);
    if (contrast(adjusted, bg) >= 4.5) return adjusted;
  }
  return fg;
}
function accentOn(bg, fg) {
  let best = fg, score = 4.5;
  for (const candidate of ACCENTS) {
    const next = contrast(candidate, bg);
    if (next >= 4.5 && next > score) { best = candidate; score = next; }
  }
  return best;
}
function trackOn(bg, fg) {
  return [0.28, 0.35, 0.22, 0.42, 0.5, 0.6]
    .map(t => mix(bg, fg, t))
    .find(c => Math.abs(luminance(c) - luminance(bg)) > 0.02) || mix(bg, fg, 0.35);
}
function colorsFor(app, pct, status) {
  const classic = app.design === 'bar';
  const legacy = classic && !app.background;
  const bg = app.background ? rgb(app.background) : DEFAULT_BG;
  const fg = contrast(BLACK,bg) >= contrast(WHITE,bg) ? BLACK : WHITE;
  const quotaColor = pct === null ? null : pct >= 60 ? GREEN : pct >= 25 ? AMBER : RED;
  const statusColor = /WAIT|LOGIN/i.test(status) ? AMBER
    : /REFRESH/i.test(status) ? GREEN : /ERROR|STALE|BLOCKED|NO CLI/i.test(status) ? RED : CLASSIC_TEXT;
  const adapt = color => legacy ? color : readable(color, bg, fg);
  // Match Classic's fill palette regardless of layout; heading keeps its own accent.
  const quotaInk = quotaColor && (app.background ? adapt(quotaColor) : quotaColor);
  const accent = classic ? adapt(CLASSIC_HEAD) : accentOn(bg, fg);
  const active = classic ? (quotaInk || adapt(GREEN))
    : app.design === 'minimal' ? accent : (quotaInk || accent);
  const track = legacy ? CLASSIC_TRACK : trackOn(bg, fg);
  let heading = accent;
  let value = classic ? adapt(quotaColor || CLASSIC_TEXT) : fg;
  let caption = classic ? adapt(statusColor) : fg;
  if (app.textMode === 'limit' && quotaColor) value = adapt(quotaColor);
  if (app.design === 'minimal' && quotaInk) value = quotaInk;
  if (app.textMode === 'custom') heading = value = caption = rgb(app.textColor);
  if (app.headingColor) heading = rgb(app.headingColor);
  return { bg, heading, value, caption, active, track };
}

module.exports = { colorsFor };
