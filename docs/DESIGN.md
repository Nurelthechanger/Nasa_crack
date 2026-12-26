# DESIGN — only the Earth and the data have colour

The interface is black, white and grey. Two things on a screen may have colour:
the Earth, and a finding. So the eye goes to the place and to the answer, and
nothing else competes with them.

## Principles

1. **The number is the hero.** Every screen answers *what changes, where, by how
   much, and is it significant* in large type before any chart. The number is
   large, its units are small.
2. **Colour is the direction of a change**, never decoration. One colour paints
   the number, the trend line and the map cell of the same change.
3. **Line style is the strength of the evidence.** Solid: significant. Dashed:
   suggestive. Dotted: not significant yet. The same in the chart, the
   sparklines, the magnifier, the report and next to the verdict word. So
   direction and strength never share a channel, and neither depends on colour
   alone: numbers carry their sign, verdicts carry their word.
4. **No boxes on the page.** A block is a hairline and space (`.section`). Only
   what floats above the page has a surface (`.sheet`): menus, dialogs, tooltips,
   the case card.
5. **One filled button per screen** (`.btn-primary`), the next step. Everything
   else is an outlined `.btn` or an underlined `.link`.
6. **Honest provenance everywhere.** Every dataset says live, saved in this browser, built in or
   Uploaded, and every variable says what kind of source it is.

## Type

**Inter** (variable, with optical sizes, self-hosted) for everything. It has the
Greek letters of the statistics, Cyrillic with the Kyrgyz letters for place
names, and tabular figures; the PDF report uses the same face.

| Role | Size | Weight |
|---|---|---|
| Place, page title | 34 px, 46 px from 640 px wide | 500, tracking −0.022 em |
| The answer (`.display`) | 38–68 px | 500, tracking −0.028 em |
| Section title | 18–24 px | 500–550 |
| Body | 15 px / 1.55 | 400 |
| Notes, captions | 13 px | 400 |

550 is the only emphasis weight: light text on black already looks heavier than
it is. `.num` (tabular figures) is for numbers that stand under each other, not
for sentences. No capitals for labels, no labels above titles.

## Colour tokens

Defined once in `src/styles/index.css` on `:root` (dark, the default) and
`[data-theme="light"]` (projector mode, for washed-out projectors).

| Token | Dark | Light |
|---|---|---|
| `--bg` page | `#000000` | `#ffffff` |
| `--surface-1` / `-2` / `-3` | `#0d0d0d` `#171717` `#262626` | `#ffffff` `#f4f4f4` `#e7e7e7` |
| `--line` / `--line-strong` | `#262626` `#4a4a4a` | `#dedede` `#a6a6a6` |
| `--ink-1` / `-2` / `-3` | `#f5f5f5` `#bdbdbd` `#919191` | `#0a0a0a` `#454545` `#686868` |
| `--warn` icons of cautions | `#e3b341` | `#8a5a00` |

The page is true black on purpose: the globe hangs in it without a frame.

### Direction of a change

| Token | Meaning | Dark | Light |
|---|---|---|---|
| `--tone-warm` / `--tone-cool` | warmer / colder (fewer frost days count as warmer) | `#f2705c` / `#58aee6` | `#b2182b` / `#2166ac` |
| `--tone-wet` / `--tone-dry` | more / less water or snow | `#45b8a9` / `#d2a04c` | `#01665e` / `#8c510a` |
| `--tone-more` / `--tone-less` | more / less wind, sun, cloud | `#a893ea` / `#ee9a4d` | `#542788` / `#b35806` |

`toneOf(slope, variable)` in `src/lib/palette.ts` picks the tone. The light
column holds the end colours of the map scales below.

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
| Monthly values | 1 px line, ink at 28 % |
| 12-month mean | 2 px line, mid grey |
| Yearly values | 7.5 px dots in full ink with a ring of the page colour |
| Trend and 95 % band | 2.5 px line in the tone of the change, in the style of its verdict; band at 16 % |

A chart of anomalies says so on its axis: zero is written "usual", the other ticks
carry their sign, and the units read "°C from usual".

Round years under the plot, as many as fit. The slider under the chart is the
analysis period itself.

## Layout

* **Explore, from 1024 px.** Left (stays in view): the globe, then search, quick
  picks, *one point / a region*. Right: place → the five steps (three choices,
  then the two answers) → tools → variable → chart → verdict → export.
* **First visit.** One sentence above the place says what the page is for, with two
  links: find my city, see an example. It stays until it is closed, then for good.
* **Phones.** One column: place → answer → globe → tools → chart → verdict. The
  answer comes before the map.
* **Case Files.** A list, one line per case: its name, its lesson, and the record
  behind it, drawn from the same data and tests as the case. The case card floats
  over the page and outlines the part it is talking about.
* **Sherlock.** Three questions as lists, then the findings and the report.

Widths checked: 320, 360, 390, 768, 1440 px.

## Motion

Only answers to an action, with `transform` and `opacity`: a menu, a dialog, a
pressed button. Nothing moves by itself, hover colours switch instantly, and
everything is off under `prefers-reduced-motion: reduce`. The globe's flight and
the chart's redraw are canvas animations.

## Magnifier (chart inspector)

`src/features/loupe/`. The one object in the interface: a steel magnifier with a
black handle, resting in the chart header until it is dragged or driven with the
arrow keys (Escape puts it away). Five years under the glass, redrawn from the
data with fisheye spacing, so lines stay sharp; the band on the chart marks the
stretch being read. One WebGL fragment shader draws rim, handle, glass and
shadow. No WebGL, ≤ 2 GB memory, ≤ 2 cores or "save data" → a flat 2D lens.
Frames are requested only while something is moving.

## Accessibility

WCAG AA contrast in both themes (axe-core, 0 violations on nine screens each).
Every control is reachable with the keyboard and shows a focus ring in ink.
Glossary terms are focusable buttons with tooltips. Charts have a table view and
CSV. On touch screens buttons and fields are at least 44 px high, tabs and
quick picks 40 px, and every other control outside a sentence at least 24 px.

## Sherlock's report (PDF)

A4, 48 pt margins, the same rules on paper: black, grey, hairlines; the trend line
in the light-theme tone, solid, dashed or dotted by its verdict, and the same line
beside every verdict word.
