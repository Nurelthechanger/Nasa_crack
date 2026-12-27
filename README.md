# Earth Trend Detective

**Is it really changing? Investigate 45 years of NASA Earth data — right in your browser.**

🔎 **Live demo: https://nurelthechanger.github.io/Nasa_crack/**

Pick a place and a variable (temperature, rain, snow, sunlight, wind…), and the
detective tells you **what is changing, where, by how much, and whether it is
statistically significant** — in plain language, with the statistics one click
away. Built for the NASA Space Apps Challenge for high-school and university
students and anyone with basic science background.

![Explore: the Earth in its window, and the answer for Bishkek: +0.30 °C per decade, significant](docs/screenshots/01-explore.jpg)

Or ask in your own words, in English, Russian or Kyrgyz. A small neural network in the browser reads the question,
the statistical tests give the answer:

![A question in Russian, “has it got hotter in Bishkek?”, answered “Yes. It got warmer by about 1.3 °C”, with the yearly values and how the question was understood](docs/screenshots/15-ask.jpg)

**Colour is the direction of a change, line style is the strength of the evidence** (solid: significant, dashed:
suggestive, dotted: not significant yet). No other strong colour is on the page except the Earth.

| | |
|---|---|
| ![Trend Map: snow depth grows in the Tian Shan mountains and shrinks on the plains](docs/screenshots/02-trend-map-snow.jpg) | ![Evidence board: 19 variables tested at once](docs/screenshots/03-evidence-board.jpg) |
| ![Case Files: five investigations, each with the record behind it](docs/screenshots/08-case-files.jpg) | ![Time Machine: the Aral Sea in 2000 and 2025](docs/screenshots/04-time-machine-aral.jpg) |
| ![Compare: the same variable falls in one place and rises in another](docs/screenshots/05-compare-snow.jpg) | ![A data artefact: cloud cover drops in one jump](docs/screenshots/06-cloud-artefact.jpg) |
| ![In plain words and decade by decade](docs/screenshots/09-plain-words.jpg) | ![Region analysis: area average of a 4° box around Bishkek](docs/screenshots/11-region.jpg) |
| ![Sherlock's findings with the PDF download](docs/screenshots/12-sherlock.jpg) | ![First two pages of Sherlock's PDF report](docs/screenshots/13-sherlock-pdf.jpg) |
| ![On a phone](docs/screenshots/14-phone.jpg) | ![The dark theme, for the evening](docs/screenshots/07-night.jpg) |

Zoomed in, the map shows a 10 m Sentinel-2 mosaic with street names (here the centre of Bishkek):

![10 m Sentinel-2 mosaic with street names over the centre of Bishkek](docs/screenshots/10-sharp-map.jpg)

## The challenge checklist

| The app should… | Where |
|---|---|
| 1. Decide on the data variable(s) | 19 NASA POWER variables in 5 themes; Detective Scan tests all of them at once; CSV upload for anything else |
| 2. Choose a region | One point (a ~50 km grid cell) **or a region**: a 2–10° box around the pin or drawn on the map, area-averaged |
| 3. Select the time period | From/To boxes or the slider under the chart, 1981 → last complete year |
| 4. Create the time series and examine it — does it appear to have a trend? | Chart (monthly, 12-month mean, yearly, trend + 95 % band), "by eye" answer in step 4, decade-by-decade dots |
| 5. Analyze the trend for significance | OLS with autocorrelation correction, Mann-Kendall, Sen's slope, verdict, plain-words summary |

All five are on screen at once, at the top of Explore. They are also checked end to end:
`node scripts/dev/verify_five_steps.cjs out && python3 scripts/dev/verify_five_steps.py out` drives the built site
through the five steps (precipitation, a 6° region around Bishkek, 1991–2020) and recomputes the region mean and every
test statistic from NASA's raw answer with SciPy and pymannkendall — all ten quantities match.

## What it does

