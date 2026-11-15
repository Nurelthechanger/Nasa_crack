"""Independent re-computation of what the app showed in verify_five_steps.cjs
(no app code used): NASA POWER regional grid, fetched here -> cos-latitude
area mean -> yearly totals -> OLS, Mann-Kendall and Sen's slope with
SciPy / pymannkendall. Exits 1 on any mismatch.
Needs: pip install numpy scipy pymannkendall"""
import csv, json, math, os, sys, calendar, urllib.request
import numpy as np
from scipy import stats
import pymannkendall as mk

out = sys.argv[1]
box = dict(latMin=39.87, latMax=45.87, lonMin=71.59, lonMax=77.59)
Y0, Y1 = 1991, 2020

# ---- what the app exported
rows = list(csv.reader(open(f'{out}/series.csv', encoding='utf-8')))
i_m = next(i for i, r in enumerate(rows) if r[:2] == ['year', 'month'])
i_a = next(i for i, r in enumerate(rows) if r and r[0] == 'year' and len(r) == 2)
app_monthly = {(int(r[0]), int(r[1])): float(r[2]) for r in rows[i_m + 1:i_a] if len(r) >= 3 and r[2] != ''}
app_annual = {int(r[0]): float(r[1]) for r in rows[i_a + 1:] if len(r) == 2}
app = {r[0]: r[1] for r in csv.reader(open(f'{out}/stats.csv', encoding='utf-8')) if len(r) >= 2}

# ---- step 2: area mean straight from NASA's live answer (cos-latitude weights, cell centres inside the box)
live_file = f'{out}/live-region.json'
if not os.path.exists(live_file):
    url = ('https://power.larc.nasa.gov/api/temporal/monthly/regional?latitude-min=39&latitude-max=46&longitude-min=71&longitude-max=78'
           '&parameters=PRECTOTCORR&community=AG&start=1981&end=2025&format=JSON')
    urllib.request.urlretrieve(url, live_file)
live = json.load(open(live_file))
cells = []
for f in live['features']:
    lon, lat = f['geometry']['coordinates'][:2]
    if box['latMin'] <= lat <= box['latMax'] and box['lonMin'] <= lon <= box['lonMax']:
        cells.append((math.cos(math.radians(lat)), f['properties']['parameter']['PRECTOTCORR']))
mine_monthly = {}
for y in range(Y0, Y1 + 1):
    for m in range(1, 13):
        k = f'{y}{m:02d}'
        vals = [(w, c[k]) for w, c in cells if c.get(k, -999) != -999]
        mine_monthly[(y, m)] = sum(w * v for w, v in vals) / sum(w for w, _ in vals)
d_month = max(abs(mine_monthly[k] - app_monthly[k]) for k in mine_monthly)

# ---- step 4: yearly totals (mm/day x days in month)
mine_annual = {y: sum(mine_monthly[(y, m)] * calendar.monthrange(y, m)[1] for m in range(1, 13)) for y in range(Y0, Y1 + 1)}
d_year = max(abs(mine_annual[y] - app_annual[y]) for y in mine_annual)

# ---- step 5: trend tests with SciPy / pymannkendall on my own yearly series
x = np.array(sorted(mine_annual)); y = np.array([mine_annual[k] for k in x])
lr = stats.linregress(x, y)
kt = stats.kendalltau(x, y)
mkr = mk.original_test(y)
sen = stats.theilslopes(y, x)
checks = [
    ('grid cells inside the region', len(cells), int(app['place'].split('mean of ')[1].split(' ')[0]), 0),
    ('monthly area mean, max difference (mm/day)', 0.0, d_month, 5e-6),
    ('yearly totals, max difference (mm/yr)', 0.0, d_year, 2e-3),
    ('OLS slope per decade (mm/yr)', lr.slope * 10, float(app['ols_slope_per_decade']), 2e-3),
    ('OLS p-value (plain)', lr.pvalue, float(app['p_ols_plain']), 1e-5),
    ('R squared', lr.rvalue ** 2, float(app['r_squared']), 1e-6),
    ("Kendall's tau", kt.statistic, float(app['kendall_tau']), 1e-9),
    ('Mann-Kendall S', mkr.s, float(app['mk_S']), 0),
    ('Mann-Kendall p-value', mkr.p, float(app['mk_p']), 1e-9),
    ("Sen's slope per decade (mm/yr)", sen[0] * 10, float(app['sen_slope_per_decade']), 2e-3),
]
ok = True
print(f'{"quantity":46s} {"independent":>14s} {"app":>14s}  result')
for name, a, b, tol in checks:
    good = abs(a - b) <= tol
    ok &= good
    print(f'{name:46s} {a:14.6f} {b:14.6f}  {"OK" if good else "MISMATCH"}')
print('verdict in app:', app['verdict'], '| adjusted p:', round(float(app['p_ols_ar1_adjusted']), 4), '| plain p:', round(float(app['p_ols_plain']), 4))
print('ALL CHECKS PASSED' if ok else 'SOME CHECKS FAILED')
sys.exit(0 if ok else 1)
