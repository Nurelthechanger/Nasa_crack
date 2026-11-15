// End-to-end check of the five steps on the organisers' slide, on the production build:
//   1 variable(s) · 2 region · 3 time period · 4 time series · 5 significance.
// Usage:  npm run build && npx vite preview --port 4173 &
//         node scripts/dev/verify_five_steps.cjs <out-dir>
//         python3 scripts/dev/verify_five_steps.py <out-dir>     (independent re-computation)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const out = process.argv[2];
  const BASE = process.env.BASE_URL || 'http://localhost:4173/';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem('etd-onboarded', '1'); });
  await page.goto(BASE + '#explore?lat=42.87&lon=74.59&v=T2M', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-tour=verdict]', { timeout: 60000 });
  const step = async (id) => (await page.locator(id).innerText()).replace(/\s*\n\s*/g, ' | ');
  const stepsText = () => page.locator('[data-tour=answer]').innerText();
  const R = {};

  // ---- 1. decide on the data variable(s)
  let offered = 0;
  for (const tab of await page.locator('#variable-picker [aria-pressed]').all()) { await tab.click(); offered += await page.locator('#variable-picker [role=radio]').count(); }
  await page.locator('#variable-picker').getByRole('button', { name: /^Water/ }).click();
  await page.getByRole('radio', { name: 'Precipitation', exact: true }).click();
  await page.waitForFunction(() => /Precipitation/.test(document.querySelector('[data-tour=answer]')?.innerText ?? ''));
  await page.getByRole('button', { name: 'Run Detective Scan' }).click();
  await page.waitForSelector('text=/significant · .* suggestive/', { timeout: 30000 });
  const scanned = await page.locator('[role=dialog] li.panel').count();
  await page.keyboard.press('Escape');
  R.step1 = { variablesOffered: offered, chartTitle: await step('[data-tour=chart] h3'), variablesTestedAtOnce: scanned };

  // ---- 2. choose a region
  await page.getByRole('radio', { name: 'A region' }).click();
  await page.waitForFunction(() => /area mean of \d+ grid/.test(document.querySelector('[data-testid=region-summary]')?.textContent ?? ''), null, { timeout: 60000 });
  await page.getByRole('button', { name: '6°', exact: true }).click();
  await page.waitForFunction(() => /39\.87–45\.87/.test(document.querySelector('[data-testid=region-summary]')?.textContent ?? '') && /area mean of \d+ grid/.test(document.querySelector('[data-testid=region-summary]')?.textContent ?? ''), null, { timeout: 60000 });
  R.step2 = { region: await page.locator('[data-testid=region-summary]').innerText(), heading: await page.locator('#analysis h2').innerText(), stepCell: await step('[data-testid=step-region]') };

  // ---- 3. select the time period
  await page.fill('#from-year', '1991');
  await page.fill('#to-year', '2020');
  await page.waitForFunction(() => /1991–2020/.test(document.querySelector('[data-tour=answer]')?.innerText ?? ''));
  R.step3 = { period: (await stepsText()).match(/(\d{4}–\d{4})\s*\n\s*(\d+ years[^\n]*)/)?.slice(1).join(' · '), shareLink: await page.evaluate(() => location.hash) };

  // ---- 4. create the time series and examine it
  await page.locator('[data-tour=chart]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const drawn = await page.evaluate(() => {
    const c = document.querySelector('[data-tour=chart] canvas');
    if (!c) return 0;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
  await page.getByRole('button', { name: 'View as table' }).click();
  const tableRows = await page.locator('[data-tour=chart] tbody tr').count();
  R.step4 = { chartPixelsDrawn: drawn, yearlyRowsInTable: tableRows, byEye: await step('[data-testid=answer-how-much]') };
  await page.screenshot({ path: `${out}/step4-chart.png` });

  // ---- 5. analyse the trend for significance
  R.step5 = { answer: await step('[data-testid=answer-significant]'), verdict: (await page.locator('[data-tour=verdict]').innerText()).split('\n').filter(Boolean).slice(0, 6).join(' | ') };
  for (const [id, name] of [['export-series', 'series.csv'], ['export-stats', 'stats.csv']]) {
    await page.locator('[data-tour=export]').getByRole('button', { name: 'Download' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id).click()]);
    await dl.saveAs(`${out}/${name}`);
  }
  await page.locator('[data-tour=verdict]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/step5-verdict.png` });
  R.pageErrors = errors;
  fs.writeFileSync(`${out}/result.json`, JSON.stringify(R, null, 2));
  console.log(JSON.stringify(R, null, 2));
  await browser.close();
})();
