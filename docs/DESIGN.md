# DESIGN — "Night shift at the observatory"

The user is a detective on the night shift in an Earth-observation control
room: a dark desk, a glowing globe, case folders, and a rubber stamp for the
verdict. The metaphor frames the *reasoning* (evidence → test → verdict); it
never replaces the numbers.

## Principles

1. **The number is the hero.** Every screen answers *what changes, where, how
   much, is it significant* in one sentence before any chart.
2. **Evidence strength ≠ direction.** Direction uses a diverging palette
   (warming red / cooling blue, wetter teal / drier brown). Evidence strength
   uses the stamp (filled / dashed / dotted outline + text). Never colour alone.
3. **Recessive chrome.** Hairlines, generous padding, thin marks. Saturation is
   reserved for data.
4. **Honest provenance everywhere.** Every dataset shows `LIVE`, `CACHED` or
   `BUNDLED`, and every variable shows its source type (reanalysis / satellite).

## Type

| Role | Face | Notes |
|---|---|---|
| Titles, place name, the answer | **Bricolage Grotesque** (variable, self-hosted) | `h1`, `h2`, `.display` |
| UI, prose, numbers, axis ticks | **Inter** (variable, self-hosted) | 15 px body; `.num` = tabular figures |

No monospace face and no tracked capitals for labels; `.eyebrow` is a small
sentence-case heading. The only capitals are the verdict stamp.

## Colour tokens

Defined once in `src/styles/index.css` as CSS custom properties on `:root`
(dark default) and `[data-theme="light"]` (projector theme). Dark mode is the
default because the demo starts on a glowing globe; the light theme is tuned
for washed-out projectors (higher contrast, thicker lines).

| Token | Dark | Light |
|---|---|---|
| `--bg` page | `#08161f` | `#edf1f3` |
| `--surface-1` panels | `#0f212d` | `#ffffff` |
| `--surface-2` raised | `#142a38` | `#f5f8f9` |
| `--line` hairline | `#213b4b` | `#d6dfe3` |
| `--ink-1` primary text | `#f1f5f4` | `#0c1e29` |
| `--ink-2` secondary | `#b7c7cf` | `#38505e` |
| `--ink-3` muted | `#8aa3b0` | `#546c7a` |
| `--accent` links/focus | `#79c8f2` | `#0a639f` |
| `--brass` magnifier only | `#d9b26a` | `#a8813a` |

The filled (primary) button is plain ink on the page colour: no gradient, no glow.

### Chart series (validated with the dataviz validator, both modes PASS)

| Series | Dark | Light | Mark |
|---|---|---|---|
| Monthly values (context) | `--ink-3` @ 55 % | `--ink-3` @ 45 % | 1 px line |
| 12-month mean | `#2a9fd8` | `#1d6fd8` | 2 px line |
| Annual mean | `#a36fe0` | `#7c3aed` | 8 px dots, 2 px surface ring |
| Trend + 95 % band | `#d07a0a` | `#b86200` | 2 px line, band 16 % alpha |

Dark: L 0.48–0.67, worst adjacent CVD ΔE 23.9, normal-vision ΔE 27.5.
Light: worst adjacent CVD ΔE 27.7, normal-vision ΔE 31.6. All ≥ 3:1 contrast.

### Diverging trend palettes (ColorBrewer, colour-blind safe, 9 classes)

| Family | Variables | Negative pole → positive pole |
|---|---|---|
| temperature | T2M, TS, T2M_MAX/MIN/RANGE, T2MDEW (FROST_DAYS inverted) | blue `#2166ac` → red `#b2182b` (RdBu) |
| moisture | PRECTOTCORR, RH2M, QV2M, GWET*, SNODP | brown `#8c510a` → teal `#01665e` (BrBG) |
| neutral | wind, solar, cloud | orange `#b35806` → purple `#542788` (PuOr) |

