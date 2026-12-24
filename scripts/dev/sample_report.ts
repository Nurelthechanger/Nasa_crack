/**
 * Writes docs/sample-sherlock-report.pdf (Longyearbyen, heat, full record) with the
 * app's own report code and the bundled data.
 *   npx tsx scripts/dev/sample_report.ts
 * Picture of its first two pages: pdftoppm -r 97 -l 2 -png docs/sample-sherlock-report.pdf page
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PointDataset } from '../../src/data/types';
import { en } from '../../src/content/i18n/en';
import { findPreset } from '../../src/content/places';
import { renderPdf } from '../../src/features/sherlock/pdf';
import { buildReport } from '../../src/features/sherlock/report';

const root = join(import.meta.dirname, '../..');
const place = findPreset('svalbard')!;
const report = buildReport(
  {
    data: JSON.parse(readFileSync(join(root, `public/data/demo/points/${place.id}.json`), 'utf8')) as PointDataset,
    provenance: 'bundled',
    placeName: place.name,
    theme: 'heat',
    period: null,
    now: new Date(),
    appUrl: `https://nurelthechanger.github.io/Nasa_crack/#explore?lat=${place.lat}&lon=${place.lon}&v=T2M`,
  },
  en,
);
const font = (file: string) => readFileSync(join(root, 'public/fonts', file)).toString('base64');
const R = en.sherlock.report;
const { bytes, pages } = await renderPdf(report, { regular: font('Inter-Regular.ttf'), bold: font('Inter-SemiBold.ttf') }, { why: R.why, what: R.what, caution: R.caution, weaker: R.weaker, jump: R.jump, page: R.page });
writeFileSync(join(root, 'docs/sample-sherlock-report.pdf'), Buffer.from(bytes));
console.log(`docs/sample-sherlock-report.pdf: ${pages} pages, ${Math.round(bytes.byteLength / 1024)} kB`);
