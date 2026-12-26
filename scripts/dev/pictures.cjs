// Takes the README pictures and the picture shown with a shared link (public/og.jpg)
// from the built site, with every outside service refused: all numbers and images
// on them are the bundled NASA data.
// Usage:  npm run build && npx vite preview --port 4173 &
//         node scripts/dev/pictures.cjs [name-pattern]
// Not made here: 10-sharp-map.jpg (needs the EOX map) and 13-sherlock-pdf.jpg (pages of the PDF).
const { chromium } = require('playwright');
const { join } = require('node:path');

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const root = join(__dirname, '../..');
const only = new RegExp(process.argv[2] ?? '.');
const bishkek = '#explore?lat=42.87&lon=74.59';
const jpeg = { type: 'jpeg', quality: 84 };

/** name → address, optional theme, element to scroll to the top, action */
const DESKTOP = {
  '01-explore': { hash: `${bishkek}&v=T2M` },
  '02-trend-map-snow': { hash: '#explore?lat=43&lon=77.5&v=SNODP&map=central-asia' },
  '03-evidence-board': { hash: `${bishkek}&v=T2M&scan=1` },
  '04-time-machine-aral': { hash: '#cases?id=aral&step=0' },
  '05-compare-snow': { hash: '#compare?a=44.5,78.125,Ili River plains&b=43,77.5,Zailiysky Alatau (above Almaty)&v=SNODP' },
  '06-cloud-artefact': { hash: `${bishkek}&v=CLOUD_AMT`, to: '[data-tour="chart"]' },
  '07-light-projector': { hash: '#explore?lat=78.22&lon=15.65&v=T2M', theme: 'light' },
  '08-case-files': { hash: '#cases' },
  '09-plain-words': { hash: `${bishkek}&v=T2M`, to: '[data-tour="verdict"]' },
  '11-region': { hash: `${bishkek}&v=T2M&box=40.87,72.59,44.87,76.59` },
  '12-sherlock': {
    hash: '#explore?lat=78.22&lon=15.65&v=T2M',
    act: async (page) => {
      await page.getByRole('button', { name: /^Sherlock/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: /^Heat/ }).click();
      await dialog.getByRole('button', { name: 'Next' }).click();
      await dialog.getByRole('button', { name: /^Full record/ }).click();
      await page.getByTestId('sherlock-download').waitFor();
    },
  },
};
const PHONE = [`${bishkek}&v=T2M`, '#cases', `${bishkek}&v=T2M&scan=1`];

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const open = async (options, theme) => {
    const context = await browser.newContext({ deviceScaleFactor: 2, ...options });
    await context.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    await context.addInitScript((t) => {
      if (location.protocol !== 'about:') {
        localStorage.setItem('etd-theme', t);
        localStorage.setItem('etd-intro', 'closed');
      }
      // draw the magnifier as on a computer with a graphics card
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    }, theme ?? 'dark');
    return context.newPage();
  };
  // until the picture stops changing: on a busy computer pieces of the Earth come late
  const settle = async (page) => {
    await page.waitForTimeout(5000);
    let before = '';
    for (let i = 0; i < 12; i++) {
      const now = (await page.screenshot()).toString('base64');
      if (now === before) return;
      before = now;
      await page.waitForTimeout(1200);
    }
    throw new Error('the page never came to rest');
  };

  for (const [name, o] of Object.entries(DESKTOP)) {
    if (!only.test(name)) continue;
    const page = await open({ viewport: { width: 1440, height: 900 } }, o.theme);
    await page.goto(BASE + o.hash);
    await settle(page);
    if (o.act) await o.act(page);
    if (o.to) await page.locator(o.to).evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 70 }));
    if (o.act || o.to) await page.waitForTimeout(2500);
    // no focus ring around the close button of a dialog opened by its address
    await page.evaluate(() => document.activeElement?.blur());
    await page.screenshot({ path: join(root, 'docs/screenshots', `${name}.jpg`), ...jpeg });
    console.log(name);
    await page.context().close();
  }

  if (only.test('14-phone')) {
    const shots = [];
    for (const hash of PHONE) {
      const page = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await page.goto(BASE + hash);
      await settle(page);
      await page.evaluate(() => document.activeElement?.blur());
      shots.push((await page.screenshot()).toString('base64'));
      await page.context().close();
    }
    const page = await browser.newPage({ viewport: { width: 1330, height: 924 }, deviceScaleFactor: 2 });
    await page.setContent(
      `<body style="margin:0;display:flex;gap:40px;padding:40px;background:#262626">${shots.map((s) => `<img src="data:image/png;base64,${s}" style="width:390px;height:844px;border-radius:28px">`).join('')}</body>`,
    );
    await page.screenshot({ path: join(root, 'docs/screenshots/14-phone.jpg'), ...jpeg });
    console.log('14-phone');
    await page.close();
  }

  if (only.test('og')) {
    const page = await open({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`${BASE}${bishkek}&v=T2M`);
    await settle(page);
    const globe = (await page.locator('.globe canvas').first().screenshot({ type: 'png' })).toString('base64');
    const answer = await page.evaluate(() => ({
      value: document.querySelector('[data-testid="answer-how-much"] .display').textContent,
      units: document.querySelector('[data-testid="answer-how-much"] .display + span').textContent.trim(),
      colour: getComputedStyle(document.querySelector('[data-testid="answer-how-much"] .display')).color,
      line: document.querySelector('[data-testid="answer-how-much"] svg').outerHTML,
      vars: ['--line-strong', '--tone-warm'].map((v) => `${v}:${getComputedStyle(document.documentElement).getPropertyValue(v)}`).join(';'),
      font: [...document.fonts].length > 0,
    }));
    // the card is drawn inside the app's page, so it has the app's own typeface
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.evaluate(
      ({ globe, answer }) => {
        document.body.innerHTML = `
          <div style="position:fixed;inset:0;background:#000;color:#f5f5f5;overflow:hidden;font-family:'Inter Variable'">
            <img src="data:image/png;base64,${globe}" style="position:absolute;right:-130px;top:50%;height:900px;transform:translateY(-50%)">
            <div style="position:absolute;left:64px;top:60px;bottom:56px;width:560px;display:flex;flex-direction:column">
              <div style="font-size:26px;font-weight:550">Earth Trend Detective</div>
              <div style="margin-top:34px;font-size:74px;font-weight:500;line-height:1.03;letter-spacing:-0.032em">Is it really<br>changing?</div>
              <div style="margin-top:22px;font-size:26px;line-height:1.4;color:#bdbdbd">45 years of NASA Earth data,<br>tested for real trends.</div>
              <div style="margin-top:auto;width:430px">
                <div style="height:58px;${answer.vars}">${answer.line.replace(/class="[^"]*"/, 'style="display:block;width:100%;height:58px"')}</div>
                <div style="margin-top:14px;font-size:22px;color:#bdbdbd">Bishkek <span style="color:${answer.colour};font-weight:550">${answer.value}</span> ${answer.units}, significant</div>
              </div>
            </div>
          </div>`;
      },
      { globe, answer },
    );
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(root, 'public/og.jpg'), scale: 'css', type: 'jpeg', quality: 88 });
    console.log('og');
    await page.context().close();
  }
  await browser.close();
})();