Midpoint is a neutral grey (dark `#3a4254`, light `#f0efec`). On the Trend Map,
significant cells (Wilks FDR) are additionally **stippled with dots**; the
legend explains both channels.

### Evidence stamp

| Verdict | Stamp style | Text |
|---|---|---|
| SIGNIFICANT | solid double border, filled tint, ✓ glyph | "SIGNIFICANT" |
| SUGGESTIVE | dashed border, ~ glyph | "SUGGESTIVE" |
| NOT SIGNIFICANT (YET) | dotted border, muted ink, ? glyph | "NOT SIGNIFICANT YET" |
| INSUFFICIENT DATA | thin border, muted | "INSUFFICIENT DATA" |

The stamp is rotated −4°, Plex Mono 600 caps; it "lands" with a 220 ms
scale-and-settle animation (disabled under `prefers-reduced-motion`).

## Layout

* **Top bar:** wordmark · mode tabs (Explore / Case Files / Compare / Learn) ·
  theme toggle · data-source chip.
* **Explore (≥ 1024 px):** left 42 % globe (MapLibre globe projection, GIBS Blue
  Marble + labels) with place search, presets and lat/lon; right 58 % analysis
  column: variable picker → variable card → chart → verdict & statistics.
  Detective Scan opens the *evidence board* as a full-width drawer.
* **Mobile:** single column: place → answer → map → tools and chart.
* **Case Files:** manila-tinted folder tabs on the dark desk; a tour card floats
  bottom-left with Back / Next and highlights the referenced UI element with a
  soft glowing outline.

## Motion

CSS motion moves `transform` and `opacity` only: view entry, menu and dialog
pop-in, button press, the nav underline, the stamp landing. Hover colours switch
instantly. The globe fly-to and chart redraws are canvas animations. All of it is
off under `prefers-reduced-motion: reduce`.

## Magnifier (chart inspector)

`src/features/loupe/`. Rests in a slot in the chart header; dragged or driven
with the arrow keys once out (Escape puts it away). Five years under the glass,
redrawn from the data with fisheye spacing, so lines stay sharp; the band on the
chart marks the stretch being read. One WebGL fragment shader draws rim, handle,
glass and shadow. No WebGL, ≤ 2 GB memory, ≤ 2 cores or "save data" → a flat 2D
lens. Frames are requested only while something is moving.

## Accessibility

WCAG AA contrast on both themes; all controls keyboard-reachable with visible
focus rings (`--accent`, 2 px offset); glossary terms are focusable buttons
with tooltips (`aria-describedby`); charts have a data-table alternative
(CSV export + "View as table"); significance is never encoded by colour alone.

## Layout (design pass 2026-11-11)

* **Explore** — left (sticky): globe, then the place picker. Right: place
  header → *answer in four questions* (the only `.panel-hero` on the screen) →
  tool bar → variable tabs + definition → chart → verdict (plain words, decade
  dots, evidence tiles) → export.
* One hero per screen, hairline dividers instead of boxes inside boxes, tools
  as quiet `.btn-tool` buttons; the primary action (Detective Scan) is the only
  filled button.
* Direction arrow in the answer card uses the diverging pole colour of the
  variable's palette family (same meaning as on the Trend Map).

## Sherlock's report (PDF)

A4, 48 pt margins, Inter 10.5/15.75 pt body, light paper colours (the dark UI
does not print). Verdicts keep shape + glyph + word (✓ / ~ / ?), series colours
match the app (yearly values purple, trend orange). One accent rule under each
heading; no boxes inside boxes; charts are hairline frames with first/last year
and min/max values only.

## Buttons (2026-11-15)

One filled button per screen (Sherlock on Explore); everything else is a quiet
`.btn-tool`. Rarely used tools, chart options and exports live in menus
(`components/Menu.tsx`: a disclosure of plain buttons, closes on Escape and
outside click). A step in the five-step strip is a single stretched control.
