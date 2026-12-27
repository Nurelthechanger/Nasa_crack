/**
 * Browser test of the production build (run `npm run build` first).
 *
 *   npm run smoke            the visit below, on the real NASA services, then the rest
 *   npm run smoke:offline    the same with a stand-in for NASA (scripts/smoke/nasa.cjs):
 *                            no outside service can make it fail, so deploys wait for it
 *
 *  1. visit         place, region, Sherlock's PDF, Detective Scan, Site check, all pages
 *  2. offline       every outside request refused, two years from now: every quick pick,
 *                   every step of every case, the globe, the PDF, the Time Machine
 *  3. regressions   what the audit of 2026-12-24 found (docs/DECISIONS.md, D14)
 *  4. brokenBrowser no WebGL, files that fail to download
 *
 * One part only: `npm run smoke:offline -- regressions`.
 * BASE_PATH must be the one the build was made with. First time on a computer:
 * `npx playwright install chromium`.
 */
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { standIn, FIRST, LAST } = require('./smoke/nasa.cjs');

const REAL_NASA = !process.argv.includes('--offline');
const PORT = 4179;
const BASE = `http://localhost:${PORT}${process.env.BASE_PATH ?? '/'}`;
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const CASES = { snow: 5, arctic: 5, aral: 5, bishkek: 3, almost: 3 };
/** The record every complete answer must claim, and never a year more. */
const RECORD = `${FIRST}–${LAST}`;
const newYear = (year) => new Date(`${year}-01-01T06:30:00Z`);

