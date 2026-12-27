# DECISIONS

Running log of decisions made autonomously. Newest at the bottom of each phase.

## Phase 0 — data access

| # | Decision | Why |
|---|---|---|
| D0.1 | **Live browser requests to POWER and GIBS, no proxy.** | Both send `access-control-allow-origin: *` (DATA_NOTES §1). The `proxy/` Cloudflare Worker is kept as an optional escape hatch (`VITE_POWER_PROXY`), not required. |
| D0.2 | **Bundled data for all presets, case files and Trend Map demo regions** in `public/data/`. Data provenance badge: `live` / `cached` / `bundled`. | Demo must not depend on Wi-Fi (SPEC §5). |
| D0.3 | Default window = **1981 → last complete calendar year** (2025 today). Solar/cloud params start **1984**. Retry with `end−1` on failure. | Partial years bias annual stats; POWER recommends ending ~2 months behind NRT. |
| D0.4 | **Drop POWER's 13th "month"**; compute annual aggregates ourselves. | POWER's annual value is inconsistent across params (mean / sum / max). |
| D0.5 | `PRECTOTCORR` annual = Σ(mm/day × days in month) → **mm/yr**; `FROST_DAYS` annual = sum → days/yr; `T2M_MAX` / `T2M_MIN` annual = mean of monthly hottest/coldest hour. Everything else: day-weighted mean. | Units verified (mm/day, days). Mean of monthly extremes is more stable for trends than a single annual extreme. |
| D0.6 | Detective Scan = **one point request with all 20 variables** (limit is 25). | Verified: 20 params → 200 OK, ~2.4 s. |
| D0.7 | Trend Map bbox clamped to **2°–10° per axis**, 1 parameter per request. | Verified POWER validation errors. |
| D0.8 | Request queue: max **2** concurrent POWER requests, exponential backoff with jitter on 429 / 5xx / network errors, **no retry on 422**. | 429 documented, no published numeric limit. |
| D0.9 | Solar/cloud variables (`ALLSKY_SFC_SW_DWN`, `CLRSKY_SFC_SW_DWN`, `CLOUD_AMT`) get a **"source change in 2001 (SRB → CERES)"** badge. | POWER methodology page: SRB 4.0-IP 1984–2000, CERES SYN1deg 2001→. |
| D0.10 | Time Machine uses **GIBS WMS GetMap** (one image per date) instead of stitching WMTS tiles. Case-file images pre-downloaded. | Simpler, CORS ✅, works offline when bundled. |
| D0.11 | Base map: `BlueMarble_ShadedRelief_Bathymetry` (static, z≤8) + optional MODIS Terra true colour layer (z≤9) + `Reference_Labels_15m` / `Coastlines_15m` overlays. No third-party tile services. | Everything from GIBS, no keys. |

## Phase 1 — stack

