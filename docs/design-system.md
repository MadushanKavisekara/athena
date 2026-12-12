# Design system

Colours and type for every screen. Components use the theme variables in
`src/styles.css` by name (`text-(--fg)`, `bg-(--raised)`, `var(--accent)`),
never a fixed hex value, so light and dark both work and both stay readable.

## Colour

| Role | Variable | Light | Dark | Use |
| --- | --- | --- | --- | --- |
| Accent | `--accent` | #2557e8 | #4d7cff | Primary buttons, links, the first chart series. |
| Text on accent | `--on-accent` | #ffffff | #0a0d16 | Labels on blue buttons. |
| Main text | `--fg` | #262626 | #f4f4f1 | Numbers, titles, names. |
| Body text | `--fg-2` | #3a3a3a | #cfcfcf | Table cells, list rows. |
| Secondary text | `--fg-3` | #525252 | #a4a4a4 | Supporting values. |
| Labels | `--muted` | #686868 | #8a8a8a | Card labels, footers. |
| Labels (alt) | `--muted-2` | #6b6b6b | #7f7f7f | Older label shade. |
| Small print | `--dim` | #737373 | #676767 | Descriptions, axis labels, hints. |
| Page | `--bg` | #fafafa | #1a1a1a | Behind everything. |
| Card frame | `--surface` | #f4f4f4 | #202020 | The outer layer of a card. |
| Card inside | `--panel` | #ffffff | #272727 | The inner layer that holds data. |
| Raised | `--raised` | #f2f2f2 | #2c2c2c | Selected chips, tracks, pills. |
| Lines | `--line`, `--line-strong` | #ebebeb, #e2e2e2 | #292929, #393939 | Dividers and borders. |

Status and accent colours are the same soft shades in both themes (only the
blue differs per theme). Shapes (bars, rings, dots, chart lines, tag tints)
use them as they are; in light mode, words in a tag use the same hue deepened
toward the text colour (`--good-text`, `--chart-2-text`, ...) so they read on
white. In dark the text and fill are the same.

| Meaning | Colour |
| --- | --- |
| Good `--good` | #4ade80 |
| Fair `--fair` | #a3e635 |
| Needs work `--warn` | #fbbf24 |
| Bad `--bad` | #f87171 |

Use `text-(--good-text)` for words and `bg-(--good)` for shapes.

Chart and tag colours, in order: `--chart-1` (accent blue), `--chart-2`
#e879f9 (magenta, AI search), `--chart-3` #22d3ee (cyan), `--chart-4`
#f472b6 (pink), `--chart-5` #34d399 (green), `--chart-6` #fb923c (orange),
`--chart-7` #facc15 (gold). Deep shades look harsh on white, so light mode
keeps these softer ones.

**Light mode follows coss ui** (coss.com/ui): pure neutral greys, a #fafafa
page, white panels with a thin 8% border and no shadow, and the card frame
only a touch darker than the page. **Selected things** (the open page, the
active tab, a picked option) use the `selected` style: a soft 5% grey fill in
light, a raised chip in dark, never a hard outline. Buttons have one soft
border, never a double outline.

**Contrast rule.** Every text colour reaches 4.5:1 against the surface it sits
on in both themes. Tags are tinted backgrounds (10–12% of the colour) with
the full-strength colour as text, never a pale text colour.

## Type

One family, Instrument Sans; numbers use tabular figures.

| Element | Size | Weight | Colour |
| --- | --- | --- | --- |
| Page title | 20px | 600 | `--fg` |
| Card title | 14px | 600 | `--fg` |
| Big number | 24px | 500 | `--fg` |
| Card label | 13px | 400 | `--muted` |
| Body and table text | 14px | 400 | `--fg-2` |
| Card footer | 13px | 400 (number 500) | `--muted` |
| Description, hint | 12.5px | 400 | `--dim` |
| Tag, badge | 11–12px | 500 | status colour |
| Sidebar item | 14px | 400 | `--fg-2`, open page `--fg` |

Light mode draws text at full weight (no thin-stroke smoothing), so the same
weights read as solid on white.
