/**
 * Smoke test of the production build (run `npm run build` first).
 *   npm run smoke
 * Serves dist/ with `vite preview`, then drives Chromium via Playwright:
 *  1. online: Explore renders a verdict, Detective Scan opens, no page errors
 *  2. OFFLINE (every non-localhost request aborted): all Case Files still
 *     render their numbers from bundled data.
 * Uses the globally installed Playwright (require('playwright')).
 */
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;

function startServer() {
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview server did not start')), 20000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes(String(PORT))) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.on('exit', (c) => reject(new Error(`preview exited ${c}`)));
  });
}

const failures = [];
const check = (cond, msg) => {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    console.log(`  ✗ ${msg}`);
    failures.push(msg);
  }
};

/** Ask Sherlock (theme → current place → full record) and download the PDF report. */
async function sherlockReport(page, topic) {
  await page.getByRole('button', { name: /^Sherlock/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: new RegExp(`^${topic}`) }).click();
  await dialog.getByRole('button', { name: /Next/ }).click();
  await dialog.getByRole('button', { name: /Full record/ }).click();
  await page.waitForSelector('[data-testid="sherlock-download"]', { timeout: 30000 });
  const summary = await page.locator('[data-testid="sherlock-result"]').innerText();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByTestId('sherlock-download').click()]);
  const file = await download.path();
  const bytes = require('fs').readFileSync(file);
  await page.keyboard.press('Escape');
  return { name: download.suggestedFilename(), bytes, summary };
}
const isPdf = (r) => r.bytes.subarray(0, 5).toString('latin1') === '%PDF-' && r.bytes.length > 40000 && /\.pdf$/.test(r.name);

/** Zoom the globe with its own + button (the map object is not exposed in production). */
async function zoomIn(page, clicks) {
  for (let i = 0; i < clicks; i++) {
    // the button disables itself at the closest zoom of the current layer
    const ok = await page
      .getByRole('button', { name: 'Zoom in' })
      .click({ timeout: 1500 })
      .then(() => true)
      .catch(() => false);
    if (!ok) break;
    await page.waitForTimeout(350);
  }
}

