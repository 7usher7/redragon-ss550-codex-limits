# Changelog

## 0.2.3

- Pick a separate color for the **5H / 7D** heading on any key without changing the quota indicator, percentage or countdown. Reset inherits the current text color setting.

## 0.2.2

- **Bar Wide** and **Ring** now use the same quota colors as **Bar · bottom**, independently of text color. **Minimal** uses quota color for the percentage in the default mode, without adding a bar.

## 0.2.1

- Pick **Bar · bottom** or **Bar Wide · middle** explicitly. Changing the background or font no longer changes the Bar layout.
- Choose per-key text color: design default, a quota-sensitive percentage, or an exact custom color for all text. The custom color is remembered when switching modes.

## 0.2.0

- Refresh limits automatically every minute while a quota key is visible. The 5-hour and weekly keys share one quota request; pressing a key still requests a refresh.
- Customize each key separately: Bar, Ring, or Minimal design; Pixel, Rounded, or Mono bitmap font; and an optional solid background color.
- Appearance changes repaint from cached quota data. The original default appearance, action IDs, and Codex sign-in are preserved.

## 0.1.0

- Initial Windows build for Redragon SS-550. Displays remaining Codex quota and reset countdown on separate 5-hour and weekly keys.
