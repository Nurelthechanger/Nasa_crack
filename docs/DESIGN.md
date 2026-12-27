# DESIGN — air and space

The page has the colour of the sky seen from the ground. The Earth hangs in it
behind a window, and every subject lies on its own white sheet. In the dark theme
the same page is seen at night.

## Principles

1. **What can be pressed looks like it.** It has its own surface, usually an
   icon, and a changed look under the pointer. Plain text has none of these. A
   reader never has to guess where to click.
2. **One subject, one panel** (`.section`). The answer, the variable, the chart
   and the verdict each have a panel. Inside a panel there are no frames in frames,
   only space and tiles that can be pressed.
3. **The number is the hero.** *What changes, where, by how much, is it
   significant* stands in large type before any chart. The number is large, its
   units are small.
4. **Saturated colour is the direction of a change**, never decoration. One colour
   paints the number, the bars and the map cell of the same change. Sky, white and
   navy carry everything else. Exception: the caution icon.
5. **Line style is the strength of the evidence.** Solid: significant. Dashed:
   suggestive. Dotted: not significant yet. The same in the chart, the year bars,
   the magnifier, the report and next to the verdict word. Neither direction nor
   strength depends on colour alone: numbers carry their sign, verdicts their word.
6. **One filled button per screen** (`.btn-primary`), the most useful next step.
7. **Honest provenance everywhere.** Every dataset says live, saved in this
   browser, built in or uploaded, and every variable says what kind of source it is.

## The one bold thing: year bars

`src/components/YearBars.tsx`. One bar a year, above or below usual (the mean of the
period), in the colour of its direction and deeper the farther it is from usual. The
trend lies on top in ink, in the style of its verdict. It stands under the answer, in
every case file and on every tile of the evidence board. In the answer, a year under
the pointer tells its value. Records that are compared share one scale (`reachOf`).

## Type

**Geologica** (variable, self-hosted) for the screen: open, round, sure of itself in
large sizes, with the Greek of the statistics and the Cyrillic of place names. The PDF
report keeps **Inter**, whose files are embedded in it.

| Role | Size | Weight |
|---|---|---|
| The question of the first visit | 30–40 px | 560 |
| Place, page title | 38–56 px | 560, tight tracking |
| The answer (`.display`) | 46–56 px | 560 |
| Section title | 20–30 px | 560 |
| Body | 15–17 px | 350 |
| Notes, captions | 13 px | 350 |

`.num` (tabular figures) is for numbers that stand under each other. No capitals for
labels, no labels above titles.

## Colour tokens

Defined once in `src/styles/index.css`: `[data-theme="light"]` (day, the default) and
`:root` (night).

| Token | Day | Night |
|---|---|---|
| `--bg` page | `#e4edf5` | `#0a1728` |
| `--surface-1` panels, dialogs | `#ffffff` | `#13253c` |
| `--surface-2` what can be pressed, on a panel | `#eef4f9` | `#1d334e` |
| `--surface-3` the same under the pointer | `#dce8f2` | `#2a4564` |
| `--line` / `--line-strong` | `#dbe5ee` `#7f95aa` | `#263d58` `#6d88a5` |
| `--ink-1` / `-2` / `-3` | `#0b2138` `#374e65` `#536a80` | `#f3f8fc` `#c3d2e1` `#9db2c7` |
| `--press` filled button, the chosen one of several | `#0b2138` | `#f3f8fc` |
| `--chosen` the chosen view in a switch | `#ffffff` | `#3b5d84` |
| `--warn` icons of cautions | `#8a5a00` | `#f0c252` |

The window of the globe is space in both themes. What lies on the imagery
(`.on-map`) is dark blue in both, lighter than space.

### Direction of a change

| Token | Meaning | Day | Night |
|---|---|---|---|
| `--tone-warm` / `--tone-cool` | warmer / colder (fewer frost days count as warmer) | `#b2182b` / `#2166ac` | `#ff8370` / `#69b9f2` |
| `--tone-wet` / `--tone-dry` | more / less water or snow | `#01665e` / `#8c510a` | `#4fc9b8` / `#dcab57` |
| `--tone-more` / `--tone-less` | more / less wind, sun, cloud | `#542788` / `#b35806` | `#b7a3f5` / `#f6a65a` |