const failures = [];
const check = (cond, msg) => {
  console.log(`  ${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures.push(msg);
};
const until = (promise) =>
  promise.then(
    () => true,
    () => false,
  );

function startServer() {
  // --bypass-lock: a preview opened by hand may stay open
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let said = '';
  proc.stderr.on('data', (d) => (said += d));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview server did not start')), 20000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes(String(PORT))) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.on('exit', (c) => reject(new Error(`preview exited ${c}: ${said.trim()}`)));
  });
}

/** A visitor: a page in its own context (own cache), with the errors it met. */
async function visitor(browser, { device = DESKTOP, nasa, now } = {}) {
  const context = await browser.newContext(device);
  if (nasa === 'refused') await context.route('**/*', (route) => (new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort()));
  else if (nasa) await standIn(context, nasa);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (now) await page.clock.install({ time: now });
  return {
    page,
    context,
    open: (hash) => page.goto(BASE + hash),
    verdict: () => page.waitForSelector('[data-tour="verdict"]', { timeout: 30000 }),
    text: (selector) => page.locator(selector).first().innerText().catch(() => ''),
    title: () => page.locator('main h1').first().innerText().catch(() => ''),
    done: async (name) => {
      check(errors.length === 0, `no page errors: ${name}${errors.length ? ` (${errors.join(' | ')})` : ''}`);
      await context.close();
    },
  };
}

/** Ask Sherlock (theme → current place → full record) and download the PDF report. */
async function sherlockReport(page, topic) {
  await page.getByRole('button', { name: /^Sherlock/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: new RegExp(`^${topic}`) }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /^Full record/ }).click();
  await page.waitForSelector('[data-testid="sherlock-download"]', { timeout: 30000 });
  const summary = await page.getByTestId('sherlock-result').innerText();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByTestId('sherlock-download').click()]);
  const bytes = readFileSync(await download.path());
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  const name = download.suggestedFilename();
  return { name, summary, kB: Math.round(bytes.length / 1024), ok: bytes.subarray(0, 5).toString('latin1') === '%PDF-' && bytes.length > 40000 && /\.pdf$/.test(name) };
}

/** Ask Sherlock a question in someone's own words; the answer and how he understood it. */
async function askSherlock(page, question) {
  await page.getByRole('button', { name: /^Sherlock/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('ask-input').fill(question);
  await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
  await until(page.waitForFunction(() => document.querySelector('[data-testid="ask-answer"]') && !document.querySelector('[role="dialog"] [aria-busy="true"]'), null, { timeout: 20000 }));
  const said = (await dialog.getByTestId('ask-answer').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  return said;
}
const failedReport = (e) => ({ name: String(e).slice(0, 160), summary: '', kB: 0, ok: false });

/** Zoom the globe with its own + button until it disables itself at the closest zoom of the layer. */
async function zoomIn(page, clicks) {
  for (let i = 0; i < clicks; i++) {
    if (!(await until(page.getByRole('button', { name: 'Zoom in' }).click({ timeout: 1500 })))) break;
    await page.waitForTimeout(350);
  }
}
/** Width of the Earth on screen compared with its box (1 = as wide as the shorter side), measured on a picture. */
async function earthSize(page) {
  // the window around the Earth glows faintly: measure against black
  await page.locator('.globe').evaluate((el) => (el.style.background = '#000'));
  const png = (await page.locator('.globe canvas').first().screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (data) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const row = ctx.getImageData(0, Math.floor(img.height / 2), img.width, 1).data;
    const lit = Array.from({ length: img.width }, (_, x) => x).filter((x) => row[x * 4] + row[x * 4 + 1] + row[x * 4 + 2] > 24);
    return lit.length ? (lit[lit.length - 1] - lit[0]) / Math.min(img.width, img.height) : 0;
  }, png);
}
const imageryNote = (page, pattern) =>
  until(page.waitForFunction((p) => new RegExp(p).test(document.querySelector('[data-testid="imagery-note"]')?.textContent ?? ''), pattern, { timeout: 60000 }));

// ------------------------------------------------------------------ 1. a visit
async function visit(browser) {
  console.log(`visit (${REAL_NASA ? 'NASA as it is today' : 'stand-in for NASA'})`);
  const v = await visitor(browser, REAL_NASA ? {} : { nasa: {}, now: new Date(`${LAST + 1}-06-15T08:00:00Z`) });
  const { page } = v;
  const bishkek = '#explore?lat=42.87&lon=74.59&v=T2M';
  await v.open(bishkek);
  await v.verdict();
  const verdict = await v.text('[data-tour="verdict"]');
  check(/per decade/.test(verdict) && /Significant/.test(verdict), 'Explore shows a verdict for Bishkek T2M');
  const answer = await v.text('[data-tour="answer"]');
  const steps = ['Variable', 'Region', 'Time period', 'does it appear to have a trend', 'Is the trend significant'].every((q) => answer.includes(q));
  check(steps && /Is the trend significant\?[\s\S]*Yes/.test(answer) && /per decade/.test(answer), 'the five challenge steps are answered');
  const bars = page.locator('[data-testid="answer-how-much"] [role="img"]');
  check((await bars.locator('.year-bar').count()) === LAST - FIRST + 1, 'one bar for every year of the record');
  await bars.hover();
  check(/\d{4}: [+−][\d.]+ °C from usual/.test(await v.text('[data-testid="answer-how-much"]')), 'a year under the pointer tells its value');
  check((await page.locator('[data-testid="plain-words"] li').count()) >= 4, 'plain-words summary lists the facts');
  check((await page.locator('[data-testid="decade-dots"] li').count()) >= 4, 'decade-by-decade dot plot renders');

  await page.getByRole('radio', { name: 'A region' }).click();
  const averaged = await until(page.waitForFunction(() => /mean of \d+ grid cells/.test(document.querySelector('[data-testid="region-summary"]')?.textContent ?? ''), null, { timeout: 60000 }));
  const region = averaged ? await v.text('[data-tour="answer"]') : '';
  check(/Region around Bishkek/.test(region) && /per decade/.test(region), `region analysis averages the grid (${await v.text('[data-testid="region-summary"]')})`);
  check(/box=/.test(page.url()), 'the region is kept in the share link');
  await page.getByRole('radio', { name: 'One point' }).click();

  if (REAL_NASA) {
    await zoomIn(page, 10);
    await imageryNote(page, 'Sentinel-2 cloudless|Could not reach');
    const detail = await v.text('[data-testid="imagery-note"]');
    check(/Sentinel-2 cloudless/.test(detail), `zooming in shows the 10 m mosaic (${detail})`);
    await page.getByRole('radio', { name: 'Recent 30 m' }).click();
    await imageryNote(page, 'NASA HLS|No clear|Could not reach');
    const recent = await v.text('[data-testid="imagery-note"]');
    check(/NASA HLS|No clear/.test(recent), `"Recent 30 m" finds the latest NASA image (${recent})`);
  }

  await v.open(bishkek);
  await v.verdict();
  const report = await sherlockReport(page, 'Heat').catch(failedReport);
  check(report.ok && /Sherlock tested 19 variables/.test(report.summary), `Sherlock writes a PDF report (${report.name}, ${report.kB} kB)`);
  await page.getByRole('button', { name: 'Run Detective Scan' }).click();
  check(await until(page.waitForSelector('text=/\\d+ significant, \\d+ suggestive/', { timeout: 30000 })), 'Detective Scan finishes in the web worker');
  check((await page.locator('[role="dialog"] li').count()) === 19, 'the evidence board holds all 19 variables');
  await page.keyboard.press('Escape');

  await v.open('#explore?lat=42.87&lon=74.59&site=hospital');
  await page.getByRole('button', { name: /20 × 20 km square/ }).click();
  await until(page.getByTestId('site-score').waitFor({ timeout: 60000 }));
  const score = await v.text('[data-testid="site-score"]');
  check(/\d+\s*\/ 100/.test(score), `Site check scores a 20 × 20 km square around Bishkek (${score.replace(/\s+/g, ' ').slice(0, 60)}…)`);
  check(/Earthquake risk is not in this score/.test(score), 'the earthquake warning stands beside the score');
  for (const mode of ['cases', 'compare', 'learn']) {
    await v.open(`#${mode}`);
    check(await until(page.locator('main h1').waitFor({ timeout: 15000 })), `#${mode} renders`);
  }
  await v.done('visit');
}

