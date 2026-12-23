import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PointDataset } from '../../data/types';
import { en } from '../../content/i18n/en';
import { renderPdf, type PdfLabels } from './pdf';
import { buildReport } from './report';

const font = (f: string) => readFileSync(join(process.cwd(), 'public/fonts', f)).toString('base64');
const fonts = { regular: font('Inter-Regular.ttf'), bold: font('Inter-SemiBold.ttf') };
const R = en.sherlock.report;
const labels: PdfLabels = { why: R.why, what: R.what, caution: R.caution, weaker: R.weaker, jump: R.jump, page: R.page };
const report = (id: string, theme: 'heat' | 'sun' | 'water', name: string) =>
  buildReport(
    { data: JSON.parse(readFileSync(join(process.cwd(), 'public/data/demo/points', `${id}.json`), 'utf8')) as PointDataset, provenance: 'bundled', placeName: name, theme, period: null, now: new Date('2026-11-14T10:00:00Z'), appUrl: 'https://nurelthechanger.github.io/Nasa_crack/#explore?lat=42.87&lon=74.59&v=T2M' },
    en,
  );

describe('Sherlock PDF', () => {
  it('renders a multi-page PDF with embedded fonts for a real report', async () => {
    const { bytes, pages } = await renderPdf(report('bishkek', 'sun', 'Bishkek'), fonts, labels);
    const buf = Buffer.from(bytes);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.subarray(-6).toString('latin1')).toContain('%%EOF');
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(pages).toBeLessThanOrEqual(8);
    expect(buf.length).toBeGreaterThan(40_000);
    expect(buf.length).toBeLessThan(600_000); // fonts are subset, not embedded whole
    const raw = buf.toString('latin1');
    expect(raw).toContain('/FontFile2'); // an embedded TrueType font
    expect(raw).toContain('/URI'); // the "check it yourself" links are clickable
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, buf);
  });
  it('copes with long and non-Latin place names', async () => {
    const { pages } = await renderPdf(report('svalbard', 'heat', 'Лонгйир, Шпицберген — a very long place name that has to wrap across the page width'), fonts, labels);
    expect(pages).toBeGreaterThanOrEqual(3);
  });
});
