/**
 * The single English dictionary. To add a language, copy this file, translate
 * the values, keep the keys and function signatures (TypeScript enforces it via
 * the `Dict` type), and register it in ./index.ts.
 */
import type { SourceKind, Theme, VarCode } from '../../data/catalog';
import type { Provenance } from '../../data/types';
import type { Verdict, WarningCode } from '../../stats/analyze';
import type { TerrainType } from '../rules';
import { tours } from './en.tours';
import { learnContent } from './en.learn';
import type { BuildingType, FactorId } from '../siteRules';

const pct = (p: number) => {
  if (p < 0.001) return 'less than 0.1%';
  if (p < 0.01) return `about ${(p * 100).toFixed(1)}%`;
  if (p > 0.95) return 'more than 95%';
  return `about ${Math.round(p * 100)}%`;
};

export const en = {
  app: {
    name: 'Earth Trend Detective',
    tagline: 'What is changing, where, by how much — and is it significant?',
    skip: 'Skip to analysis',
  },
  nav: {
    explore: 'Explore',
    cases: 'Case Files',
    compare: 'Compare',
    learn: 'Learn',
    themeDark: 'Night mode',
    themeLight: 'Projector mode',
    themeToggle: 'Toggle light / dark theme',
  },
  common: {
    loading: 'Loading…',
    retry: 'Try again',
    close: 'Close',
    back: 'Back',
    next: 'Next',
    done: 'Done',
    cancel: 'Cancel',
    apply: 'Apply',
    copy: 'Copy',
    copied: 'Copied!',
    open: 'Open',
    yes: 'Yes',
    no: 'No',
    or: 'or',
    years: 'years',
    perDecade: 'per decade',
    learnMore: 'Learn more',
    showMore: 'Show details',
    showLess: 'Hide details',
    unknown: '—',
    /** "2026-11-04" → "4 Nov 2026" */
    day: (iso: string) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
      const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return m ? `${Number(m[3])} ${mon[Number(m[2]) - 1]} ${m[1]}` : iso;
    },
  },
  provenance: {
    label: 'Data',
    live: 'LIVE',
    cached: 'CACHED',
    bundled: 'BUNDLED',
    uploaded: 'UPLOADED',
    describe: {
      live: 'Fetched just now from the NASA POWER API.',
      cached: 'Loaded from this browser’s cache (fetched earlier from NASA POWER).',
      bundled: 'Pre-downloaded from NASA POWER and shipped with the app, so it works offline.',
      uploaded: 'Your own file — analysed only in this browser.',
    } satisfies Record<Provenance, string>,
    fallback: (reason: string) => `Live request failed (${reason}); showing saved data instead.`,
    fetched: (when: string) => `retrieved ${when}`,
  },
  themes: {
    heat: { label: 'Heat', blurb: 'Temperatures, hot days, cold nights' },
    water: { label: 'Water', blurb: 'Rain, humidity, soil moisture' },
    snow: { label: 'Snow & Ice', blurb: 'Snow depth, frost days' },
    sun: { label: 'Sun & Clouds', blurb: 'Sunlight and cloud cover' },
    wind: { label: 'Wind & Air', blurb: 'Wind speed and air moisture' },
  } satisfies Record<Theme, { label: string; blurb: string }>,
  sources: {
    merra2: {
      label: 'Reanalysis · MERRA-2',
      short: 'Reanalysis',
      detail:
        'NASA’s MERRA-2 is a weather model that continuously absorbs satellite and ground observations to reconstruct past weather on a ~50 km grid (0.5° × 0.625°). It is a best estimate, not a direct measurement at this exact spot.',
    },
    'merra2-derived': {
      label: 'Derived from MERRA-2 by NASA POWER',
      short: 'Reanalysis-derived',
      detail:
        'Computed by NASA POWER from hourly MERRA-2 reanalysis fields (for example, the warmest hour of each month). Same strengths and limits as MERRA-2.',
    },
    'srb-ceres': {
      label: 'Satellite-derived · SRB → CERES',
      short: 'Satellite-derived',
      detail:
        'Estimated from satellite observations plus radiation models on a 1° grid (~110 km). The source switches from GEWEX SRB (1984–2000) to CERES SYN1deg (2001 onward), which can create an artificial jump in 2001.',
    },
  } satisfies Record<SourceKind, { label: string; short: string; detail: string }>,
  vars: {
    T2M: {
      name: 'Air temperature',
      definition: 'How warm the air is about 2 m above the ground — roughly where you feel it — averaged over each month.',
      why: 'Extra greenhouse gases trap heat near the surface. Local changes — irrigation, cities, a shrinking lake — can add to or offset that.',
    },
    T2M_MAX: {
      name: 'Hottest hour of the month',
      definition: 'The single warmest hourly air temperature (2 m) in each month. The yearly value is the average of the 12 monthly peaks.',
      why: 'Heat extremes respond to warming and to drier soils: with less water to evaporate, sunshine heats the air instead.',
    },
    T2M_MIN: {
      name: 'Coldest hour of the month',
      definition: 'The single coldest hourly air temperature (2 m) in each month. The yearly value is the average of the 12 monthly lows.',
      why: 'Nights and winters often warm faster than days — especially where snow cover shrinks or the air gets more humid (moist air holds heat at night).',
    },
    T2M_RANGE: {
      name: 'Temperature swing',
      definition: 'The difference between the hottest and the coldest hour in each month.',
      why: 'More clouds or humidity dampen the swing; drier, clearer air widens it.',
    },
    TS: {
      name: 'Ground-surface temperature',
      definition: 'The temperature of the surface itself — soil, snow, water — not the air above it (“skin temperature”).',
      why: 'Follows air temperature, but also reacts to changes in snow cover, vegetation and soil moisture.',
    },
    T2MDEW: {
      name: 'Dew point',
      definition: 'The temperature the air would have to cool to for dew (or frost) to form. A higher dew point means more water vapour in the air.',
      why: 'Warmer air can hold about 7% more water vapour per °C, so dew points often rise with warming — unless the land dries out.',
    },
    FROST_DAYS: {
      name: 'Frost days',
      definition: 'Days when the air cools to its dew point with both below 0 °C, so frost can form. Yearly value = total days per year.',
      why: 'Fewer frost days is a common fingerprint of warmer nights and winters.',
    },
    PRECTOTCORR: {
      name: 'Precipitation',
      definition: 'Rain plus melted snow, as millimetres of water (MERRA-2 bias-corrected). Yearly value = total for the year.',
      why: 'A warmer atmosphere carries more moisture, but shifting winds decide where it falls — some places get wetter, others drier.',
    },
    RH2M: {
      name: 'Relative humidity',
      definition: 'How close the air near the ground is to being saturated with water vapour, in %.',
      why: 'It can fall even while the air holds more water: if temperature rises faster than moisture, relative humidity drops.',
    },
    QV2M: {
      name: 'Specific humidity',
      definition: 'Grams of water vapour in each kilogram of air near the ground — the actual amount of moisture.',
      why: 'Warmer oceans and air supply and hold more vapour; irrigation or drying land change it locally.',
    },
    GWETTOP: {
      name: 'Topsoil wetness',
      definition: 'How wet the top 5 cm of soil is, from 0 (bone dry) to 1 (saturated).',
      why: 'Reacts quickly to rain, heat and evaporation — an early sign of drought or of a wetter climate.',
    },
    GWETROOT: {
      name: 'Root-zone soil wetness',
      definition: 'Wetness of roughly the upper 1 m of soil where plant roots live, from 0 to 1.',
      why: 'Adds up months of rain and evaporation; matters for crops and forests.',
    },
    GWETPROF: {
      name: 'Deep soil wetness',
      definition: 'Wetness of the whole soil column down to bedrock, from 0 to 1.',
      why: 'The slowest to respond — it tracks the long-term water balance.',
    },
    SNODP: {
      name: 'Snow depth',
      definition: 'Average depth of snow on the ground over each month, in cm (land only).',
      why: 'Warming shortens the snow season — but where it stays below freezing, extra moisture can mean more snow.',
    },
    ALLSKY_SFC_SW_DWN: {
      name: 'Sunlight at the surface',
      definition: 'Solar energy reaching flat ground per day, including the effect of clouds and haze.',
      why: 'Changes with cloudiness and with air pollution (aerosols): cleaner air → brighter, more clouds → dimmer.',
    },
    CLRSKY_SFC_SW_DWN: {
      name: 'Clear-sky sunlight',
      definition: 'Solar energy that would reach the ground if there were no clouds. Differences come from dust, smoke, pollution and water vapour.',
      why: 'Mostly tracks aerosols and water vapour.',
    },
    CLOUD_AMT: {
      name: 'Cloud cover',
      definition: 'Percent of the sky covered by cloud, estimated from satellites.',
      why: 'Shifts with circulation and moisture — but satellite cloud records are sensitive to changes in the satellites themselves. Be extra careful.',
    },
    WS2M: {
      name: 'Wind speed (2 m)',
      definition: 'Average wind speed 2 m above the ground.',
      why: 'Near-surface wind changes with large-scale circulation and with surface roughness (forests, buildings).',
    },
    WS10M: {
      name: 'Wind speed (10 m)',
      definition: 'Average wind speed 10 m above the ground — the standard weather-station height.',
      why: 'Same drivers as 2 m wind; less affected by small obstacles.',
    },
  } satisfies Record<VarCode, { name: string; definition: string; why: string }>,
  verdict: {
    label: {
      significant: 'Significant',
      suggestive: 'Suggestive',
      'not-significant': 'Not significant yet',
      insufficient: 'Insufficient data',
    } satisfies Record<Verdict, string>,
    explain: {
      significant: 'p < 0.05 — the evidence for a real trend is strong.',
      suggestive: '0.05 ≤ p < 0.10 — a hint of a trend, but not enough evidence yet.',
      'not-significant': 'p ≥ 0.10 — no significant trend detected for this period. That is not the same as “no change”.',
      insufficient: 'Not enough usable data to test for a trend.',
    } satisfies Record<Verdict, string>,
    headline: (o: { name: string; dir: 'risen' | 'fallen' | 'flat'; perDecade: string; since: number; total: string; from: number; to: number }) =>
      o.dir === 'flat'
        ? `${o.name} here has barely changed since ${o.since} (${o.perDecade} per decade).`
        : `${o.name} here has ${o.dir} by ${o.perDecade} per decade since ${o.since} (≈ ${o.total} over ${o.from}–${o.to}).`,
    chance: (p: number, significant: boolean) =>
      significant
        ? `A trend this strong would appear by chance ${pct(p)} of the time if there were no real change.`
        : `A trend at least this strong would appear by chance ${pct(p)} of the time even with no real change — so no significant trend was detected for this period.`,
    constant: 'This variable does not vary here (for example, there is never any snow), so there is nothing to test.',
  },
  stats: {
    title: 'Evidence',
    slope: 'Trend (OLS)',
    slopeCi: '95% confidence interval',
    total: 'Change over the period',
    pAdj: 'p-value (autocorrelation-adjusted)',
    pRaw: 'p-value (plain OLS)',
    plainOls: 'plain OLS',
    warningsLabel: 'Warnings',
    r2: 'R²',
    n: 'Years of data',
    nMonths: 'Months of data',
    r1: 'Lag-1 autocorrelation',
    nEff: 'Effective sample size',
    mk: 'Mann-Kendall test',
    mkTau: 'Kendall’s τ',
    sen: 'Sen’s slope',
    senCi: 'Sen 95% CI',
    smk: 'Seasonal Mann-Kendall',
    smkSlope: 'Seasonal Sen slope',
    snr: 'Signal-to-noise',
    snrHelp: 'Change over the period divided by the typical year-to-year wobble around the trend line.',
    mkModified: 'Modified MK (Hamed & Rao)',
    methods: 'How these numbers are computed',
    agree: 'OLS and Mann-Kendall agree.',
    disagreeSignificance:
      'The two tests disagree on significance. Mann-Kendall only looks at the order of values (robust to outliers), while OLS uses their size and is corrected here for autocorrelation. Borderline evidence often splits like this — treat it as “not settled”.',
    disagreeDirection:
      'OLS and Sen’s slope point in different directions. The series is probably dominated by a few unusual years; look at the chart before concluding anything.',
    basis: 'Analyse',
    basisAnnual: 'Yearly values',
    basisMonthly: 'Monthly anomalies',
    basisHelp:
      'Yearly values: one number per complete year (default). Monthly anomalies: every month minus its usual value — more points, but neighbouring months are more alike (higher autocorrelation).',
    period: 'Period',
    from: 'From',
    to: 'To',
    resetPeriod: 'Full record',
  },
  warnings: {
    'short-record': 'Short record (under 10 years): trends this short are easily dominated by natural ups and downs.',
    'too-few-points': 'Fewer than 5 data points — a trend test is not meaningful.',
    'strong-autocorrelation': 'Neighbouring values are strongly alike (high autocorrelation), so there is less independent evidence than the number of points suggests.',
    'degenerate-autocorrelation': 'Autocorrelation is so strong that the effective sample size is too small for a test.',
    'methods-disagree': 'The trend tests disagree — see the note below.',
    constant: 'This variable does not vary here.',
    'possible-step': 'This record looks more like a sudden jump than a steady trend. Sudden jumps often come from changes in instruments or data sources — investigate before trusting the trend.',
  } satisfies Record<WarningCode, string>,
  stepDetail: (year: number, size: string) => `Best-fitting jump: ${size} starting in ${year}.`,
  solarStep: 'Source changed in 2001 (SRB → CERES). Default period starts in 2001 to avoid an artificial jump.',
  solarStepActive: 'Your period includes the 2001 source change (SRB → CERES): part of any “trend” may be an artefact.',
  yts: {
    title: 'How many more years?',
    projection: (year: number) => `If this trend continues with the same year-to-year noise, it would likely become significant around ${year}.`,
    already: 'Already significant.',
    never: 'At this rate and noise level it would not become significant within 150 years — the trend is tiny compared with natural variability.',
    caveat:
      'This is a thought experiment, not a forecast: it assumes the slope, the noise and the autocorrelation stay exactly the same. Sometimes a trend just needs more data.',
  },
  steps: {
    title: 'Your investigation in five steps',
    stepNo: (n: number) => `Step ${n}`,
    variable: 'Variable',
    region: 'Region',
    period: 'Time period',
    series: 'Time series — does it appear to have a trend?',
    significance: 'Is the trend significant?',
    change: 'Change',
    pointSub: (coords: string, km: number) => `${coords} · one ~${km} km grid cell`,
    years: (n: number) => `${n} years of monthly data`,
    looks: (dir: 'up' | 'down', strength: 'clear' | 'slight' | 'none') =>
      strength === 'none'
        ? 'Not obvious by eye — the ups and downs are bigger than any drift'
        : strength === 'clear'
          ? `Yes — it clearly ${dir === 'up' ? 'rises' : 'falls'}`
          : `It seems to ${dir === 'up' ? 'rise' : 'fall'}, but single years swing a lot`,
    flat: 'Practically unchanged',
    total: (v: string, from: number, to: number) => `≈ ${v} over ${from}–${to}`,
    seeChart: 'See the chart ↓',
    seeEvidence: 'See the evidence ↓',
    sig: {
      significant: 'Yes',
      suggestive: 'Not quite — suggestive',
      'not-significant': 'Not yet',
      insufficient: 'Can’t tell',
    } satisfies Record<Verdict, string>,
    sigSub: (p: string, agree: boolean) => `${p} · ${agree ? 'both tests agree' : 'the two tests disagree'}`,
  },
  region: {
    scope: 'Analyse',
    point: 'One point',
    area: 'A region',
    pointHelp: 'One ~50 km grid cell at the pin',
    areaHelp: 'Area-weighted average of every grid cell inside a box (up to 10° × 10°)',
    size: 'Size',
    sizeChip: (deg: number) => `${deg}°`,
    draw: 'Draw on the map',
    cancelDraw: 'Cancel drawing',
    drawHint: (corner: number) => (corner === 1 ? 'Click the first corner of your region' : 'Now click the opposite corner'),
    title: (place: string) => `Region around ${place}`,
    titlePlain: 'Region',
    summary: (label: string, cells: number) => `${label} · area mean of ${cells} grid ${cells === 1 ? 'cell' : 'cells'}`,
    summaryLoading: (label: string) => `${label} · loading the grid…`,
    limited: 'NASA POWER serves regions up to 10° × 10°, so the box was trimmed around its centre.',
    nearestOnly: 'This box is smaller than one grid cell, so the nearest cell is used — the same as a single point.',
    loading: 'Fetching the grid of this region from NASA POWER and averaging it…',
    errorTitle: 'Could not load this region',
    errorBody: 'The NASA POWER regional service did not answer. Try again, choose a smaller box, or switch back to one point.',
    spread: 'An area average can hide opposite trends inside the region.',
    openTrendMap: 'Show the Trend Map of this region',
    scanOff: 'Detective Scan tests one point — switch to “One point” to run it',
    csvPlace: (label: string, cells: number) => `region ${label} (cos-latitude weighted mean of ${cells} grid cells)`,
  },
  plain: {
    title: 'In plain words',
    snr: (k: number, unit: 'year' | 'month') =>
      k >= 1
        ? `The change is about ${k >= 10 ? Math.round(k) : k.toFixed(1)}× the usual ${unit}-to-${unit} ups and downs${k >= 2 ? ' — big enough to see by eye on the chart.' : `, so single ${unit}s still swing a lot around it.`}`
        : `The change is smaller than the usual ${unit}-to-${unit} ups and downs, so single ${unit}s can easily hide it.`,
    ci: (lo: string, hi: string, side: 'up' | 'down' | 'both') =>
      `Allowing for random ups and downs, the data fit a rate anywhere from ${lo} to ${hi} per decade (95% confidence interval)${
        side === 'both' ? ' — the range includes zero, so even the direction is not settled yet.' : side === 'up' ? ' — the whole range is above zero.' : ' — the whole range is below zero.'
      }`,
    testsAgree: (significant: boolean) =>
      significant
        ? 'Two different tests — a straight-line fit and the Mann-Kendall rank test — both find a significant trend.'
        : 'Two different tests — a straight-line fit and the Mann-Kendall rank test — agree that the evidence is not strong enough yet.',
    recent: (o: { side: 'high' | 'low'; top: number; recent: number; inRecent: number; expected: number }) =>
      `${o.inRecent} of the ${o.top} ${o.side === 'high' ? 'highest' : 'lowest'} yearly values came in the last ${o.recent} years — chance alone would put about ${Math.max(1, Math.round(o.expected))} there.`,
    extremes: (maxYear: number, max: string, minYear: number, min: string) => `Highest year: ${maxYear} (${max}). Lowest year: ${minYear} (${min}).`,
  },
  decades: {
    title: 'Decade by decade',
    note: 'Average of the yearly values in each decade. A hollow dot marks an incomplete decade.',
    years: (n: number) => `${n} yrs`,
    change: (v: string, first: string) => `${v} compared with ${first}`,
    soFar: (span: string, v: string) => `${span} so far: ${v}`,
    scale: 'Scale',
  },
  chart: {
    title: 'Time series',
    raw: 'Monthly values',
    ma: '12-month mean',
    annual: 'Yearly mean',
    annualTotal: 'Yearly total ÷ days',
    trend: 'Trend',
    band: '95% confidence band',
    anomalies: 'Anomalies (remove seasonal cycle)',
    anomaliesShort: 'Anomalies',
    anomaliesSuffix: 'removed',
    trendBand: 'Trend + 95% band',
    zoomHint: 'Drag the handles below the chart (or use the From/To boxes) to choose a period — the statistics update instantly.',
    table: 'View as table',
    hideTable: 'Hide table',
    yearCol: 'Year',
    valueCol: 'Value',
    monthCol: 'Month',
    anomalyCol: 'Anomaly',
    unitsNote: (monthly: string, annual: string) => `Chart in ${monthly}; trends reported in ${annual}.`,
    empty: 'Pick a place and a variable to see its history.',
  },
  explore: {
    title: 'Explore',
    placeHeading: 'Place',
    searchPlaceholder: 'Search presets or type “lat, lon”…',
    latLabel: 'Latitude',
    lonLabel: 'Longitude',
    go: 'Go',
    presets: 'Quick picks',
    clickMap: 'Click anywhere on the globe to investigate that spot.',
    invalidCoords: 'Latitude must be between −90 and 90, longitude between −180 and 180.',
    gridNote: (coords: string, elev: string) => `${coords} · grid-cell elevation ${elev}`,
    variableHeading: 'Variable',
    themeHeading: 'Variable group',
    tools: 'Investigation tools',

    scanButton: 'Run Detective Scan',
    scanHint: 'Test all 19 variables here at once',
    loadingPlace: 'Fetching 45 years of NASA data for this spot…',
    errorTitle: 'Could not load data',
    errorBody: 'The NASA POWER service did not answer. Check your connection, or pick one of the quick picks — they work offline.',
    mapLayer: 'Map layer',
    layerName: {
      detail: 'Detail 10 m',
      recent: 'Recent 30 m',
      modis: 'Today 250 m',
      relief: 'Relief 30 m',
    },
    layerHelp: {
      detail: 'NASA Blue Marble, then a cloud-free 10 m mosaic of 2025 from ESA’s Sentinel-2 satellites when you zoom in (sharper than any NASA layer; not a NASA product)',
      recent: 'NASA Blue Marble, then the clearest NASA Landsat / Sentinel-2 image of the last 30 days (30 m) when you zoom in',
      modis: 'NASA MODIS Terra true colour from a recent day (250 m, clouds included)',
      relief: 'Shaded relief from NASA’s ASTER elevation model (30 m) — shows the ground shape, not a photo',
    },
    imagery: {
      zoomIn: 'NASA Blue Marble · 500 m per pixel · zoom in for the latest 30 m images',
      zoomInDetail: 'NASA Blue Marble · 500 m per pixel · zoom in for sharp 10 m images',
      detail: (year: number) => `Sentinel-2 cloudless ${year} · 10 m per pixel · ESA Copernicus data, mosaic by EOX`,
      detailError: 'Could not reach the 10 m imagery (offline?) — showing 500 m Blue Marble',
      searching: 'Looking for the clearest recent 30 m image…',
      sensor: { S30: 'Sentinel-2', L30: 'Landsat 8/9' } as Record<string, string>,
      ok: (main: string, filler?: string) => `${main} · 30 m per pixel (NASA HLS)${filler ? ` · gaps filled from ${filler}` : ''}`,
      none: (days: number) => `No clear 30 m image here in the last ${days} days (clouds or no overpass) — showing 500 m Blue Marble; try Detail 10 m`,
      error: 'Could not reach NASA’s 30 m imagery (offline?) — showing 500 m Blue Marble',
      modis: (date: string) => `MODIS Terra · ${date} · 250 m per pixel`,
      relief: 'ASTER elevation model · 30 m per pixel · ground shape, not a photo',
    },
    resultTitle: 'Verdict',
    whyChange: 'Why it may change',
    aboutVar: 'Why it may change · where the data come from ↓',
    aboutVarHide: 'Hide details ↑',
    source: 'Source',
    show: 'Show',
    nearbyPlaces: 'Quick picks',
    morePresets: (n: number) => `+${n} more`,
  },
  sherlock: {
    button: 'Sherlock',
    buttonHint: 'Tell Sherlock where to look: he tests all 19 variables there and writes a PDF report in plain language',
    title: 'Sherlock',
    intro: 'Three questions, then Sherlock examines 19 NASA variables at your place and writes the case up as a PDF report in plain language.',
    step: (i: number, n: number) => `Question ${i} of ${n}`,
    q1: 'Which kind of change interests you most?',
    q2: 'Where should Sherlock look?',
    q2help: 'Use the current spot, a quick pick, or type coordinates.',
    q3: 'Over which period?',
    periods: {
      full: { label: 'Full record', help: '1981 → latest complete year' },
      recent30: { label: 'Last 30 years', help: 'A classic “climate normal” length' },
      satellite: { label: 'Satellite era', help: '2001 → now (best for sunlight & clouds)' },
    },
    working: 'Sherlock is examining the evidence…',
    loadError: 'Sherlock could not get the data for this place. Check your connection, or go back and choose one of the quick picks — they work offline.',
    resultTitle: (place: string) => `Sherlock’s findings: ${place}`,
    download: 'Download the PDF report',
    writing: 'Writing the PDF…',
    downloaded: 'Report saved — look in your downloads.',
    pdfError: 'The PDF could not be created. Please try again.',
    preview: 'In the report',
    leadsTitle: 'Follow a lead yourself',
    open: 'Open in Explore',
    pages: (n: number) => `${n} pages`,
    report: {
      eyebrow: 'Earth Trend Detective',
      title: 'Sherlock’s report',
      subtitle: (place: string) => `What is changing at ${place}?`,
      meta: { place: 'Place', area: 'Area covered', period: 'Period', focus: 'Focus', kind: 'Kind of place', data: 'Data', made: 'Report made' },
      area: (km: number, elev: string) => `One grid cell about ${km} km across — an average for the area, not for one street or field. Cell elevation ${elev}.`,
      periodFull: (from: number, to: number) => `${from}–${to}: the longest reliable record of each variable (sunlight records start in 2001)`,
      periodFixed: (from: number, to: number) => `${from}–${to} (${to - from + 1} years)`,
      kind: (label: string, blurb: string) => `${label}. ${blurb}`,
      kindBasis: (temp: string, precip: string, snow: string) => `Judged from its own averages: ${temp}, ${precip} of precipitation, ${snow} of snow on the ground.`,
      data: (provenance: string, date: string) => `NASA POWER monthly data (${provenance}), retrieved ${date}`,
      provenance: { live: 'fetched live from NASA', cached: 'saved earlier from NASA', bundled: 'copy bundled with the app', uploaded: 'uploaded file' } as Record<string, string>,
      shortTitle: 'The short answer',
      summary: (o: { total: number; significant: number; strict: number; suggestive: number; place: string }) => {
        const things = (n: number) => `${n} ${n === 1 ? 'variable' : 'variables'}`;
        const first = `Sherlock tested ${things(o.total)} that describe the climate at ${o.place}.`;
        const sig =
          o.significant === 0
            ? 'None of them shows a significant trend for this period.'
            : `${o.significant === 1 ? 'One shows' : `${o.significant} show`} a significant trend: a change this steady would rarely happen by coincidence.`;
        const strict =
          o.significant === 0
            ? ''
            : o.strict === o.significant
              ? ` ${o.significant === 1 ? 'It holds' : 'All of them hold'} up under a stricter check that allows for testing ${o.total} things at once.`
              : ` ${o.strict === 0 ? 'None' : o.strict} of them ${o.strict === 1 ? 'holds' : 'hold'} up under a stricter check that allows for testing ${o.total} things at once (many tests always produce a few false alarms).`;
        const sug = o.suggestive ? ` ${o.suggestive === 1 ? 'One more is' : `${o.suggestive} more are`} suggestive — a hint, but not enough evidence yet.` : '';
        return `${first} ${sig}${strict}${sug} For the rest, no significant trend was detected for this period, which is not the same as “nothing is changing”.`;
      },
      strongest: 'The clearest changes:',
      topLine: (name: string, perDecade: string, total: string) => `${name}: ${perDecade} per decade (${total} over the whole period)`,
      nothingClear: 'Nothing stands out clearly here for this period. That can change with a longer record.',
      focusTitle: (theme: string) => `In focus: ${theme.toLowerCase()}`,
      focusIntro: (kind: string, theme: string) => `For a place like this (${kind.toLowerCase()}), these are the most telling ${theme.toLowerCase()} variables to check first.`,
      why: 'Why look here',
      what: 'What it measures',
      chartNote: (from: number, to: number, units: string) => `Yearly values ${from}–${to} (${units}) with the trend line`,
      untestable: 'There is not enough usable data here to test for a trend.',
      caution: 'Caution',
      tableTitle: 'Everything Sherlock tested',
      tableIntro: 'Strongest evidence first. “Per decade” is how fast the variable changes every ten years.',
      col: { variable: 'Variable', perDecade: 'Change per decade', total: 'Over the period', verdict: 'Verdict' },
      weaker: '*',
      weakerNote: '* Significant on its own, but not after the stricter check for testing many variables at once — treat it as a lead, not a result.',
      jump: '†',
      jumpNote: '† This record looks like one sudden jump, not a steady trend. Sudden jumps often come from a change of instrument or data source, so check before trusting it.',
      verdictKey: 'Significant: a trend this strong would appear by chance less than 5% of the time if there were no real change. Suggestive: 5–10%. Not significant yet: more than 10% — the data cannot tell a trend from natural ups and downs.',
      readTitle: 'How to read this report',
      read: [
        '“Significant” means “unlikely to be a coincidence”. It does not mean large, important, or caused by any one thing.',
        '“Not significant yet” does not mean nothing is changing. Often the record is simply too short or too bumpy to tell.',
        'The numbers come from NASA’s MERRA-2 reanalysis: a weather model that is continuously corrected with satellite and ground observations. It is a best estimate for a ~50 km area, not a thermometer at this exact spot. Sunlight and cloud values come from satellite products on a ~110 km grid.',
        'A trend describes the chosen period only. Starting ten years earlier or later can change the answer.',
        'A trend shows that something changed, not why. Finding the cause needs more evidence.',
      ],
      sourcesTitle: 'Check it yourself',
      reopen: 'Open this place in Earth Trend Detective and repeat every test:',
      request: 'The exact NASA request behind this report:',
      allVariables: (n: number) => `(${n} variables)`,
      footer: 'Earth Trend Detective · data: NASA POWER · built for the NASA Space Apps Challenge, not an official NASA product',
      page: (i: number, n: number) => `Page ${i} of ${n}`,
    },
  },
  terrain: {
    polar: { label: 'Polar / sub-polar', blurb: 'Long freezing winters; snow most of the year.' },
    mountain: { label: 'High mountains', blurb: 'High elevation, cold, snowy.' },
    desert: { label: 'Desert', blurb: 'Very little rain (< 250 mm a year).' },
    steppe: { label: 'Semi-arid steppe', blurb: 'Dry (250–500 mm a year), big seasonal swings.' },
    'tropical-humid': { label: 'Humid tropics', blurb: 'Hot and wet all year.' },
    'tropical-seasonal': { label: 'Seasonal tropics', blurb: 'Hot, with a wet and a dry season.' },
    boreal: { label: 'Cold continental', blurb: 'Cold winters with lasting snow.' },
    temperate: { label: 'Temperate', blurb: 'Moderate temperatures and rainfall.' },
  } satisfies Record<TerrainType, { label: string; blurb: string }>,
  scan: {
    title: 'Evidence board',
    subtitle: (n: number, place: string) => `${n} variables tested at ${place}, sorted by strength of evidence.`,
    run: 'Run Detective Scan',
    running: 'Testing every variable…',
    qValue: 'q-value',
    qHelp:
      'When you run 19 tests, a few “significant” results can appear by luck alone. The q-value (Benjamini–Hochberg) adjusts each p-value for the number of tests, controlling the share of false alarms among the discoveries. Verdicts on this board use q.',
    summary: (sig: number, sug: number, total: number) => `${sig} significant · ${sug} suggestive · ${total - sig - sug} not significant (after the multiple-testing correction)`,
    open: 'Open in chart',
    effect: 'Signal-to-noise',
    sortedBy: 'Sorted by verdict (after the correction); records that look like a sudden data jump come after clean ones; then by q-value and signal-to-noise.',
    exportCsv: 'Export results (CSV)',
    unadjusted: (v: string) => `Without the multiple-testing correction this would read “${v}”.`,
    perDecadeShort: '/decade',
    stepShort: 'Looks like a sudden jump — possibly a data-source change.',
    sparkLabel: (name: string) => `${name}: yearly values with trend line`,
  },
  trendMap: {
    title: 'Trend Map — where is it changing?',
    button: 'Trend Map',
    regionLabel: 'Region',
    current: 'Around the current spot (10° × 10°)',
    variable: 'Variable',
    run: 'Map the trends',
    running: (done: number, total: number) => `Testing ${done} of ${total} grid cells…`,
    legendSlope: (units: string) => `Sen’s slope (${units} per decade)`,
    legendSig: 'Dots = significant after FDR control (Wilks 2016, α = 0.10)',
    summary: (pos: number, neg: number, total: number) => `${pos} cells significantly up · ${neg} significantly down · ${total} cells tested`,
    clickCell: 'Click a cell to open its time series.',
    fdrHelp:
      'Testing hundreds of grid cells at once guarantees some false alarms. Following Wilks (2016) we only mark cells whose p-value passes the False Discovery Rate threshold (α_FDR = 0.10), so on average at most 10% of the marked cells are false alarms.',
    noneSig: 'No cell passes the FDR threshold — individually “significant” cells could easily be chance.',
    hide: 'Hide map overlay',
  },
  compare: {
    title: 'Compare two places',
    placeA: 'Place A',
    placeB: 'Place B',
    pick: 'Pick on map',
    diff: 'Difference in trends (B − A)',
    diffNote: (z: string, p: string) => `z = ${z}, ${p} — test of the difference between two slopes (autocorrelation-adjusted standard errors, places treated as independent)`,
    opposite: 'Same variable, opposite significant trends: one place goes up while the other goes down.',
    sameAxes: 'Both charts share the same axes.',
    swap: 'Swap',
  },
  cases: {
    title: 'Case Files',
    intro: 'Five short investigations with real NASA data. Each one teaches one detective skill.',
    open: 'Open case',
    step: (i: number, n: number) => `Step ${i} of ${n}`,
    exit: 'Close case',
    lesson: 'Lesson',
    finish: 'Case closed',
    keys: 'Tip: use ← and → to move through the case.',
    allCases: 'All case files',
    caseNo: (n: number) => `Case #${n}`,
    steps: (n: number) => `${n} steps`,
    ownEyebrow: 'Case #?',
    ownTitle: 'Your own case',
    ownBody: 'Pick any place on the globe and any of the 19 variables — the same tests, the same honest verdict.',
    ownOpen: 'Start investigating',
    collapse: 'Minimise',
    expand: 'Expand',
  },
  tours,
  upload: {
    button: 'Bring your own data',
    title: 'Bring your own data (CSV)',
    intro: 'Analyse any time series — e.g. an area-averaged series exported from NASA Giovanni (MODIS, OMI, AIRS, GPM IMERG, GLDAS) or a CUAHSI HydroShare / Data Rods download. The file never leaves your browser.',
    drop: 'Drop a CSV file here, or click to choose one',
    formats: 'Any CSV/TSV with a date column (2001-01-01, 2001-01, 200101 or 2001) and a numeric column. Header and comment lines are skipped; fill values such as −9999 are removed; daily data are averaged to months.',
    summary: (dateCol: string, valueCol: string, used: number, skipped: number, res: string, from: number, to: number) =>
      `Date column “${dateCol}”, value column “${valueCol}” · ${used} values used, ${skipped} lines skipped · ${res} data, ${from}–${to}`,
    units: 'Units',
    agg: 'Yearly value =',
    aggMean: 'mean of months',
    aggSum: 'sum of months',
    genericError: 'This file could not be read as a time series.',
    annualNote: 'Yearly data: monthly anomalies and the seasonal test are not meaningful and are based on repeated yearly values.',
  },
  site: {
    button: 'Site check',
    title: 'Site check — how suitable is this place for a building?',
    intro: 'Draw an area on the globe and choose what you want to build. We score the ground (water, slopes, altitude, landslides — NASA GIBS maps) and the climate (30 years of NASA POWER data) from 0 to 100.',
    typeLabel: 'Building',
    types: {
      hospital: 'Hospital',
      school: 'School',
      housing: 'Housing',
      warehouse: 'Warehouse',
      solar: 'Solar power plant',
    } satisfies Record<BuildingType, string>,
    draw: 'Draw area on the globe',
    redraw: 'Redraw area',
    drawing: (n: number) => `Click on the globe to add corners (${n} so far). Click the orange first point or press Finish.`,
    zoomTip: 'Tip: zoom in first (+ button or scroll) to draw a town-sized area.',
    finish: 'Finish',
    undo: 'Undo point',
    cancel: 'Cancel',
    clear: 'Clear',
    useSquare: 'Use a 20 × 20 km square around the current place',
    areaInfo: (km2: string, cells: number) => `Area ≈ ${km2} km² · ${cells} NASA grid cell${cells === 1 ? '' : 's'} sampled (each ~50 km)`,
    smallArea: 'Your area is smaller than one NASA climate grid cell: the climate part describes the surrounding ~50 km; the ground part (water, slopes, altitude) is measured inside your area.',
    tooBig: 'This area is more than 10° across. Draw a smaller area — one climate score for a whole country is meaningless.',
    evaluate: 'Score this site',
    evaluating: (done: number, total: number) => `Fetching 45 years of NASA data: ${done} of ${total} grid cells…`,
    scoreFor: (type: string) => `Suitability for a ${type.toLowerCase()}`,
    outOf: '/ 100',
    bands: {
      favourable: 'Favourable site',
      good: 'Good, with precautions',
      challenging: 'Challenging site',
      'high-risk': 'High risk — poorly suited',
    },
    concerns: 'Main concerns',
    strengths: 'Strengths',
    noConcerns: 'No major concern for this type of building.',
    breakdown: 'Score breakdown',
    weight: (w: number) => `weight ${w}%`,
    factors: {
      heat: { name: 'Heat stress', why: 'Hot hours and humid heat stress patients, children and cooling systems.' },
      cold: { name: 'Cold & frost', why: 'Deep cold and many frost days mean heating costs, frozen pipes and icy access.' },
      rain: { name: 'Heavy rain & wet ground', why: 'Very wet months and waterlogged soil raise flooding and foundation risks.' },
      water: { name: 'Water availability', why: 'Low rainfall means the site depends on wells, rivers or pipelines.' },
      snow: { name: 'Snow load & access', why: 'Deep snow loads roofs and can cut road access.' },
      wind: { name: 'Wind exposure', why: 'Strong average winds load roofs, facades and panels.' },
      solar: { name: 'Sunshine', why: 'More sunlight → more solar power and daylight (and more cooling demand).' },
      trend: { name: 'Climate trend', why: 'Significant warming of the hottest hours or big rainfall changes since 1981 suggest growing risk.' },
      land: { name: 'Dry land', why: 'You cannot build on a sea, lake or river — water share from the MODIS water mask (250 m).' },
      slope: { name: 'Gentle slopes', why: 'Steep ground means terracing, retaining walls and landslide risk — slopes from the ASTER elevation model.' },
      altitude: { name: 'Altitude', why: 'High sites are harder to reach, costlier to build and supply, and thin air affects patients and workers.' },
      landslide: { name: 'Landslide hazard', why: 'Share of the area NASA’s global hazard map rates High or Very High for landslides.' },
    } satisfies Record<FactorId, { name: string; why: string }>,
    detail: {
      heat: (hot: string, dew: string) => `Hottest hour of the year ≈ ${hot} °C · most humid month dew point ≈ ${dew} °C`,
      cold: (cold: string, frost: string) => `Coldest hour of the year ≈ ${cold} °C · ${frost} frost days per year`,
      rain: (wet: string, soil: string) => `Wettest month ≈ ${wet} mm/day · topsoil wetness ${soil} (0 dry – 1 saturated)`,
      water: (mm: string) => `${mm} mm of rain and snow per year`,
      snow: (cm: string) => `Deepest monthly snow ≈ ${cm} cm`,
      wind: (ms: string) => `Mean wind ≈ ${ms} m/s at 10 m`,
      solar: (kwh: string) => `${kwh} kWh/m² of sunlight per day (2001 →)`,
      land: (pct: string) => `${pct} % of the area is water`,
      slope: (pct: string, median: string, res: string) => `${pct} % of the land has slopes ≤ 15 % · median slope ${median} % (at ~${res} m resolution)`,
      altitude: (mean: string, max: string) => `Mean elevation ≈ ${mean} m · highest point ≈ ${max} m`,
      landslide: (pct: string) => `${pct} % of the area in High / Very High landslide hazard`,
      trend: (heat: string, heatSig: boolean, pr: string, prSig: boolean) =>
        `Hottest hour ${heat} °C per decade (${heatSig ? 'significant' : 'not significant'}) · rainfall ${pr} % per decade (${prSig ? 'significant' : 'not significant'})`,
    },
    varies: 'Across the area:',
    groundTitle: 'Ground: water, slopes, altitude, landslides',
    climateTitle: 'Climate',
    groundLoading: 'Reading NASA maps of water, elevation and landslide hazard…',
    groundMissing: 'The ground maps (water, elevation, landslides) could not be loaded — this score uses climate only and may be far too high for seas or mountains.',
    blocked: {
      water: (pct: string) => `Not buildable: about ${pct} % of this area is water (sea, lake or river).`,
      steep: (pct: string) => `Not buildable: only ${pct} % of the land is gentle enough (≤ 15 % slope) — this is mountain terrain.`,
      altitude: (m: string) => `Not buildable for this purpose: the mean elevation is about ${m} m.`,
    },
    blockedBand: 'Not buildable',
    incompleteBand: 'Incomplete check',
    incomplete: 'The NASA water map did not load, so we cannot tell whether this area is land or water. Press “Try again” before trusting this score.',
    waterEstimated: 'Water share estimated from missing elevation data (the water map did not load).',
    caveatTitle: 'A screening tool — not a site survey or permit',
    caveats: [
      'Earthquake hazard is NOT included — in seismic regions such as Central Asia it can matter more than everything above. Check national seismic zoning maps.',
      'Not included: river flood zones and mudflows, avalanche paths, soil bearing capacity, permafrost, air quality. Slopes are estimated from a ~250 m elevation grid — small ravines or cliffs can be missed.',
      'Not included: roads, population and demand, distance to existing hospitals or schools, land ownership, zoning rules.',
      'Climate data (NASA POWER) describe ~50 km grid cells; the ground maps are sharper (water 250 m, elevation ~250 m as used here, landslides 1 km) but still not a site survey.',
      'Thresholds and weights are transparent rules of thumb (see Learn → Methods), not engineering standards.',
    ],
    method:
      'Ground (water, slope, altitude, landslides) comes from NASA GIBS maps decoded pixel by pixel; climate comes from 30 years of NASA POWER data. Each factor turns a statistic into a 0–100 sub-score with a simple ramp (e.g. hottest hour ≤ 32 °C → 100, ≥ 45 °C → 0). Sub-scores are combined with weights for the building type using a weighted geometric mean, so one very poor factor cannot be hidden by good ones. Mostly-water, very steep or very high areas are marked “not buildable”, and the total can never exceed 25 + 0.75 × the worst ground sub-score, so a mild climate cannot rescue unbuildable ground.',
    error: 'Could not load NASA data for this area. Check your connection and try again — offline, only the bundled demo places work.',
  },
  timeMachine: {
    title: 'Time Machine',
    button: 'Time Machine',
    before: 'Before',
    after: 'After',
    slider: 'Swipe',
    tip: 'Pick two dates in the same season with few clouds. MODIS Terra imagery exists from 24 Feb 2000; some days have gaps or clouds.',
    alt: (date: string) => `MODIS Terra true-colour satellite image of the area on ${date}`,
    failed: 'Image could not be loaded (no imagery for this date, or you are offline).',
    credit: 'Imagery: NASA GIBS — MODIS Terra Corrected Reflectance (True Color).',
  },
  learn: {
    title: 'Learn',
    intro: 'How the detective works — in plain language.',
    glossary: 'Glossary',
    howTitle: 'How it works',
    methodsTitle: 'Methods (for the curious)',
    giovanniTitle: 'Bring your own data from NASA Giovanni',
    referencesTitle: 'References',
    assumptionsTitle: 'Assumptions & limitations',
    searchGlossary: 'Search terms…',
    tryCase: 'See it in action: open Case #1',
  },
  learnContent,
  export: {
    title: 'Export & share',
    csvSeries: 'Series (CSV)',
    csvStats: 'Statistics (CSV)',
    png: 'Chart (PNG)',
    share: 'Copy share link',
    shareDone: 'Link copied — it reopens exactly this view.',
  },
  glossary: {
    trend: {
      term: 'Trend',
      def: 'A gradual, long-term change in one direction, separate from the ups and downs from year to year. Here: the slope of a straight line fitted through the yearly values.',
    },
    anomaly: {
      term: 'Anomaly',
      def: 'How far a value is from “normal” — here, a month’s value minus the average of that same calendar month over the period. Removes the seasonal cycle.',
    },
    'seasonal-cycle': {
      term: 'Seasonal cycle',
      def: 'The regular rise and fall that repeats every year (summer warm, winter cold). It is not a trend, so we remove it before looking for one.',
    },
    'p-value': {
      term: 'p-value',
      def: 'If there were really no trend, how often would random year-to-year noise alone produce a slope at least this steep? A small p means “chance alone would rarely do this”. It is NOT the probability that the trend is real.',
    },
    'confidence-interval': {
      term: 'Confidence interval',
      def: 'A range of plausible values for the true slope. If we repeated the whole experiment many times, 95% of such intervals would contain the true value.',
    },
    significance: {
      term: 'Statistical significance',
      def: 'We call a trend significant when p < 0.05: the observed change would be unusual (under 5%) if there were no real trend. Significant ≠ large or important; not significant ≠ no change.',
    },
    'mann-kendall': {
      term: 'Mann-Kendall test',
      def: 'A trend test that only asks “do later values tend to be higher (or lower) than earlier ones?”. It ignores the size of values, so a few extreme years cannot fool it.',
    },
    'sens-slope': {
      term: 'Sen’s slope',
      def: 'The median of the slopes between every pair of years. A robust alternative to the straight-line (OLS) slope that is not dragged around by outliers.',
    },
    reanalysis: {
      term: 'Reanalysis',
      def: 'A computer model of the atmosphere that is continuously corrected with real observations (satellites, weather stations, balloons) to reconstruct past weather everywhere. A very good estimate — but not a direct measurement.',
    },
    autocorrelation: {
      term: 'Autocorrelation',
      def: 'When one value resembles the next (a warm year followed by another warm one). Such data contain less independent information than their count suggests, so we widen the uncertainty (“effective sample size”).',
    },
    'effective-sample-size': {
      term: 'Effective sample size',
      def: 'How many truly independent observations the data are worth once autocorrelation is taken into account: n_eff = n·(1 − r₁)/(1 + r₁).',
    },
    'q-value': {
      term: 'q-value (FDR)',
      def: 'A p-value adjusted for running many tests at once. Controlling the False Discovery Rate keeps the share of false alarms among your “discoveries” low.',
    },
    'signal-to-noise': {
      term: 'Signal-to-noise',
      def: 'The total change implied by the trend divided by the typical year-to-year wobble. Above ~2 the trend stands out clearly from the noise.',
    },
    'step-change': {
      term: 'Step change',
      def: 'A sudden jump in a record. Real climate rarely jumps overnight; jumps often mean the instrument, satellite or data source changed.',
    },
    climatology: {
      term: 'Climatology',
      def: 'The long-term average conditions of a place — for example, the average January temperature over 1981–2025.',
    },
    ols: {
      term: 'Least-squares line (OLS)',
      def: 'The straight line that minimises the squared distances to the data points. Its slope is our main trend estimate.',
    },
  },
  footer: {
    power:
      'Data: NASA Langley Research Center’s Prediction Of Worldwide Energy Resources (POWER) project, funded through the NASA Earth Science Division — POWER Monthly and Annual API v2.10.0.',
    gibs: 'Imagery: NASA Global Imagery Browse Services (GIBS), part of NASA’s Earth Science Data and Information System (ESDIS).',
    detail:
      'Close-up map (10 m): Sentinel-2 cloudless 2025 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2025), CC BY-NC-SA 4.0; place names © OpenStreetMap contributors, rendering © EOX. All trend data are NASA’s.',
    disclaimer: 'Built for the NASA Space Apps Challenge. Not an official NASA product.',
  },
};

export type Dict = typeof en;