| # | Decision | Why |
|---|---|---|
| D1.1 | TypeScript **6.0.x**, not 7.0. | `typescript-eslint` 8.72 peer range is `<6.1.0`. |
| D1.2 | Keep **Apache ECharts** (modular import from `echarts/core`). | Built-in dataZoom/brush, area bands for CIs, `getDataURL` for PNG export, good perf. |
| D1.3 | **Primary analysis basis = annual aggregates** (1 point per complete year); "monthly anomalies" offered as an alternative basis. Seasonal MK always runs on raw monthly values. | Matches the "per decade" narrative, removes the seasonal cycle by construction, works for summed variables (mm/yr), lower autocorrelation. Both bases are tested. |
| D1.4 | **Primary p-value = OLS with AR(1) correction** (Santer et al. 2000). MK (+ Sen) shown side-by-side; if verdicts differ we show a "methods disagree" note. | SPEC §6: "show the corrected variant as primary". |
| D1.5 | When residual r1 ≤ 0 we set **n_eff = n** (no inflation of the sample size). | Conservative; negative r1 would otherwise *increase* the effective sample. |
| D1.6 | r1 uses only pairs exactly one step apart (gaps don't create fake neighbours). | Same as the standard formula when there are no gaps. |
| D1.7 | Sen CI follows `scipy.stats.theilslopes` (Sen 1968 eq. 2.6 / Gilbert 1987) incl. NumPy's round-half-even when picking ranks. | Lets us test against SciPy exactly. |
| D1.8 | "Signal-to-noise" effect size = (trend × span) / residual SD. | Standardised, unit-free, readable: "change ÷ typical year-to-year wobble". |
| D1.9 | Years-to-significance assumes same slope, residual SD and r1; horizon 150 years; null otherwise. | SPEC §4.11, always shown with a caveat. |

## Phase 2 — data layer

| # | Decision | Why |
|---|---|---|
| D2.1 | **Dropped `EVPTRNS`.** | It exists in POWER but values are implausibly small for an energy flux (Bishkek mean 0.15 MJ/m²/day ≈ 1.7 W/m²; exactly 0 over the former Aral Sea). We could not pin down its meaning, so we don't show it. Catalog = 19 variables. |
| D2.2 | Solar/cloud variables **default to 2001→** (homogeneous CERES segment); user may extend back to 1984 with a warning. | Real data show a step at 2001: e.g. CLOUD_AMT at Kyzylkum 54.8 % (1984–2000) → 36.2 % (2001–2017). |
| D2.3 | **Step-change check** (`stats/homogeneity.ts`): BIC of one-jump model vs linear trend; ΔBIC > 10 → "possible step" warning. | CLOUD_AMT also drops abruptly in **2017** over Central Asia (Bishkek 75 % → 61 %, Tian Shan 82 % → 62 %) but not in Madrid/Kenya/Sahara — almost certainly an input-satellite change, not climate. Users must be told when a "trend" is really a jump. |
| D2.4 | Constant series (e.g. snow depth = 0 in the tropics) → verdict "insufficient" with a "doesn't vary here" message instead of a misleading p = 1. | Honesty. |
| D2.5 | Each point request fetches **all 19 variables, 1981 → last complete year** once; period selection is client-side. | One request per place = instant re-analysis, matches Detective Scan, simple cache. |
| D2.6 | Loader order: exact bundled preset → IndexedDB → live → bundled in same MERRA-2 cell → cached. Provenance shown in UI. | Offline-proof demo, fast repeat visits. |
| D2.7 | All bundled data lives in `public/data/demo/` (17 points, 8 regional grids, 2 GIBS images; ≈ 9 MB). | SPEC: Case Files must not depend on Wi-Fi. |
| D2.8 | Case-file candidates verified on real data (see `scripts/dev/summarize.ts`). Kept: Svalbard warming; Aral (images + T2M_MAX significant, mean T not yet); Central Asia snow both ways (mountains ↑, plains ↓, both warming & moistening); Bishkek warming; Issyk-Kul T2M_MIN "almost significant". East Africa precipitation is bundled for the Trend Map but its Lake Victoria decline happens largely around 1998 (ΔBIC ≈ 7), so it is presented with that caveat, not as a headline case. | Science before spectacle. |

## Phase 3 — P0 UI

| # | Decision | Why |
|---|---|---|
| D3.1 | Chart shows **anomalies by default** (toggle to raw values). | With raw monthly temperatures the ±20 °C seasonal cycle hides a 1 °C trend; anomalies make the trend visible without changing any statistic. |
| D3.2 | Chart is in **monthly units**, trends reported in **annual units**; yearly dots = annual aggregate ÷ factor (1, 12 or 365.25) so dots and trend line share one axis (no dual axis). | Precipitation is mm/day monthly but mm/yr annually. |
| D3.3 | The chart's zoom slider **is** the analysis period (snapped to whole years) and mirrors the From/To inputs (keyboard-accessible alternative). | "What you see is what is analysed". |
| D3.4 | Everything shareable is in the URL hash (`#explore?lat=…&v=…&from=…`), `history.replaceState`. | Share links without a backend. |
| D3.5 | MapLibre's module worker is bundled via `?worker&url` + `setWorkerUrl`. | Default relative worker lookup breaks under Vite pre-bundling. |
| D3.6 | Heavy libraries (MapLibre ≈ 294 kB gz, ECharts ≈ 192 kB gz) and every non-default mode are lazy chunks; initial JS ≈ 100 kB gz. | First-load budget. |
| D3.7 | Glossary tooltips are `display:none` when closed but still referenced by `aria-describedby`. | Avoids off-screen layout overflow on phones; screen readers still read the definition. |

## Phase 4 — Detective Scan & Trend Map

| # | Decision | Why |
|---|---|---|
| D4.1 | Scan verdicts use the **BH q-value**; the unadjusted verdict is shown when it differs. | SPEC §6; makes the multiple-testing lesson visible. |
| D4.2 | Evidence board order: verdict → clean records before step-flagged ones → q → \|signal-to-noise\|. | A trend that looks like a source jump is weaker evidence even with a small p. |
| D4.3 | Trend Map per cell: **Sen's slope + original Mann-Kendall** on annual aggregates, **Wilks (2016) FDR, α_FDR = 0.10**; significant cells stippled with a dot (not colour only). Colour scale symmetric at the 95th percentile of \|slope\|. | SPEC §4.8; robust to outliers; avoids one extreme cell washing out the map. |
| D4.4 | Bundled regions render automatically; arbitrary regions ("around the current spot", 10° × 10°) need an explicit click (2.9 MB live request). | Offline demo + no surprise downloads. |
| D4.5 | Scan and per-cell tests run in a Comlink Web Worker; the pure core (`workers/analysisCore.ts`) is unit-tested. | Keeps the UI responsive; testable without a browser. |
| D4.6 | Explore layout: globe is a sticky full-height left column; all controls live in the right column. | The map overlay stays visible while reading the results. |
| D4.7 | GIBS label layer switched to `Reference_Labels` (Level 9). | `Reference_Labels_15m` returned HTTP 500 for many tiles. |

## Phase 5 — Case Files, Time Machine, Compare, Learn, BYOD

| # | Decision | Why |
|---|---|---|
| D5.1 | Five cases: **Snow goes both ways** (home region, opposite directions), **Arctic fever**, **The vanished sea**, **Home base: Bishkek** (data artefact lesson), **Almost significant**. East Africa stays a Trend Map region only. | Each story verified on real data; each teaches one skill. |
| D5.2 | Tour numbers are **computed at runtime** from the bundled data (`features/case-files/facts.ts`) and guarded by **story regression tests** (`content/cases.test.ts`). | Text can never drift from the charts; a re-prefetch that breaks a claim fails CI. |
| D5.3 | "Almost significant" step 3 shows that the 1981–2010 slope (+0.44 °C/decade) is twice the full-record slope (+0.22): short windows give wobbly trends. | Honest: the original idea ("more years shrink uncertainty") was not what the data showed. |
| D5.4 | Aral "the model can't see the lake shrink" lesson rests on the verified fact that land ET = 0 for the cell in every month; phrased as "suggests", not "proves". | We cannot inspect MERRA-2's land mask from POWER directly. |
| D5.5 | Compare difference test: z = (b_B − b_A)/√(SE_A² + SE_B²) with AR(1)-adjusted SEs, places treated as independent (stated in the UI). | Simple, transparent; neighbouring places are not fully independent — disclosed. |
| D5.6 | Time Machine uses bundled Aral images in the case (offline) and live GIBS WMS for any place (±2° box, user-selected dates from 2000-02-24). | SPEC §4.10. |
| D5.7 | BYOD CSV: tolerant parser (metadata lines skipped, delimiter + date/value columns detected, declared and common fill values removed, daily → monthly means, annual data supported); analysed fully client-side. Giovanni guide in Learn. | SPEC §4.13 — covers MODIS, OMI, AIRS, GPM, GLDAS without a backend. |
| D5.8 | Fixed ECharts band stacking (`stackStrategy: 'all'`). | Default same-sign stacking broke the CI band whenever its lower edge was below 0. |

## Phase 6 — polish

| # | Decision | Why |
|---|---|---|
| D6.1 | Bundle Blue Marble tiles z0–4 (341 tiles, 3 MB) behind a `gibsfb://` MapLibre protocol: network first, bundled fallback. | The globe stayed black offline; the demo must not depend on Wi-Fi. Verified by `npm run smoke` (offline context). |
| D6.2 | Smoke test (`scripts/smoke.cjs`) runs the production build twice: online (verdict, scan, all modes) and with every external host blocked (all 21 Case File steps, Time Machine images, offline globe). | Proves the offline promise automatically. |
| D6.3 | axe-core WCAG 2 A/AA audit on Explore, Case Files, Compare, Learn and a tour step, dark + light: 0 violations after fixes (marker role, combobox ARIA, light-theme stamp colour #8f4300). | SPEC §7 accessibility. |
| D6.4 | Tour card is not a scroll container (has a Minimise button instead). | `overflow-y: auto` on a fixed element over the WebGL canvas produced a black compositing artefact over the globe. |
| D6.5 | MapLibre container observed with ResizeObserver → `map.resize()`. | MapLibre only listens to window resizes. |
| D6.6 | Measured first load (production build, 10 Mbit/s, 150 ms RTT): FCP 0.65 s, first verdict 1.8 s; initial JS ≈ 83 kB gzip, map and chart lazy. | SPEC §7: < 3 s. |

## Feature — Site check (climate suitability score, requested after submission)

| # | Decision | Why |
|---|---|---|
| D8.1 | (superseded by D8.8) The 0–100 score was first a **climate-only** screening; the panel always lists what is NOT included (earthquakes first, then slope, flood zones, mudflows, soils, roads, population, zoning). | Our data are NASA POWER climate fields on ~50 km cells. Pretending to assess building siting would mislead — and in Central Asia seismic hazard dominates siting. |
| D8.2 | Polygon → sample the centroid + every MERRA-2 cell centre inside it (max 6 point requests); statistics averaged, ranges shown. Polygons > 10° across are refused; areas smaller than a grid cell get a resolution note. | Same data path as Explore (bundled/cached/live); honest about resolution. |
| D8.3 | Factors from the last 30 complete years: hottest/coldest hour of the year, max monthly dew point, frost days, wettest month, topsoil wetness, annual precipitation, deepest monthly snow, mean 10 m wind, all-sky sunlight (2001 → only), plus significant 1981 → trends of the hottest hour and of rainfall. | Each maps to a concrete building concern (heat stress, heating, flooding, water supply, roof load, wind load, solar yield, growing risk). |
| D8.4 | Sub-scores via linear ramps with documented thresholds (`src/content/siteRules.ts`), weights per building type (hospital, school, housing, warehouse, solar plant). Rules are plain data, easy to change. | Transparent and debatable — better than a black box. |
| D8.5 | Total = **weighted geometric mean** (floor 5), not arithmetic. | With an arithmetic mean Yakutsk (coldest hour −53 °C) scored 79 for a hospital and Delhi (hottest hour 47 °C) 73; a single critical factor must not be averaged away (same idea as the UN HDI). Now Yakutsk 63, Delhi 50, Madrid 84. |
| D8.6 | Rainfall-trend penalty ignored where annual precipitation < 150 mm. | A +20 %/decade change of almost nothing is meaningless (Sahara). |
| D8.7 | Building type and polygon are stored in the share link (`site=…&poly=lat,lon;…`). | Same as every other view. |
| D8.8 | **Ground checks added** after user feedback (“seas and mountains get high scores”): MODIS_Water_Mask (250 m), ASTER_GDEM_Color_Index (elevation, ~30 m source, read at ~250 m), NDH_Landslide_Hazard_Distribution_2000 (1 km) via GIBS WMS, decoded exactly with the official GIBS colormaps (`scripts/gen_colormaps.py` → `src/data/gibsColormaps.ts`). Verified: 100 % of pixels match a colormap entry. | Climate alone cannot see water or relief. |
| D8.9 | Slope: 3×3 mean filter, then central differences over ~500 m; “gentle” = slope ≤ 15 %. | DEM colours are 5–50 m bins; without smoothing and a wide baseline the bins would create fake slopes (≤ ~5 % error this way). |
| D8.10 | Hard stops: ≥ 50 % water → total ≤ 3; < 10 % gentle land or mean elevation > 4500 m → total ≤ 15 (“Not buildable”). Weakest link: total ≤ 25 + 0.75 × worst ground sub-score. Ground weighs 45 % of the total (40 % for solar plants). Shorelines (≤ 25 % water) are not penalised. | Measured on real data: Atlantic 3, Issyk-Kul 3, Everest 15, Tian Shan peaks 25 (was 42 before the weakest-link rule), Bishkek valley 85, Sydney coast 94. |
| D8.11 | Ground maps are fetched with 3 retries. If the water mask still fails: ASTER has no data over the sea → ≥ 50 % missing elevation is treated as water; otherwise the result is shown as **“Incomplete check”** without a number and with a retry button. | One transient GIBS failure once scored Issyk-Kul 89 — never again silently. |

## Feature — sharp map and easier reading (user request 2026-11-10)

| # | Decision | Why |
|---|---|---|
| D9.1 | Blurry squares came from Blue Marble (500 m, last level z8) stretched at high zoom. From z7.5 the Satellite layer fades into **NASA HLS 30 m** imagery (Landsat 8/9 + Sentinel-2); map max zoom 12.5. | HLS is the sharpest free NASA imagery on GIBS (CORS `*`, no key). Its tiles stop at z12; past ~12.5 pixels only get bigger. |
| D9.2 | HLS is daily with clouds and swath gaps, so the app picks the date: newest first, 30 days back, 6 parallel 64 × 64 probes, stops at the first near-perfect image (coverage ≥ 0.9, cloud ≤ 3 %); otherwise the best score wins, ties → newer; a second image fills gaps when the best covers < 98 % of the view; nothing is shown below score 0.35. Re-probe when the centre leaves the middle of the probed box or the zoom changes by ~2 levels. | A single "latest" day would show clouds or empty stripes most of the time. Probing the actual view keeps it relevant (zoomed into Bishkek, snow on mountains 30 km away no longer decides). |
| D9.3 | On-map caption names source, date and resolution ("Landsat 8/9 · 4 Nov 2026 · 30 m per pixel (NASA HLS)"), and says honestly when nothing clear was found or GIBS is unreachable (offline). Attribution starts folded in the (i) button. | Provenance stays visible without the attribution box covering the layer switcher. |
| D9.4 | Third base layer **Relief 30 m** (ASTER colour shaded relief): always cloud-free, labelled "ground shape, not a photo". | Fallback where clouds/polar night block imagery; useful with the Site check. |
| D9.5 | Trend Map cells (~50 km climate grid) fade to 38 % opacity when zoomed in; they are not sharpened. | The squares are the real resolution of MERRA-2 — drawing them finer would invent detail. |
| D9.6 | Explore answers the challenge's four questions in one row (What · Where · By how much · Is it significant?). | The challenge asks exactly these; judges and students see the answer before the evidence. |
| D9.7 | "In plain words" sentences: signal-to-noise as "×-times the usual ups and downs", the 95 % CI as a range of rates (and whether it includes zero), whether the two tests agree, how many of the N most extreme years fall in the last R years **compared with chance (N·R/n)**, and the highest/lowest year. Skipped when ties make the ranking ambiguous. | Translate the numbers without adding claims; the record count is descriptive and always shown next to its chance expectation. |
| D9.8 | "Decade by decade" dot plot (1981–1990, 1991–2000, …) on a shared scale with a guide at the first decade; values in an aligned text column; unfinished decades as hollow dots and reported separately ("2021–2025 so far"). Dots, not bars. | Bars imply a zero baseline (meaningless for −7 °C); a 5-year decade is noisier, so the headline compares complete decades. |
| D9.9 | `src/content/i18n/en.test.ts` scans every dictionary string for "there is no trend"-type claims. | Guards the CLAUDE.md wording rule automatically. |

## Design pass (user request 2026-11-11)

| # | Decision | Why |
|---|---|---|
| D10.1 | Explore regrouped: **where** (globe + place picker) in the sticky left column, **what and the evidence** on the right. Chart starts at ~690 px instead of ~940 px on a 1440 × 900 screen. | The right column was seven equal boxes; the chart sat below the fold. |
| D10.2 | Answer card is the one hero block per screen: accent hairline, no boxes inside boxes (hairline dividers), 24 px rate with a direction arrow in the variable's diverging pole colour, a sparkline of yearly values + trend, verdict in the stamp colour with its glyph. | DESIGN principle 1 — the number is the hero; colour never alone (arrow shape + sign, glyph + word). |
| D10.3 | Variable picker became theme tabs (Heat 5 · Water 7 · …) with the chosen theme's chips; the variable card is merged below it: definition and source type always visible, "why it may change / source details" one click away (open by default inside Case Files, where a tour step points at it). | Saves ~200 px; source type (reanalysis vs satellite) stays on screen, as principle 4 requires. |
| D10.4 | Tools are a quiet one-line toolbar (`.btn-tool`); the chart has a title (variable · place · period · units) and a two-row toolbar. | Fewer competing borders; the chart explains itself in screenshots. |
| D10.5 | Case Files: case number on the folder tab, variable chips, "N steps →", and a sixth dashed card "Your own case" leading to Explore. | The grid had an empty slot and the tab was nearly invisible. |
| D10.6 | Panels get a soft shadow / inner highlight (`--panel-shadow`). axe-core WCAG 2 A/AA re-run on Explore, Case Files, Compare, dark + light: 0 violations. | Depth without more borders; accessibility kept. |

## Challenge checklist: five steps + region + sharper map (user request 2026-11-12)

The user sent the organisers' slide: *"Your app should be able to: 1. decide on
the data variable(s); 2. choose a region; 3. select the time period; 4. create
the time-series and examine it — does it appear to have a trend? 5. analyze the
trend for significance."*

| # | Decision | Why |
|---|---|---|
| D11.1 | Step 2 was only "a point". Added **region analysis**: Explore switch *One point / A region*; region = box of 2°, 4°, 6°, 10° around the pin or drawn with two clicks on the map (≤ 10° per side, POWER's limit — a larger drawing is trimmed and the user is told). The series is the cos(latitude)-weighted mean of the POWER regional grid cells inside the box; chart, period, tests, exports and share link (`box=`) work exactly as for a point. | Objective 2 of the challenge and step 2 of the slide. Area weights because cells are equal in degrees, not in km². |
| D11.2 | A box smaller than one grid cell uses the nearest cell and says so; Detective Scan (19 variables) stays point-only and is disabled in region mode. | Honest about resolution; 19 regional requests would be slow and rude to the API. |
| D11.3 | Under the steps a region shows "an area average can hide opposite trends" with a link to the Trend Map of the same box (same request, cached). | The challenge text itself warns that one process gives opposite trends in different places. |
| D11.4 | The hero card became **"Your investigation in five steps"**, numbered exactly like the slide: 1 Variable, 2 Region, 3 Time period, 4 Time series — does it appear to have a trend?, 5 Is the trend significant? Each step jumps to its control. Step 4 answers "by eye" from the signal-to-noise ratio (≥ 2 "clearly", ≥ 1 "seems to", else "not obvious by eye") before step 5 gives the test. | Judges can tick the slide off line by line; looking first and testing second is also the right scientific order. |
| D11.5 | **Close-up map: Sentinel-2 cloudless 2025 (10 m, ESA Copernicus data, mosaic by EOX) + OpenStreetMap names**, default from zoom 6; max zoom 14. NASA layers stay one click away: *Recent 30 m* (clearest HLS image of the last 30 days), *Today 250 m* (MODIS), *Relief 30 m* (ASTER). | The user asked for a sharper map; GIBS has nothing sharper than 30 m (DATA_NOTES §10). The mosaic is free, key-less, CC BY-NC-SA 4.0, attributed in the map, footer and README, and labelled "not a NASA product". It is a backdrop only — every number still comes from NASA POWER/GIBS. ESA is a Space Apps partner agency and half of NASA's own HLS is Sentinel-2. |
| D11.6 | High-DPI screens (devicePixelRatio ≥ 1.5) load tiles one level deeper (128 CSS px per tile). | Phones and retina laptops were showing every tile stretched 2–3×. |
| D11.7 | Session environment: a personal cloud environment `nasa-crack` with `tiles.maps.eox.at` added to the allowed hosts (approved by the user). | Needed to verify the tile service with real requests. |

## Sherlock and the PDF report (user request 2026-11-14)

| # | Decision | Why |
|---|---|---|
| D12.1 | The "What should I investigate?" wizard became **Sherlock**: the same three questions (kind of change, place, period), but instead of only suggesting variables it tests all 19 at the place and writes a report. The suggested variables are kept as "leads" that open in Explore. | The user asked for a button that ends in a plain-language PDF report. |
| D12.2 | The report is built by a pure function (`src/features/sherlock/report.ts` → `ReportDoc`) from the same statistics and the same dictionary sentences as Explore; the screen preview and the PDF are two renderers of that one document. | One source of truth: a number in the PDF cannot differ from the app, and the wording rules (never "there is no trend") are unit-tested on every bundled place × theme (85 reports). |
| D12.3 | Report structure: facts of the case → the short answer (three counters + one paragraph + the clearest changes) → the most telling variables for this kind of place, each with why/what/finding/p-value sentence/chart/plain facts/cautions → how to read the report → table of all 19 → sources with a link that reopens the case. | Answer first, evidence second, caveats before the big table so its words are already defined. |
| D12.4 | Verdicts in the report use the plain per-variable test (as in Explore). Rows that are significant alone but not after the Benjamini–Hochberg correction get a `*`; records that look like one sudden jump get a `†` and never appear among "the clearest changes". | 19 tests at once produce false alarms; a data-source jump (Bishkek cloud cover) must not be reported as a finding. |
| D12.5 | PDF made in the browser with **jsPDF 4** (MIT, lazy-loaded ≈ 130 kB gzip) and embedded **Inter** Regular/SemiBold TTF (OFL 1.1, `public/fonts/`, from `@expo-google-fonts/inter`), subset by jsPDF → ≈ 135 kB per report, text selectable, charts as vector lines, links clickable. | No backend allowed. The standard PDF fonts cannot print −, ≈, ≥ or non-Latin place names; printing through the browser dialog is not a "download". Verified with `pdftotext`/`pdftoppm`: all characters survive. |
| D12.6 | Layout keeps headings with what they introduce, never splits a bullet across pages, and repeats nothing: 4–6 A4 pages. | Readability on paper. |
| D12.7 | Sherlock reports one point (grid cell), not a region. | All 19 variables for a point come in one request (and offline for bundled places); a region would need 19 regional requests. |

## Fewer buttons, Sherlock first, five steps verified (user request 2026-11-15)

| # | Decision | Why |
|---|---|---|
| D13.1 | **Sherlock is the page's main action**: the filled, glowing button in the place header (where Detective Scan used to be), with a second line "investigate → PDF report" and a small periodic "looking" motion of the magnifier (off under `prefers-reduced-motion`). | The user asked for more emphasis on Sherlock. |
| D13.2 | Visible controls on Explore went from 69 to 54 (measured in the browser). Tools row: Detective Scan · Trend Map · **More tools ▾** (Time Machine, Site check, Bring your own data). Detective Scan stays one click away, as the brief asks. | Five equal tool buttons plus a competing primary button; the three in the menu are the least used. |
| D13.3 | Each of the five steps is one control (the whole cell is clickable, a chevron instead of a "Change" link). | Five text links gone, same function, bigger targets. |
| D13.4 | Place panel: the separate Latitude / Longitude / Go form is removed — the search box already accepts "lat, lon" (an invalid pair now gets a hint) — and five quick picks are shown instead of eight. | Three duplicate controls; the brief's "enter lat/lon" is still met. |
| D13.5 | Chart: "Anomalies" and "Analyse: yearly / monthly" moved behind **Options ▾** (opens by itself when either is not at its default). Exports: one **Download ▾** (series CSV, statistics CSV, chart PNG) + Copy share link. | Rarely changed settings and four export buttons in a row. |
| D13.6 | Map layer "Today 250 m" (daily MODIS) removed; Detail 10 m, Recent 30 m and Relief 30 m stay. MODIS imagery is still used by the Time Machine. | The cloudiest and blurriest of the four layers; "Recent 30 m" already shows a dated, recent NASA image. |
| D13.7 | The five steps of the organisers' slide are verified by `scripts/dev/verify_five_steps.cjs` (drives the production build) and `scripts/dev/verify_five_steps.py` (recomputes from NASA's live regional answer with SciPy / pymannkendall, no app code). Result 2026-11-15, precipitation, 6° region around Bishkek, 1991–2020: 120 grid cells, monthly area mean and yearly totals identical, OLS slope 16.228 mm/yr per decade, plain p 0.1719, R² 0.0656, Kendall τ 0.1770, MK S 77, MK p 0.1751, Sen 14.858 — all equal to the app's export. | The user asked to check that the code really does the five steps, not just that the screens exist. |

## Redesign and performance pass (2026-12-23)

* **Deferred loading.** The map, the chart library and the magnifier are
  requested when their panel nears the screen (`lib/useInView.ts`); with "save
  data" on, the map waits for a click.
* **Magnifier without three.js.** One fragment shader (≈ 2 kB gzipped) is enough
  for a single object; a 3D library would have cost more than the chart.
* **Answer before map on phones**, via grid areas (`.explore-grid`), with the
  answer card's height reserved while data load.
* **Fixed:** charts kept the old theme's colours after a theme switch; the skip
  link rewrote the URL hash and could leave the current view.

## Blank page fix (2026-12-23)

A browser without WebGL 2, or one file that failed to download, unmounted the whole
app: there was no error boundary. The redesign pass had only tested the magnifier
without WebGL, not the globe.

- Error boundaries around the globe, the chart, the magnifier, each view and the app.
- `index.html` carries a loading line that turns into an error message with a Reload
  button if the app cannot start. Its few English strings are the exception to "UI
  strings live in `en.ts`": they must show when no script of ours has run.
- `npm run smoke` checks all three failure cases.

## Audit fixes (user request 2026-12-24)

An audit drove the built site through a shifted clock, a silent NASA, hostile links and random clicks. Every fix below has a test.

| # | Decision | Why |
|---|---|---|
| D14.1 | A request's `end` is the newest year worth having, **not a condition**. Bundled data are used whatever year they stop at, live answers are cut to finished years, and every label takes its last year from the data (`trimPoint`, `lastYearOf`). Presets and Case Files always use the bundled copy; run `npm run prefetch` each spring to add a year. | On 1 January "last complete year" becomes a year that is in no bundled file: offline, every preset and most case steps stopped opening. Online, the app claimed a year NASA had not finished. |
| D14.2 | An answer kept in IndexedDB expires: after **7 days** if it lacks the newest year, after **180 days** otherwise. An old copy is still used when NASA does not answer. An answer without a single value is an error and is never saved. | An answer from January, without the last months, was kept for good. |
| D14.3 | A request is given up after **30 s of silence** (any byte restarts the clock, so slow connections are fine) and dropped when the visitor moves to another place. | Two silent requests filled both slots of the queue and blocked every later place, without a message. |
| D14.4 | A Trend Map belongs to one variable and one region. Choosing another takes the old map away; late answers are dropped. The Site check does the same with its outline. | The legend changed while the cells stayed: temperature cells under a precipitation label. |
| D14.5 | A typed year applies once it is complete. The entered year wins: if it passes the other end, that end opens up to the edge of the record. | The box corrected every keystroke: typing 1995 gave 2023–2025. |
| D14.6 | Another view, place or case is a new history entry, and so is an open dialog (`lib/history.ts`). Variable, period and case step still update the address in place. The address is read on `popstate` (at once) and again on `hashchange`. | Back left the site; on a phone Back is how people close a window. |
| D14.7 | A crossed Site check outline is untangled (2-opt) when it is closed, and the sampled middle is always inside the area. | For 4 corners clicked at random, 1 centre in 6 lay outside, once 245 km away. |
| D14.8 | Compare uses the same years on both sides, up to the earlier of the two ends. | A bundled place can stop a year before a live one. |

## Minimal dark redesign (user request 2026-12-24)

| # | Decision | Why |
|---|---|---|
| D15.1 | **Only the Earth and the data have colour.** The interface is black, white and grey; the page is true black and the globe hangs in it without a frame. Replaces the blue-grey panels, the cyan accent, the gold magnifier and the pills. See `docs/DESIGN.md`. | The user asked for a minimalist dark style. With seven competing colours gone, the two that are left (place and answer) carry the page. |
| D15.2 | Colour says the direction of a change, **line style says how strong the evidence is**: solid, dashed, dotted. It replaces the stamp (rotated, capitals, a colour of its own). | The old trend line was orange whatever it showed. Now a line can be read alone: a dotted red line is "warmer, but not proven". |
| D15.3 | Blocks are separated by a hairline and space; only menus, dialogs, tooltips and the case card have a surface. Icons are left where a word would not do: search, theme, warning. | Fifteen boxes on one page made everything equally loud. |
| D15.4 | Case Files is a list with the record behind each case, computed live from the bundled data (`record` in `src/content/cases.ts`). | The cards said nothing about the data; the lines show at a glance that one case goes both ways and another is dashed. |
| D15.5 | The globe starts as a whole Earth, whatever the size of its box, and keeps its size when it flies to another latitude (`wholeEarth` in `GlobeMap.tsx`; set once the style has loaded, because until then the map is flat and cannot stand above 78° N). | A fixed zoom cut the globe on phones and made it swell near the poles. |
| D15.6 | One typeface (Inter with optical sizes). The second one is removed. | Same voice on screen and in the PDF, Greek and Cyrillic covered, one font file less to load. |
| D15.7 | The Site check shows the earthquake warning beside the score, not only in the list under it. | A high score in Bishkek must not be read without it. |
| D15.8 | Sherlock's PDF follows the same rules on white. "Report made" uses the visitor's own date. | One document, two renderers. In Kyrgyzstan the UTC date was yesterday's until 6 in the morning. |
| D15.9 | Without NASA's map server, tiles deeper than the bundled ones are cut from the deepest bundled tile and enlarged (`bundledTile` in `GlobeMap.tsx`). | Zoomed to a region offline, the map was black behind the cells on sharp screens. |

## Unusual answers (2026-12-25)

Found by opening every quick pick with every variable, at ten screen widths.

| # | Decision | Why |
|---|---|---|
| D15.10 | A large number has small units: "+0.30" large, "°C per decade" small, on their own line where the column is narrow. | "+0.11 MJ/m²/day" ran into the next answer on tablets. |
| D15.11 | Where a value never varies, the answer is "Always 0 cm" and "Nothing to test". | It said "—" and "Can't tell", and under them "Insufficient data", although the record is complete. |
| D15.12 | "The evidence for a real trend is strong" is written only for a steady change that both tests find. If the second test does not find it, or the record looks like a jump, the text says so (`verdictMeaning`). The verdict itself is still p < 0.05. | The page praised the evidence and doubted it a few lines below. For the cloud cover of Bishkek it praised the very jump that a case file shows to be a change of source. |
| D15.13 | A p-value is never rounded across the limit of its verdict: 0.0967 is written 0.097, not 0.10 (`fmtP`). | "Suggestive, p < 0.10" stood next to "p = 0.10". |
| D15.14 | The caution about the 2001 change of source appears only for periods that contain it (`spansSourceChange`). | It also appeared for 1990–1998. |
| D15.15 | Loading and errors stand where the answer will be. | They were below the tools, out of sight on a phone. |

## Browser test before every deploy (user request 2026-12-24)

| # | Decision | Why |
|---|---|---|
| D16.1 | `npm run smoke:offline` drives the built site without any outside service, and `deploy.yml` publishes only if it passes. NASA is replaced by `scripts/smoke/nasa.cjs`: real format, numbers of the bundled Bishkek record. | The old smoke test was never run by the deploy, and could not be: NASA being slow for a minute would have blocked it. |
| D16.2 | The offline part runs with the clock on 1 January, three years after the last bundled year, and opens every quick pick and every step of every case. | The New Year hole (D14.1) was invisible until the date came. |
| D16.3 | Each old bug was put back once to see the test fail. Three guards hold the New Year label, two the late answers, so one of them alone may break without a visible error. | A test that never failed proves little. |
| D16.4 | Pull requests get the same checks, without publishing. The right to publish is given to the deploy job only. | Errors should show before a merge. |

## First visit (design review, 2026-12-26)

| # | Decision | Why |
|---|---|---|
| D17.1 | The search knows 7,342 towns (Natural Earth, bundled) by English, local and Russian name, and answers when it finds nothing. | It knew only the 17 quick picks: "London" and "Osh" did nothing at all, without a word. A geocoding service would need a key or break offline. |
| D17.2 | The list of matches opens upwards where there is more room. | On a desktop the search stands at the foot of the screen, and half of the list was below it. |
| D17.3 | Charts of anomalies write "usual" at zero, a sign on every other tick, and "°C from usual" as the unit. | The heading said "Air temperature, °C" over values around 0, while the text spoke of 13–15 °C in Bishkek. "Anomalies" was only written under Options. |
| D17.4 | One sentence for newcomers above the place name, until it is closed. | The page opened with an answer and never said what the question was. |
| D17.5 | Step 5 gives the meaning first, the p-value under it, without the limit of the verdict (`verdictShort`). The verdict panel still names the limit. | "p < 0.001" stood directly above "p < 0.05". |
| D17.6 | "Live / Cached / Bundled" became "NASA data, live / saved in this browser / built in"; Detective Scan and Sherlock say what they do, on phones too. | Words of the people who built it, not of those who read it. |
| D17.7 | On touch screens buttons and fields are 44 px high, tabs and quick picks 40 px. Hover colours only with a mouse. | They were 28–36 px; a tapped button kept its hover colour. |

## Air and space (user request, 2026-12-26)

The user did not like the black page of hairlines (D15) and asked for a pleasant, crisp
page with obvious places to click, and with the same amount of information.

| # | Decision | Why |
|---|---|---|
| D18.1 | Sky-coloured page, white panels, navy text; the globe is a window onto space. Replaces the black page without boxes (D15). | The hairlines gave no hint of what belongs together. A panel shows it without a word. |
| D18.2 | What can be pressed has its own surface and mostly an icon; plain text has neither. | On the black page buttons, links and text looked alike. |
| D18.3 | The light theme is the default; a saved choice is respected. | It is easier to read in a classroom and on a projector. The dark one is one press away. |
| D18.4 | One bar a year instead of the small trend lines (`YearBars` replaces `Sparkline`). | The line showed only the result. The bars show the 45 years behind it, and which of them were unusual. |
| D18.5 | Geologica on the screen, Inter stays in the PDF (changes D15.6). | More character in large sizes, the same coverage of Greek and Cyrillic. |
| D18.6 | The search stands above the globe, and before the answer on a phone. "Find my city" is shown from 1024 px only: on a phone the search is directly under it. | It is the first thing to do, and it was at the foot of the screen. |
| D18.7 | No information was removed. Steps, tools, notes and sources are all in place. | The user asked for exactly that. |

## Questions in one's own words (user request "add AI", 2026-12-27)

| # | Decision | Why |
|---|---|---|
| D19.1 | A small neural network of our own (275,487 weights, one byte each) reads the question in the browser. No large language model, no outside service. | A service needs a key, money and a server, and would send the questions of pupils to a third party. It would also stop working offline. |
| D19.2 | The network only reads: topic, direction asked about, trend / forecast / cause, language, words of the place. Numbers and verdicts come from `src/stats`, sentences from `en.ask.ts`, `ru.ask.ts`, `ky.ask.ts`. | A text generator could invent a number. Here a mistake can only be about the subject, and that is shown and can be corrected. |
| D19.3 | The test questions (`scripts/ai/questions.tsv`) were written before the training phrases. Every other one was looked at while the phrases were improved, the other half only gives the score. That score was computed three times during the work, its errors were never looked at. | Otherwise the score would measure memory. |
| D19.4 | The score is compared with counting shared words on the same questions (97 % against 82 %). A unit test fails if the network loses its lead. | A network has to earn its place. |
| D19.5 | Answers are in the language of the question, although the site is in English. This is the one exception to "all strings in `en.ts`": the three files of answers have one type. | Somebody who asks in Kyrgyz should be able to read the answer. |
| D19.6 | Below 60 % certainty Sherlock asks "which of these?". Below 70 % for the direction he gives the result without "yes" or "no". No "yes" or "no" either for a forecast, a cause, one season (the tests use whole years) or a whole country (the capital is tested). | A confident answer to another question is worse than a question back. |
| D19.7 | Under each answer: what the topic was read from (each word is left out once; those that change the certainty most are named), the place, the years, and the next most likely topics as buttons. | The reader can see why, and put it right in one press. |
| D19.8 | Years, seasons and the look-up of a town are plain rules, not learned. The network only marks which words name a place. | A year is a year in every language, and a rule can be tested. |
| D19.9 | The question field stands on the first screen, in Sherlock's window above the three questions, and on the Learn page with its scores and limits. | It is the shortest way in for somebody who does not know the word "variable". |
| D19.10 | The place is found first and cut out; the topic is read from the rest. `train.py` also asks the simplest questions with 300 towns kept out of the training. | The first network scored 97 % too, but "Is it colder in …?" was read correctly for only half of these towns: letters of the name were taken for a topic. Now it is 99.5 %. |