// ------------------------------------------------------------------ 2. offline
async function offline(browser) {
  console.log(`offline (all outside hosts refused, 1 January ${LAST + 3})`);
  const v = await visitor(browser, { nasa: 'refused', now: newYear(LAST + 3) });
  const { page } = v;
  const { points } = JSON.parse(readFileSync(join(__dirname, '../public/data/manifest.json'), 'utf8'));
  const silent = [];
  for (const p of points) {
    await v.open(`#explore?lat=${p.lat}&lon=${p.lon}&v=T2M`);
    const shown = await until(page.waitForFunction((r) => document.querySelector('[data-tour="answer"]')?.textContent.includes(r), RECORD, { timeout: 15000 }));
    if (!shown) silent.push(p.id);
    await page.goto('about:blank');
  }
  check(!silent.length, `all ${points.length} quick picks open with ${RECORD}${silent.length ? ` (not: ${silent.join(', ')})` : ''}`);

  for (const [id, n] of Object.entries(CASES)) {
    const broken = [];
    for (let s = 0; s < n; s++) {
      await v.open(`#cases?id=${id}&step=${s}`);
      // facts that have not loaded render as "…" (see features/case-files/facts.ts)
      const told = await until(
        page.waitForFunction(() => ((t) => t.length > 50 && !/… per decade|p = …/.test(t))(document.querySelector('aside')?.textContent ?? ''), null, { timeout: 15000 }),
      );
      await page.waitForTimeout(600);
      if (!told || (await page.locator('main [role="alert"]').count())) broken.push(s + 1);
    }
    check(!broken.length, `case ${id}: all ${n} steps tell their numbers${broken.length ? ` (not: ${broken.join(', ')})` : ''}`);
  }

  let tiles = 0;
  page.on('response', (r) => r.url().includes('/data/demo/tiles/') && r.ok() && tiles++);
  await v.open('#explore?lat=78.22&lon=15.65');
  await v.verdict();
  for (let i = 0; i < 20 && !tiles; i++) await page.waitForTimeout(500);
  check(tiles > 0, 'the globe falls back to the bundled Blue Marble tiles');
  await page.waitForTimeout(2500);
  const size = await earthSize(page);
  check(size > 0.8 && size < 1, `the whole Earth fills its box, also seen from above Svalbard (${Math.round(size * 100)} %)`);
  const report = await sherlockReport(page, 'Snow').catch(failedReport);
  check(report.ok, `Sherlock's PDF report also works offline (${report.name})`);
  for (const [question, answer] of [
    ['Стало ли жарче в Бишкеке?', /Да\. Стало теплее примерно на \d,\d/],
    ['Did the air get colder in Madrid since 1990?', /1990–\d{4} No, the other way round\. It got warmer by about/],
    ['Якутскиде эмне өзгөрдү?', /көрсөткүчтүн/],
    ['Стало ли больше землетрясений?', /не могут на это ответить/],
  ]) {
    const said = await askSherlock(page, question);
    check(answer.test(said), `Sherlock answers offline: ${question} (${said.slice(0, 80)}…)`);
  }
  await zoomIn(page, 10);
  check(await imageryNote(page, 'Could not reach'), 'zooming in says the close-up imagery is unreachable and keeps Blue Marble');
  await v.open('#cases?id=aral&step=0');
  const images = await until(
    page.waitForFunction(() => ((imgs) => imgs.length === 2 && imgs.every((i) => i.naturalWidth > 0))([...document.querySelectorAll('[data-tour="time-machine"] img')]), null, { timeout: 15000 }),
  );
  check(images, 'Time Machine images load');
  await v.done('offline');
}