`toneOf(slope, variable)` in `src/lib/palette.ts` picks the tone. The day column holds
the end colours of the map scales below.

### Trend Map scales (ColorBrewer, colour-blind safe, 9 classes)

| Family | Variables | Negative pole → positive pole |
|---|---|---|
| temperature | T2M, TS, T2M_MAX/MIN/RANGE, T2MDEW (FROST_DAYS inverted) | blue `#2166ac` → red `#b2182b` (RdBu) |
| moisture | PRECTOTCORR, RH2M, QV2M, GWET*, SNODP | brown `#8c510a` → teal `#01665e` (BrBG) |
| neutral | wind, solar, cloud | orange `#b35806` → purple `#542788` (PuOr) |

The middle is a neutral grey. Significant cells (Wilks FDR) also carry a dot; the
legend explains both channels.

### Chart

| Series | Mark |
|---|---|
| Monthly values | 1 px line, pale blue-grey |
| 12-month mean | 2 px line, mid blue-grey |
| Yearly values | dots in full ink with a ring of the panel colour |
| Trend and 95 % band | thick line in the tone of the change, in the style of its verdict; pale band |

A chart of anomalies says so on its axis: zero is written "usual", the other ticks
carry their sign, and the units read "°C from usual". Round years under the plot, as
many as fit. The slider under the chart is the analysis period itself.

## Controls

| Class | For |
|---|---|
| `.btn-primary` | the one filled button |
| `.btn` | other actions: outlined, with an icon |
| `.tile` | a large choice with a name and a note: the three steps, a tile of the evidence board, an answer for Sherlock |
| `AskField` | a question in someone's own words: field and filled button in one line, the languages under it |
| `.choice` | one of several names: quick picks, variables; the chosen one is filled |
| `.segments` / `.segment` | a switch between a few views: pages, themes of variables, map layers |
| `.icon-btn` | a sign alone: close, theme |
| `.link` | leads to another part of the page or to a source; underlined |

The groups of variables have icons (`themeIcons.ts`), the same wherever they are named.

## Layout

* **Explore, from 1024 px.** Left (stays in view): search, globe, quick picks, *one
  point / a region*. Right: the question → place, three choices and the two answers in
  one panel → tools → variable → chart → verdict → export.
* **First visit.** The question of the page in large type, one sentence, and what to do
  first. It stays until it is closed, then for good. Not shown during a case.
* **Phones.** One column: question → search → place and answer → globe → quick picks →
  tools → variable → chart → verdict. The answer comes before the map.
* **Case Files.** One panel per case: its name, its lesson, the record behind it, drawn
  from the same data and tests as the case. The case card floats over the page and
  outlines the part it is talking about.
* **Compare.** One panel for the variable, then place A and place B, each with its chart.

Widths checked: 320, 375, 768, 1440 px.

## Motion

Only answers to an action, with `transform` and `opacity`: a menu, a dialog, a pressed
button (scale 0.96–0.985). The one exception: the year bars grow once, in the order of
time, when a place is chosen. Hover looks exist only with a mouse. Everything is off
under `prefers-reduced-motion: reduce`. The globe's flight and the chart's redraw are
canvas animations.

## Magnifier (chart inspector)

`src/features/loupe/`. The one object in the interface: a steel magnifier with a
black handle, resting in the chart header until it is dragged or driven with the
arrow keys (Escape puts it away). Five years under the glass, redrawn from the
data with fisheye spacing, so lines stay sharp; the band on the chart marks the
stretch being read. One WebGL fragment shader draws rim, handle, glass and
shadow. No WebGL, ≤ 2 GB memory, ≤ 2 cores or "save data" → a flat 2D lens.
Frames are requested only while something is moving.

## Accessibility

WCAG AA contrast in both themes (axe-core, 0 violations on fifteen screens each).
Every control is reachable with the keyboard and shows a focus ring in ink.
Glossary terms are focusable buttons with tooltips. Charts have a table view and
CSV. On touch screens buttons and fields are at least 44 px high, tabs and
quick picks 40 px, and every other control outside a sentence at least 24 px.

## Sherlock's report (PDF)

A4, 48 pt margins, the same rules on paper: black, grey, hairlines; the trend line
in the light-theme tone, solid, dashed or dotted by its verdict, and the same line
beside every verdict word.
