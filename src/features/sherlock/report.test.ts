import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { THEMES } from '../../data/catalog';
import type { PointDataset } from '../../data/types';
import { en } from '../../content/i18n/en';
import { buildReport, type Block, type ReportDoc } from './report';

const dir = join(process.cwd(), 'public/data/demo/points');
const point = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')) as PointDataset;
const make = (id: string, theme: (typeof THEMES)[number] = 'heat', period: [number, number] | null = null, name = id) =>
  buildReport({ data: point(id), provenance: 'bundled', placeName: name, theme, period, now: new Date('2026-11-14T10:00:00Z'), appUrl: 'https://example.invalid/#explore?lat=1&lon=2' }, en);

/** Every sentence a reader can see. */
function allText(doc: ReportDoc): string[] {
  const out = [doc.title, doc.subtitle, doc.footer, doc.summary, ...doc.top];
  const walk = (b: Block) => {
    if (b.kind === 'heading' || b.kind === 'paragraph') out.push(b.text);
    else if (b.kind === 'bullets') out.push(...b.items);
    else if (b.kind === 'meta') out.push(...b.rows.flat());
    else if (b.kind === 'link') out.push(b.label, b.url);
    else if (b.kind === 'tally') out.push(...b.items.map((i) => `${i.value} ${i.label}`));
    else if (b.kind === 'table') out.push(...b.head, ...b.notes, ...b.rows.flatMap((r) => [r.name, r.perDecade, r.total, r.verdictLabel]));
    else out.push(b.finding.title, b.finding.reason, b.finding.definition, b.finding.headline, b.finding.chance ?? '', ...b.finding.facts, ...b.finding.cautions, b.finding.chartNote);
  };
  doc.blocks.forEach(walk);
  return out;
}
const findings = (doc: ReportDoc) => doc.blocks.flatMap((b) => (b.kind === 'finding' ? [b.finding] : []));
const table = (doc: ReportDoc) => doc.blocks.find((b) => b.kind === 'table') as Extract<Block, { kind: 'table' }>;

describe('Sherlock report', () => {
  it('Svalbard, heat: Arctic warming is the headline and every number matches the app', () => {
    const doc = make('svalbard', 'heat', null, 'Longyearbyen, Svalbard');
    expect(doc.terrain).toBe('polar');
    expect(doc.fileName).toBe('sherlock-report-longyearbyen-svalbard-heat.pdf');
    const t2m = findings(doc).find((f) => f.code === 'T2M')!;
    expect(t2m.verdict).toBe('significant');
    expect(t2m.headline.replaceAll('\u00a0', ' ')).toBe('Air temperature here has risen by +0.77 °C per decade since 1981 (≈ +3.39 °C over 1981–2025).');
    expect(t2m.chance).toMatch(/would appear by chance less than 0\.1% of the time if there were no real change\. \(p\s<\s0\.001\)/);
    expect(t2m.facts.length).toBeGreaterThanOrEqual(4);
    // chart: one value per year, trend line rises by the reported total
    expect(t2m.chart!.years[0]).toBe(1981);
    expect(t2m.chart!.years).toHaveLength(t2m.chart!.values.length);
    expect(t2m.chart!.trend![1] - t2m.chart!.trend![0]).toBeCloseTo(3.39, 1);
    expect(doc.top[0]).toMatch(/per decade/);
    expect(doc.summary).toMatch(/Sherlock tested \d+ variables that describe the climate at Longyearbyen, Svalbard\./);
  });

  it('the table lists every variable once and its counts agree with the summary', () => {
    const doc = make('bishkek', 'water');
    const rows = table(doc).rows;
    expect(rows).toHaveLength(19);
    expect(new Set(rows.map((r) => r.code)).size).toBe(19);
    expect(rows.filter((r) => r.verdict === 'significant').length).toBe(doc.counts.significant);
    expect(rows.filter((r) => r.verdict === 'significant' && !r.weaker).length).toBe(doc.counts.strict);
    expect(doc.counts.strict).toBeLessThanOrEqual(doc.counts.significant);
    const tally = doc.blocks.find((b) => b.kind === 'tally') as Extract<Block, { kind: 'tally' }>;
    expect(tally.items.reduce((sum, i) => sum + i.value, 0)).toBe(doc.counts.total);
    // a weaker row must be explained by a footnote
    if (rows.some((r) => r.weaker)) expect(table(doc).notes.join(' ')).toMatch(/stricter check/);
  });

  it('flags suspicious records instead of presenting them as findings (Bishkek cloud cover jump)', () => {
    const doc = make('bishkek', 'sun');
    const cloud = findings(doc).find((f) => f.code === 'CLOUD_AMT');
    expect(cloud).toBeDefined();
    expect(cloud!.cautions.join(' ')).toMatch(/sudden jump/);
    // a record that looks like a source jump never makes the "clearest changes" list
    expect(doc.top.join(' ')).not.toMatch(/Cloud cover/);
  });

  it('warns about the 2001 source change only when the period contains it', () => {
    const cautions = (period: [number, number]) => findings(make('bishkek', 'sun', period)).flatMap((f) => f.cautions).join(' ');
    expect(cautions([1990, 2010])).toMatch(/2001 source change/);
    expect(cautions([1985, 2000])).not.toMatch(/2001 source change/);
    expect(cautions([2001, 2025])).not.toMatch(/2001 source change/);
  });

  it('a chosen period is used for every variable and stated in the report', () => {
    const doc = make('bishkek', 'heat', [1996, 2025]);
    const meta = doc.blocks.find((b) => b.kind === 'meta') as Extract<Block, { kind: 'meta' }>;
    expect(meta.rows.find((r) => r[0] === 'Period')![1]).toBe('1996–2025 (30 years)');
    for (const f of findings(doc)) expect(f.chart!.years[0]).toBeGreaterThanOrEqual(1996);
    expect(findings(doc)[0].headline).toMatch(/since 1996/);
  });

  it('stays honest for every bundled place and theme', () => {
    const forbidden = /there is no (real )?(trend|change)|\b(shows?|finds?|found) no (trend|change)\b|\bproves? (that|there)|undefined|NaN|\[object/i;
    const places = readdirSync(dir).map((f) => f.replace('.json', ''));
    expect(places.length).toBeGreaterThanOrEqual(15);
    for (const id of places) {
      for (const theme of THEMES) {
        const doc = make(id, theme);
        const text = allText(doc);
        for (const s of text) expect(s, `${id}/${theme}: ${s}`).not.toMatch(forbidden);
        const fs = findings(doc);
        expect(fs.length, `${id}/${theme}`).toBeGreaterThanOrEqual(3);
        for (const f of fs) {
          // a verdict is never stronger than its own p-value sentence
          if (f.verdict !== 'significant' && f.chance) expect(f.chance).toMatch(/no significant trend was detected for this period/);
          if (f.verdict === 'insufficient') expect(f.chance).toBeNull();
        }
        // reanalysis is described as a model, not a measurement
        expect(text.join(' ')).toMatch(/weather model that is continuously corrected/);
        expect(text.join(' ')).toMatch(/not the same as “nothing is changing”/);
      }
    }
  });
});