// ------------------------------------------------------------------ 3. regressions
async function regressions(browser) {
  console.log('regressions (stand-in for NASA)');
  const summer = new Date(`${LAST + 1}-06-15T08:00:00Z`);

  // --- 1 January: last year is over, but NASA has not finished it
  {
    const v = await visitor(browser, { nasa: { lastMonth: `${LAST + 1}11` }, now: newYear(LAST + 2) });
    for (const [where, hash] of [
      ['a quick pick', '#explore?lat=42.87&lon=74.59&v=T2M'],
      ['another place', '#explore?lat=50&lon=10&v=T2M'],
    ]) {
      await v.open(hash);
      const shown = await until(v.page.waitForFunction((r) => document.querySelector('[data-tour="answer"]')?.textContent.includes(r), RECORD, { timeout: 20000 }));
      check(shown && (await v.text('[data-tour="answer"]')).includes(`${LAST - FIRST + 1} years`), `1 January ${LAST + 2}: ${where} claims ${RECORD}, not the unfinished year`);
    }
    await v.done('New Year');
  }

  // --- typing a year must not fight the visitor
  for (const [name, device] of [
    ['desktop', DESKTOP],
    ['phone', PHONE],
  ]) {
    const v = await visitor(browser, { device, nasa: {}, now: summer });
    const { page } = v;
    await v.open('');
    await page.waitForSelector('#from-year', { timeout: 30000 });
    const seen = [];
    for (const [id, year, key] of [
      ['#from-year', '1995'],
      ['#to-year', '2010'],
      ['#from-year', '2015'],
      ['#from-year', '19', 'Tab'],
      ['#from-year', '1700', 'Enter'],
    ]) {
      await page.locator(id).scrollIntoViewIfNeeded();
      await page.locator(id).click({ clickCount: 3 });
      await page.keyboard.type(year, { delay: 40 });
      if (key) await page.keyboard.press(key);
      seen.push(`${await page.inputValue('#from-year')}–${await page.inputValue('#to-year')}`);
    }
    const expected = [`1995–${LAST}`, '1995–2010', `2015–${LAST}`, `2015–${LAST}`, RECORD];
    check(seen.join() === expected.join(), `typing a year, ${name}: ${seen.join(' → ')}`);
    await v.done(`typing, ${name}`);
  }

  // --- the search finds towns, says so when it does not, and stays on the screen; the introduction closes for good
  {
    const v = await visitor(browser, { nasa: {}, now: summer });
    const { page } = v;
    await v.open('');
    const box = page.locator('[data-tour="place-picker"] input');
    const intro = page.getByTestId('intro');
    await intro.getByRole('button', { name: 'Find my city' }).click();
    check(await until(page.waitForFunction(() => document.activeElement?.closest('[data-tour="place-picker"]'), null, { timeout: 5000 })), '“Find my city” leads to the search');
    await box.fill('qwerty');
    check(await until(page.getByTestId('place-missing').waitFor({ timeout: 5000 })), 'an unknown town gets an answer');
    await box.fill('Ош');
    const osh = page.getByRole('option', { name: /^Osh\s*Kyrgyzstan/ });
    const found = await until(osh.waitFor({ timeout: 5000 }));
    const at = found && (await osh.boundingBox());
    check(at && at.y > 56 && at.y + at.height <= page.viewportSize().height, 'a town is found by its Russian name, and the list is on the screen');
    await box.press('Enter');
    check(await until(page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Osh', null, { timeout: 5000 })), 'Enter opens the town');
    await intro.getByRole('button', { name: 'Close this introduction' }).click();
    await page.reload();
    await v.verdict();
    check((await intro.count()) === 0, 'a closed introduction stays closed');
    await v.done('search');
  }

  // --- a tap has to do what hovering does
  {
    const v = await visitor(browser, { device: PHONE, nasa: {}, now: summer });
    await v.open('#explore?lat=42.87&lon=74.59&v=T2M');
    const term = v.page.locator('[data-tour="verdict"]').getByRole('button', { name: 'Mann-Kendall test' });
    const bubble = v.page.locator('[data-tour="verdict"] [role=tooltip]:visible');
    await term.tap();
    const opened = await until(bubble.waitFor({ timeout: 2000 }));
    await v.page.locator('#verdict-heading').tap();
    check(opened && (await until(bubble.waitFor({ state: 'hidden', timeout: 2000 }))), 'phone: a tap explains a word, a tap elsewhere closes it');
    await v.done('word on a phone');
  }

  // --- a Trend Map belongs to one variable
  {
    const v = await visitor(browser, { nasa: {}, now: summer });
    const { page } = v;
    const panel = page.locator('[data-tour="trendmap-panel"]');
    const run = async () => {
      await panel.getByRole('button', { name: 'Map the trends' }).click();
      await panel.getByText('cells tested').waitFor({ timeout: 30000 });
      return panel.innerText();
    };
    await v.open('#explore?lat=42.87&lon=74.59&v=T2M&map=here');
    const warm = await run();
    await panel.locator('select').nth(1).selectOption('PRECTOTCORR');
    await page.waitForTimeout(300);
    const between = await panel.innerText();
    check(/°C per decade/.test(warm) && !/cells tested|per decade/.test(between), 'choosing another variable takes the old Trend Map away');
    check(/mm\/yr per decade/.test(await run()), 'the new map carries its own label');
    await v.context.route('**/central-asia-T2M.json', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue().catch(() => {});
    });
    await v.open('#explore?lat=42.87&lon=74.59&v=T2M&map=central-asia');
    await page.reload();
    await panel.waitFor();
    await panel.locator('select').nth(1).selectOption('SNODP');
    await panel.getByText('cells tested').waitFor({ timeout: 30000 });
    const snow = await panel.innerText();
    await page.waitForTimeout(3200);
    check(/cm per decade/.test(snow) && (await panel.innerText()) === snow, 'a late temperature file does not land on the snow map');
    await v.done('Trend Map');
  }

  // --- NASA never answers
  {
    const v = await visitor(browser, { nasa: { delay: () => Infinity }, now: summer });
    await v.open('#explore?lat=50&lon=10');
    await v.page.waitForTimeout(1000);
    await v.page.clock.runFor(31000);
    const said = await until(v.page.getByRole('alert').getByText(/No answer within 30 s/).waitFor({ timeout: 5000 }));
    check(said && (await v.page.getByRole('button', { name: 'Try again' }).count()) > 0, 'a silent NASA: after 30 s the page says so and offers a retry');
    await v.done('silent NASA');
  }

  // --- the answer for the last outline comes after the one for the new outline
  {
    const north = (url) => Number(new URL(url).searchParams.get('latitude')) > 60;
    const v = await visitor(browser, { nasa: { delay: (url) => (north(url) ? 4000 : 0) } });
    const { page } = v;
    await v.open('#explore?lat=43.2&lon=71.4&site=hospital&poly=62.1,129.1;62.1,129.3;62.3,129.3;62.3,129.1');
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: /20 × 20 km square/ }).click();
    await page.getByTestId('site-score').waitFor({ timeout: 30000 });
    const first = await v.text('[data-tour="site-panel"]');
    await page.waitForTimeout(5000);
    check((await v.text('[data-tour="site-panel"]')) === first, 'Site check: a late answer for the last outline changes nothing');
    await v.done('Site check');
  }

  // --- browser Back
  {
    const v = await visitor(browser, { nasa: {}, now: summer });
    const { page } = v;
    const at = async (pattern) => {
      const there = await until(page.waitForFunction((p) => new RegExp(p).test(document.querySelector('main h1')?.textContent ?? ''), pattern, { timeout: 8000 }));
      if (!there) console.log(`    not at "${pattern}" but at "${await v.title()}", ${await page.evaluate(() => `${location.hash}, state ${JSON.stringify(history.state)}, ${history.length} entries`)}`);
      return there;
    };
    const closed = () => until(page.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 }));
    await page.goto('about:blank');
    await v.open('');
    await v.verdict();
    await page.locator('header nav').getByRole('button', { name: 'Case Files' }).click();
    await at('Case Files');
    await page.getByRole('button', { name: /Arctic fever/ }).click();
    await page.locator('aside').getByRole('button', { name: 'Next' }).click();
    await page.goBack();
    check(await at('Case Files'), 'Back leaves a case for the list of cases');
    await page.goBack();
    check(await at('Bishkek'), 'Back again returns to the same place in Explore');
    await page.getByRole('button', { name: 'Tian Shan peaks' }).click();
    await at('Tian Shan');
    await page.goBack();
    check(await at('Bishkek'), 'Back returns to the last place');
    for (const [name, open] of [
      ['Sherlock', () => page.getByRole('button', { name: /^Sherlock/ }).click()],
      ['the evidence board', () => page.getByRole('button', { name: 'Run Detective Scan' }).click()],
      ['the Time Machine', () => page.getByRole('button', { name: /More tools/ }).click().then(() => page.getByRole('button', { name: 'Time Machine' }).click())],
    ]) {
      const url = page.url();
      await open();
      await page.getByRole('dialog').waitFor();
      await page.goBack();
      const back = (await closed()) && page.url() === url;
      await open();
      await page.getByRole('dialog').waitFor();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      check(back && (await closed()) && page.url() === url && (await at('Bishkek')), `Back and a double Escape close ${name} and nothing else`);
    }
    await v.done('Back');
  }

  // --- links people may have damaged
  for (const hash of [
    '#compare?a=42.87,74.59,100%25',
    '#compare?a=Bishkek',
    '#explore?from=2030&to=2040',
    '#explore?lat=42.87&lon=74.59&site=hospital&poly=42.8,74.4;42.9,74.7;42.8,74.7;42.9,74.4',
  ]) {
    const v = await visitor(browser, { nasa: {}, now: summer });
    await v.open(hash);
    check(await until(v.page.locator('main h1').waitFor({ timeout: 15000 })), `link ${hash}`);
    await v.page.waitForTimeout(800);
    await v.done('this link');
  }
}