| Mode | What you get |
|---|---|
| **Explore** | Globe (NASA GIBS imagery) → click any point. 19 variables from NASA POWER, monthly 1981 → last complete year. **The five steps** on top (variable, region, period, the trend, is it significant?), then the chart with monthly values, 12-month mean, yearly means, trend line and 95 % band; drag the slider to change the period and the statistics update instantly. A **magnifier** above the chart can be dragged over it to read any year up close. The verdict, **Significant / Suggestive / Not significant yet**, comes with a correctly worded sentence, an *In plain words* summary (change vs. normal year-to-year swings, the likely range of the rate, whether two tests agree, record years compared with chance) and a *decade by decade* dot plot. |
| **Region analysis** | Switch *One point → A region*: a box of 2–10° around the pin, or drawn with two clicks on the map. The grid cells inside are averaged with area (cos-latitude) weights into one time series — same chart, period slider, tests and exports. A link opens the Trend Map of the same box to show whether parts of the region move in opposite directions. |
| **Sharp map** | Zoom in and the globe switches from 500 m NASA Blue Marble to a **10 m cloud-free Sentinel-2 mosaic** (ESA Copernicus data, by EOX) with place and street names. NASA layers one click away: *Recent 30 m* (the clearest Landsat/Sentinel-2 HLS image of the last 30 days, with satellite and date) and *Relief 30 m* (ASTER). |
| **Sherlock** | Three questions — what kind of change, where, which period — and Sherlock tests all 19 variables at that place and writes the case up: a summary, the most telling variables for this kind of place (classified from its own climatology; rules are plain data in `src/content/rules.ts`) with a chart and plain-language findings each, a table of everything tested, how to read it, and sources. Readable on screen and downloadable as a **PDF report** (real text, vector charts, works offline). [Sample report](docs/sample-sherlock-report.pdf). |
| **Ask in your own words** | *Is it hotter in Madrid than 30 years ago? Стало ли в Бишкеке жарче? Ысык-Көлдө кар азайдыбы?* A small neural network in the browser finds the variable, the place and the years; the statistical tests give the answer, in the language of the question. See [The AI](#the-ai-that-reads-questions). |
| **Detective Scan** | One request, 19 trend tests in a Web Worker, an *evidence board* sorted by strength of evidence, with Benjamini–Hochberg q-values and warnings for suspicious jumps. |
| **Trend Map** | Sen's slope + Mann-Kendall test for every grid cell of a ≤ 10° × 10° region, False Discovery Rate control (Wilks 2016) with stippling. Shows *where* a variable goes up and where it goes down. |
| **Case Files** | Five guided investigations with real data (all numbers computed live): *Snow goes both ways* (Tian Shan), *Arctic fever* (Svalbard), *The vanished sea* (Aral), *Home base: Bishkek* (a data artefact), *Almost significant* (Issyk-Kul). |
| **Time Machine** | Before/after curtain between two MODIS Terra images (GIBS), e.g. the Aral Sea in Aug 2000 vs Aug 2025. |
| **Compare** | Two places, one variable, shared axes, test of the difference between slopes. |
| **Site check** | Draw an area on the globe, choose a building type (hospital, school, housing, warehouse, solar plant) and get a **0–100 suitability score**. Ground from NASA GIBS maps decoded pixel by pixel (water share, slopes and altitude from ASTER elevation, landslide hazard) — seas, lakes, steep mountains and very high ground are marked *not buildable*; climate from 30 years of NASA POWER (heat, cold, heavy rain, water, snow, wind, sunshine, trends). A screening only: earthquakes, river flood zones, soils, roads and population are not included; the panel says so, and the earthquake warning stands right beside the score. |
| **Bring your own data** | Drop a CSV (e.g. a NASA Giovanni area-averaged export of MODIS, OMI, AIRS, GPM IMERG, GLDAS) — same analysis, nothing leaves the browser. |
| **Learn** | How it works, glossary, formulas, assumptions & limitations, references, Giovanni how-to. |

Every scientific term in the UI has a glossary tooltip. Export: CSV (series and
statistics, with attribution), PNG chart, and a share link (the whole view
state lives in the URL).

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run lint         # ESLint + TypeScript (strict)
npm test             # 280 Vitest tests (stats vs SciPy/pymannkendall, data layer, case-file claims, wording rules, Sherlock report and answers)
npm run build        # static site in dist/
npm run smoke        # Playwright drives dist/: a full visit, offline, past bugs, broken browsers
npm run smoke:offline   # the same without NASA's services; what every deploy waits for
```

(First time: `npx playwright install chromium`.)

Optional maintenance scripts:

```bash
NODE_USE_ENV_PROXY=1 npm run prefetch      # re-download bundled data (points, regions, images, tiles)
python3 scripts/make_fixtures.py           # regenerate stats fixtures (pip install scipy pymannkendall numpy)
node scripts/dev/pictures.cjs              # retake the pictures above and the link preview (see the file)
```

**Once a year, in spring:** when NASA has finished the last year, run `prefetch` and `npm test`. The quick picks and
Case Files then gain a year, and the tests say if a story in them no longer holds. Until then they keep working and say
which year their data end.

### Deploy

* **GitHub Pages**: push to `main`; `.github/workflows/deploy.yml` lints, tests,
  builds with `BASE_PATH=/<repo>/`, drives the built site in a real browser and
  only then publishes `dist/` (enable *Pages → Source: GitHub Actions* in the repo
  settings). Pull requests get the same checks without publishing.
* **Any static host** (Netlify, Vercel…): `npm run build`, publish `dist/`
  (`BASE_PATH` defaults to `/`).
* No backend, no API keys. NASA POWER and GIBS send CORS headers, so the browser
  calls them directly. An optional Cloudflare Worker proxy lives in `proxy/`
  (`VITE_POWER_PROXY=https://…`) but is not needed.

### Works offline

Everything used by the Case Files — 17 places, 8 regional grids, 2 satellite
images and low-zoom globe tiles (~13 MB) — is bundled in `public/data/demo/`.
Each dataset says where it comes from: **live**, **saved in this browser** (IndexedDB) or **built in**.
The place search is offline too: 7,342 towns from Natural Earth (public domain), by English, local or Russian name.
`npm run smoke` verifies the whole demo with every external host blocked and the
clock three years ahead.

## Data

| Source | Used for | Notes |
|---|---|---|
| **NASA POWER** Monthly & Annual API v2.10.0 (`power.larc.nasa.gov`), community AG | All time series (point: 19 variables in one request; regional: 1 variable, 2°–10° boxes) | Meteorology from the **MERRA-2 reanalysis** (0.5° × 0.625°, from 1981); solar & cloud from **GEWEX SRB** (1984–2000) → **CERES SYN1deg** (2001→), 1° grid. Fill value −999; POWER's 13th "annual" month is dropped and yearly values are recomputed. |
| **NASA GIBS** (WMTS EPSG:3857 & WMS) | Globe base map (Blue Marble, MODIS Terra true colour, HLS 30 m Landsat/Sentinel-2, ASTER relief, labels), Time Machine snapshots, Site check ground maps | Layer names and TileMatrixSets checked in GetCapabilities. |
| **EOX Sentinel-2 cloudless 2025** + OSM overlay (WMTS) | Close-up base map only (10 m) — not used for any number | Contains modified Copernicus Sentinel data 2025, CC BY-NC-SA 4.0, © EOX; names © OpenStreetMap contributors. Checked in the service's GetCapabilities. |
| **NASA Giovanni** exports (user-supplied) | Bring your own data | MODIS, OMI, AIRS, GPM IMERG, GLDAS, … |

All endpoints, limits and formats were verified with real requests — see
[`docs/DATA_NOTES.md`](docs/DATA_NOTES.md). Two artefacts found in the data are
handled explicitly: a step in solar/cloud variables in **2001** (source change,
so those variables default to 2001 →) and an abrupt **2017** drop in cloud cover
over Central Asia (flagged by the step-change check).

**Attribution.** *The data was obtained from National Aeronautics and Space
Administration (NASA) Langley Research Center's Prediction Of Worldwide Energy
Resources (POWER) project funded through the NASA Earth Science Division* —
POWER Monthly and Annual API v2.10.0. *We acknowledge the use of imagery
provided by services from NASA's Global Imagery Browse Services (GIBS), part of
NASA's Earth Science Data and Information System (ESDIS).* The NASA logo is not
used; this is not an official NASA product.

## Methods (short version)

* **Preprocessing** — fill values removed; monthly anomalies (value − same-month
  mean); yearly values: day-weighted mean, or Σ mm/day × days for precipitation,
  or sum for frost days; incomplete years skipped.
* **Primary test** — OLS trend on yearly values with an **AR(1) autocorrelation
  correction** (Santer et al. 2000: n_eff = n(1 − r₁)/(1 + r₁)); slope per decade,
  95 % CI, total change over the period.
* **Robust checks** — Mann-Kendall (tie-corrected, continuity correction),
  Kendall's τ, Sen's slope with Gilbert's CI, Hamed–Rao modified MK, Seasonal
  Mann-Kendall on monthly data.
* **Many tests** — Benjamini–Hochberg q-values (Scan), Wilks (2016) FDR with
  α_FDR = 0.10 (Trend Map).
* **Years to significance** — smallest record length at which the same slope,
  noise and r₁ would pass the test (always shown as a thought experiment).
* **Step-change check** — BIC of "one jump" vs "straight line"; warns when a
  "trend" looks like a data-source change.
* **Verdicts** — p < 0.05 significant, 0.05–0.10 suggestive, otherwise not
  significant yet. We never say "there is no trend".

All statistics are hand-written TypeScript in `src/stats/` (no UI dependencies)
and tested against **SciPy** and **pymannkendall** to 1e-6 on synthetic series
(trend, no trend, ties, gaps, autocorrelation, short) and on a real POWER
series. Full formulas, assumptions and references are in the app's *Learn* page.

## The AI that reads questions

Most people do not think in variables and p-values. They ask *"are there fewer snowy winters
in Naryn?"* The network turns that into something the tests can answer.

| | |
|---|---|
| **Reads** | which of 19 variables is meant (or *everything*, or *not in these data*), whether a rise or a fall is expected, whether it is about the past, the future or a cause, the language, and which words name the place |
| **Does not** | calculate, forecast, explain causes or write text. Every number comes from `src/stats/`, every sentence was written beforehand (`src/content/i18n/*.ask.ts`) |
| **Privacy** | runs in the browser (276 kB, no key, no server, works offline). The question is neither sent nor stored; NASA only receives the coordinates of the place |
| **Model** | words cut into pieces of 3–5 letters → 32 numbers each → one hidden layer. A second small network first marks the place, which is then left out, so that the name of a town cannot change the topic. 275,487 weights of one byte, run by about 100 lines of TypeScript (`src/ai/model.ts`) |
| **Training** | 90,000 questions put together by a program from our own phrases (`scripts/ai/phrases.py`), in English, Russian and Kyrgyz, with typing errors. No personal data. About two minutes on a laptop: `scripts/ai/train.py` |
| **Score** | 66 questions written by hand before the training and kept apart: right topic 97 % (English 100 %, Russian 97 %, Kyrgyz 93 %), right topic among the first three 100 %, direction 94 %, words of the place 92 %. Counting shared words instead of a network: 82 %. The simplest questions with 300 towns it had never seen: 99.5 % |
| **Limits** | We wrote the test questions ourselves, so real ones may be harder. One place and one variable per question; seasons are not tested separately; for a country the capital is used. Fewer phrases were written for Kyrgyz than for Russian |
| **When it is wrong** | Every answer shows how the question was understood and from which words, with buttons to correct it. If it is not sure, it asks back |

## Project structure

```
src/
  stats/        pure TS statistics + tests (fixtures from scripts/make_fixtures.py)
  data/         POWER client, queue/backoff, IndexedDB cache, loader, catalog, GIBS, CSV parser
  ai/           the network that reads questions, places and years in them (trained by scripts/ai)
  workers/      Comlink worker: Detective Scan + Trend Map
  features/     explore, analysis, region, scan, trend-map, case-files, compare, time-machine, site-score, sherlock (report + PDF), upload, learn, map
  components/   shared UI (verdict, glossary term, modal, year bars…)
  content/      i18n dictionary (en; answers to questions also ru, ky), tours, rules, places
  state/        Zustand store + URL-hash sync
public/data/    bundled offline data (manifest + demo/)
public/fonts/   Inter Regular/SemiBold TTF for the PDF report (SIL Open Font License 1.1, see OFL.txt)
scripts/        ai/ (training), prefetch.ts, make_fixtures.py, smoke.cjs (+ smoke/nasa.cjs, a stand-in for NASA), dev/
docs/           SPEC, DATA_NOTES, DECISIONS, DESIGN, screenshots
```

Stack: Vite, React 19, TypeScript (strict), Tailwind CSS 4, MapLibre GL JS
(globe projection), Apache ECharts, Zustand, Comlink, idb-keyval, Vitest,
Playwright, jsPDF (loaded only when a report is downloaded). All UI strings live in one dictionary (`src/content/i18n/en.ts`) —
add a language by copying it. Sherlock's answers to questions are the exception (`*.ask.ts`, three languages).

## Limitations

* Reanalysis values are model estimates for ~50 km grid cells, not station
  measurements; mountains, coasts and lakes are especially uncertain.
* A straight line summarises change; it does not claim the change is linear.
  The AR(1) correction does not capture longer-memory variability.
* Significance ≠ importance; "not significant" ≠ "no change".

## Documentation

[`docs/SPEC.md`](docs/SPEC.md) (brief) · [`docs/DATA_NOTES.md`](docs/DATA_NOTES.md)
(verified API facts) · [`docs/DECISIONS.md`](docs/DECISIONS.md) (every
autonomous decision) · [`docs/DESIGN.md`](docs/DESIGN.md) (visual direction) ·
[`SUBMISSION.md`](SUBMISSION.md) (Space Apps write-up, video script, slides).