(async () => {
  const server = await startServer();
  const browser = await chromium.launch();
  try {
    // ---------------------------------------------------------------- online
    console.log('online');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${BASE}#explore?lat=42.87&lon=74.59&v=T2M`);
    await page.waitForSelector('[data-tour="verdict"]', { timeout: 20000 });
    const verdict = await page.locator('[data-tour="verdict"]').innerText();
    check(/per decade/.test(verdict) && /SIGNIFICANT/i.test(verdict), 'Explore shows a verdict for Bishkek T2M');
    const answer = await page.locator('[data-tour="answer"]').innerText();
    const fiveSteps = ['Variable', 'Region', 'Time period', 'does it appear to have a trend', 'Is the trend significant'].every((q) => answer.includes(q));
    check(fiveSteps && /Is the trend significant\?[\s\S]*Yes/.test(answer) && /per decade/.test(answer), 'the five challenge steps are answered (variable, region, period, time series, significance)');
    check((await page.locator('[data-testid="plain-words"] li').count()) >= 4, 'plain-words summary lists the facts');
    check((await page.locator('[data-testid="decade-dots"] li').count()) >= 4, 'decade-by-decade dot plot renders');
    // step 2: a region instead of one point (area average of the POWER grid)
    await page.getByRole('radio', { name: 'A region' }).click();
    const regionOk = await page
      .waitForFunction(() => /area mean of \d+ grid cells/.test(document.querySelector('[data-testid="region-summary"]')?.textContent ?? ''), null, { timeout: 60000 })
      .then(() => true)
      .catch(() => false);
    const regionSteps = regionOk ? await page.locator('[data-tour="answer"]').innerText() : '';
    check(regionOk && /Region around Bishkek/.test(regionSteps) && /per decade/.test(regionSteps), `region analysis averages the grid (${regionOk ? await page.locator('[data-testid="region-summary"]').innerText() : 'no data'})`);
    check(/box=/.test(await page.evaluate(() => location.hash)), 'the region is kept in the share link');
    await page.getByRole('radio', { name: 'One point' }).click();
    await zoomIn(page, 10);
    const detail = await page
      .waitForFunction(() => /Sentinel-2 cloudless|Could not reach/.test(document.querySelector('[data-testid="imagery-note"]')?.textContent ?? ''), null, { timeout: 60000 })
      .then(() => page.locator('[data-testid="imagery-note"]').innerText())
      .catch(() => 'timeout');
    check(/Sentinel-2 cloudless/.test(detail), `zooming in shows the 10 m mosaic (${detail})`);
    await page.getByRole('radio', { name: 'Recent 30 m' }).click();
    const sharp = await page
      .waitForFunction(() => /NASA HLS|No clear|Could not reach/.test(document.querySelector('[data-testid="imagery-note"]')?.textContent ?? ''), null, { timeout: 60000 })
      .then(() => page.locator('[data-testid="imagery-note"]').innerText())
      .catch(() => 'timeout');
    check(/NASA HLS|No clear/.test(sharp), `"Recent 30 m" finds the latest NASA image (${sharp})`);
    await page.goto(`${BASE}#explore?lat=42.87&lon=74.59&v=T2M`);
    await page.waitForSelector('[data-tour="verdict"]', { timeout: 20000 });
    const rep = await sherlockReport(page, 'Heat').catch((e) => ({ name: String(e).slice(0, 120), bytes: Buffer.alloc(0), summary: '' }));
    check(isPdf(rep) && /Sherlock tested 19 variables/.test(rep.summary), `Sherlock writes a PDF report (${rep.name}, ${Math.round(rep.bytes.length / 1024)} kB)`);
    await page.getByRole('button', { name: 'Run Detective Scan' }).click();
    await page.waitForSelector('text=/significant · .* suggestive/', { timeout: 20000 });
    check(true, 'Detective Scan finishes in the web worker');
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}#explore?lat=42.87&lon=74.59&site=hospital`);
    await page.waitForSelector('[data-tour="site-panel"]', { timeout: 20000 });
    await page.getByRole('button', { name: /20 × 20 km square/ }).click();
    await page.waitForSelector('text=/\\(\\d+ \\/ 100\\)/', { timeout: 20000 });
    check(true, 'Site check scores a 20 × 20 km square around Bishkek');
    for (const mode of ['cases', 'compare', 'learn']) {
      await page.goto(`${BASE}#${mode}`);
      await page.waitForTimeout(1500);
      check((await page.locator('main h1').count()) > 0, `#${mode} renders`);
    }
    check(errors.length === 0, `no page errors online${errors.length ? ': ' + errors.join(' | ') : ''}`);
    await page.close();

    // ---------------------------------------------------------------- offline
    console.log('offline (all external hosts blocked)');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await ctx.route('**/*', (route) => (new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort()));
    const off = await ctx.newPage();
    const offErrors = [];
    off.on('pageerror', (e) => offErrors.push(e.message));
    const cases = { snow: 5, arctic: 5, aral: 5, bishkek: 3, almost: 3 };
    for (const [id, n] of Object.entries(cases)) {
      for (let s = 0; s < n; s++) {
        await off.goto(`${BASE}#cases?id=${id}&step=${s}`);
        await off.waitForTimeout(s === 0 ? 2500 : 1200);
        const text = await off.locator('aside').innerText().catch(() => '');
        // facts that failed to load render as "…" (see features/case-files/facts.ts)
        const unresolved = /… per decade|p = …/.test(text);
        check(text.length > 50 && !unresolved, `case ${id} step ${s + 1}/${n} renders from bundled data`);
      }
    }
    let tiles = 0;
    off.on('response', (r) => r.url().includes('/data/demo/tiles/') && r.ok() && tiles++);
    await off.goto(`${BASE}#explore?lat=78.22&lon=15.65`);
    await off.waitForTimeout(5000);
    check(tiles > 0, `globe falls back to bundled Blue Marble tiles offline (${tiles} tiles)`);
    const offRep = await sherlockReport(off, 'Snow').catch((e) => ({ name: String(e).slice(0, 120), bytes: Buffer.alloc(0), summary: '' }));
    check(isPdf(offRep), `Sherlock's PDF report also works offline (${offRep.name})`);
    await zoomIn(off, 10);
    const offNote = await off
      .waitForFunction(() => /Could not reach/.test(document.querySelector('[data-testid="imagery-note"]')?.textContent ?? ''), null, { timeout: 60000 })
      .then(() => true)
      .catch(() => false);
    check(offNote, 'offline zoom says the close-up imagery is unreachable and keeps Blue Marble');
    await off.goto(`${BASE}#cases?id=aral&step=0`);
    await off.waitForTimeout(2500);
    const imgs = await off.$$eval('[data-tour="time-machine"] img', (els) => els.map((e) => e.naturalWidth));
    check(imgs.length === 2 && imgs.every((w) => w > 0), 'Time Machine images load offline');
    check(offErrors.length === 0, `no page errors offline${offErrors.length ? ': ' + offErrors.join(' | ') : ''}`);
    await ctx.close();

    // ---------------------------------------------------------------- broken browser: never an empty page
    console.log('broken browser');
    const noGl = await chromium.launch({ args: ['--disable-webgl', '--disable-3d-apis'] });
    const bare = await noGl.newPage();
    await bare.goto(BASE);
    const globeNote = await bare
      .waitForSelector('text=The globe needs WebGL 2', { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    check(globeNote && (await bare.locator('[data-tour="verdict"]').count()) === 1, 'without WebGL the globe says why and the analysis still shows');
    await noGl.close();
    const lost = await browser.newPage();
    await lost.route(/assets\/TrendChart-.*\.js/, (r) => r.abort());
    await lost.goto(BASE);
    await lost.locator('[data-tour="chart"]').scrollIntoViewIfNeeded();
    const chartNote = await lost
      .waitForSelector('text=This part didn’t load.', { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    check(chartNote && (await lost.locator('[data-tour="verdict"]').count()) === 1, 'a chart file that fails to download leaves the rest of the page');
    await lost.unrouteAll();
    await lost.route(/assets\/index-.*\.js/, (r) => r.abort());
    await lost.goto(`${BASE}?again`);
    const bootNote = await lost
      .waitForSelector('text=This page didn’t load.', { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check(bootNote && (await lost.getByRole('button', { name: 'Reload' }).isVisible()), 'an app file that fails to download shows a message and Reload, not a blank page');
    await lost.close();
  } finally {
    await browser.close();
    try {
      process.kill(-server.pid, 'SIGTERM'); // kill the whole process group (npx + vite)
    } catch {
      server.kill();
    }
  }
  console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nall smoke checks passed');
  process.exit(failures.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