// ------------------------------------------------------------------ 4. broken browser: never an empty page
async function brokenBrowser(browser) {
  console.log('broken browser');
  const noGl = await chromium.launch({ args: ['--disable-webgl', '--disable-3d-apis'] });
  const bare = await noGl.newPage();
  await bare.goto(BASE);
  const globeNote = await until(bare.waitForSelector('text=The globe needs WebGL 2', { timeout: 20000 }));
  check(globeNote && (await bare.locator('[data-tour="verdict"]').count()) === 1, 'without WebGL the globe says why and the analysis still shows');
  await noGl.close();

  const lost = await browser.newPage();
  await lost.route(/assets\/TrendChart-.*\.js/, (r) => r.abort());
  await lost.goto(BASE);
  await lost.locator('[data-tour="chart"]').scrollIntoViewIfNeeded();
  const chartNote = await until(lost.waitForSelector('text=This part didn’t load.', { timeout: 20000 }));
  check(chartNote && (await lost.locator('[data-tour="verdict"]').count()) === 1, 'a chart file that fails to download leaves the rest of the page');
  await lost.unrouteAll();
  await lost.route(/assets\/index-.*\.js/, (r) => r.abort());
  await lost.goto(`${BASE}?again`);
  const bootNote = await until(lost.waitForSelector('text=This page didn’t load.', { timeout: 10000 }));
  check(bootNote && (await lost.getByRole('button', { name: 'Reload' }).isVisible()), 'an app file that fails to download shows a message and Reload, not a blank page');
  await lost.close();
}

(async () => {
  const server = await startServer();
  // computers without a graphics card (such as the deploy machine) draw WebGL in software
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    // nothing below makes sense if the page does not open at all
    const door = await visitor(browser, { nasa: 'refused' });
    await door.open('');
    const opens = await until(door.page.waitForSelector('main h1', { timeout: 20000 }));
    await door.context.close();
    if (!opens) check(false, `the site does not open at ${BASE} (was it built with this BASE_PATH?)`);
    for (const part of opens ? [visit, offline, regressions, brokenBrowser] : []) {
      if (only.length && !only.includes(part.name)) continue;
      // a part that stops halfway must not hide the others
      await part(browser).catch((e) => check(false, `${part.name} stopped: ${String(e.stack ?? e).slice(0, 600)}`));
    }
  } finally {
    await browser.close();
    try {
      process.kill(-server.pid, 'SIGTERM'); // the whole process group (npx + vite)
    } catch {
      server.kill();
    }
  }
  console.log(failures.length ? `\n${failures.length} check(s) failed:\n  ${failures.join('\n  ')}` : '\nall smoke checks passed');
  process.exit(failures.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
