/**
 * Sherlock's report: everything the PDF and its on-screen preview show, as
 * plain data. Pure (no DOM, no network): the same input always gives the same
 * document, and every sentence comes from the dictionary — so the wording can
 * be unit-tested against the honesty rules in CLAUDE.md.
 */
import { CATALOG, spansSourceChange, type Theme, type VarCode } from '../../data/catalog';
import { pointRecords } from '../../data/adapters';
import type { PointDataset, Provenance } from '../../data/types';
import type { Dict } from '../../content/i18n';
import { classifyTerrain, placeClimate, recommend, type TerrainType } from '../../content/rules';
import { fmt, fmtLatLon, fmtPEq, fmtSigned, localDay, withLevelUnits, withUnits } from '../../lib/format';
import { slug } from '../../lib/download';
import type { Tone } from '../../lib/palette';
import type { Verdict } from '../../stats/analyze';
import { scanPoint } from '../../workers/analysisCore';
import { buildModel, reportNumbers } from '../analysis/model';
import { plainSentences } from '../analysis/plainSentences';

export interface ReportInput {
  data: PointDataset;
  provenance: Provenance;
  placeName: string;
  theme: Theme;
  /** null = each variable's default (longest reliable) period */
  period: [number, number] | null;
  now: Date;
  /** Link that reopens this investigation in the app. */
  appUrl: string;
}

export interface ChartData {
  years: number[];
  values: number[];
  /** Trend-line value at the first and last year (same units as `values`). */
  trend: [number, number] | null;
  /** Which way the change goes and how strong the evidence is: colour and style of the trend line. */
  tone: Tone;
  verdict: Verdict;
  units: string;
}

export interface Finding {
  code: VarCode;
  title: string;
  verdict: Verdict;
  verdictLabel: string;
  /** Why this variable is worth a look at a place like this. */
  reason: string;
  definition: string;
  headline: string;
  /** p-value sentence; null when the variable cannot be tested. */
  chance: string | null;
  facts: string[];
  cautions: string[];
  chart: ChartData | null;
  chartNote: string;
}

export interface TableRow {
  code: VarCode;
  name: string;
  perDecade: string;
  total: string;
  verdict: Verdict;
  verdictLabel: string;
  /** Significant alone, but not after the correction for testing many variables. */
  weaker: boolean;
  /** The record looks like a sudden jump (possible change of data source). */
  jump: boolean;
}

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string; muted?: boolean }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'meta'; rows: [string, string][] }
  | { kind: 'tally'; items: { value: number; label: string; verdict: Verdict }[] }
  | { kind: 'finding'; finding: Finding }
  | { kind: 'table'; head: [string, string, string, string]; rows: TableRow[]; notes: string[] }
  | { kind: 'link'; label: string; url: string; /** Shorter text to show for a very long URL (the link still opens `url`). */ display?: string };

export interface ReportDoc {
  /** Name of the app that made it. */
  app: string;
  title: string;
  subtitle: string;
  blocks: Block[];
  footer: string;
  fileName: string;
  /** For the on-screen result: the summary paragraph, the clearest changes and the leads. */
  summary: string;
  top: string[];
  terrain: TerrainType;
  leads: { code: VarCode; name: string; reason: string; verdict: Verdict; /** the finding carries a caution (e.g. a suspicious jump) */ caution: boolean }[];
  counts: { total: number; significant: number; strict: number; suggestive: number };
}

export function buildReport(input: ReportInput, t: Dict): ReportDoc {
  const { data, theme, period } = input;
  const R = t.sherlock.report;
  const climate = placeClimate(data);
  const terrain = classifyTerrain(climate);
  const leads = recommend(terrain, theme);
  const rows = scanPoint({ data, period });
  const units = (code: VarCode) => CATALOG[code].annualUnits;
  const change = (x: number, code: VarCode) => withUnits(fmtSigned(x), units(code));

  // ---- counts (plain test, and the stricter false-discovery check)
  const testable = rows.filter((r) => r.verdictRaw !== 'insufficient');
  const counts = {
    total: testable.length,
    significant: testable.filter((r) => r.verdictRaw === 'significant').length,
    strict: testable.filter((r) => r.verdict === 'significant').length,
    suggestive: testable.filter((r) => r.verdictRaw === 'suggestive').length,
  };
  const summary = R.summary({ ...counts, place: input.placeName });
  // clearest = holds under the stricter check and does not look like a data-source jump
  const clear = rows.filter((r) => r.verdict === 'significant' && !r.warnings.includes('possible-step')).slice(0, 3);
  const top = clear.map((r) => R.topLine(t.vars[r.code].name, change(r.perDecade, r.code), change(r.totalChange, r.code)));

  // ---- findings for the leads of the chosen theme
  const findings: Finding[] = leads.map((lead, i) => {
    const row = rows.find((r) => r.code === lead.code)!;
    const meta = CATALOG[lead.code];
    const m = buildModel(pointRecords(data, lead.code), meta, [row.from, row.to], 'annual', false);
    const tr = m.analysis.trend;
    const r = reportNumbers(m);
    const constant = tr.warnings.includes('constant');
    const testableHere = !constant && tr.verdict !== 'insufficient';
    const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
    const headline = constant
      ? t.verdict.constant
      : !testableHere
        ? R.untestable
        : t.verdict.headline({
            name: t.varSubject[lead.code] ?? t.vars[lead.code].name,
            dir: flat ? 'flat' : r.perDecade > 0 ? 'risen' : 'fallen',
            perDecade: change(r.perDecade, lead.code),
            since: m.period[0],
            total: change(r.total, lead.code),
            from: Math.round(tr.xStart),
            to: Math.round(tr.xEnd),
          });
    const sentences = testableHere ? plainSentences(m, meta.annualUnits, t) : [];
    const cautions = [
      ...sentences.filter((s) => s.warn).map((s) => s.text),
      ...tr.warnings.filter((w) => w !== 'methods-disagree' && w !== 'constant').map((w) => t.warnings[w]),
      ...(spansSourceChange(meta.homogeneousFrom, [row.from, row.to]) ? [t.solarStepActive] : []),
    ];
    const fit = m.chart.trend;
    return {
      code: lead.code,
      title: `${i + 1}. ${t.vars[lead.code].name}`,
      verdict: tr.verdict,
      verdictLabel: t.verdict.label[tr.verdict],
      reason: lead.reason,
      definition: t.vars[lead.code].definition,
      headline,
      chance: testableHere ? `${t.verdict.chance(tr.p, tr.verdict === 'significant')} (${fmtPEq(tr.p)})` : null,
      facts: sentences.filter((s) => !s.warn).map((s) => s.text),
      cautions,
      chart:
        m.annualRecords.length >= 3
          ? {
              years: m.annualRecords.map((a) => a.year),
              values: m.annualRecords.map((a) => a.value),
              trend: testableHere && fit.length >= 2 ? [fit[0][1] * m.factor, fit[fit.length - 1][1] * m.factor] : null,
              tone: m.chart.tone,
              verdict: tr.verdict,
              units: meta.annualUnits,
            }
          : null,
      chartNote: R.chartNote(row.from, row.to, meta.annualUnits),
    };
  });

  // ---- table of everything: plain verdict first, clean records before doubtful ones, then by p
  const rank: Record<Verdict, number> = { significant: 0, suggestive: 1, 'not-significant': 2, insufficient: 3 };
  const doubt = (r: (typeof rows)[number]) => (r.verdictRaw === 'significant' && r.verdict !== 'significant' ? 1 : 0) + (r.warnings.includes('possible-step') ? 2 : 0);
  const ordered = [...rows].sort((a, b) => rank[a.verdictRaw] - rank[b.verdictRaw] || doubt(a) - doubt(b) || (Number.isFinite(a.p) ? a.p : 2) - (Number.isFinite(b.p) ? b.p : 2));
  const table: TableRow[] = ordered.map((r) => {
    const ok = r.verdictRaw !== 'insufficient' && Number.isFinite(r.perDecade);
    return {
      code: r.code,
      name: t.vars[r.code].name,
      perDecade: ok ? change(r.perDecade, r.code) : t.common.unknown,
      total: ok ? change(r.totalChange, r.code) : t.common.unknown,
      verdict: r.verdictRaw,
      verdictLabel: t.verdict.label[r.verdictRaw],
      weaker: r.verdictRaw === 'significant' && r.verdict !== 'significant',
      jump: ok && r.warnings.includes('possible-step'),
    };
  });

  // ---- facts about the case
  const coords = fmtLatLon(data.lat, data.lon);
  const from = period ? period[0] : Math.min(...rows.map((r) => r.from));
  const to = period ? Math.min(period[1], data.end) : data.end;
  const meta: [string, string][] = [
    [R.meta.place, input.placeName === coords ? coords : `${input.placeName} (${coords})`],
    [R.meta.area, R.area(50, data.elevation !== null ? `${Math.round(data.elevation)} m` : t.common.unknown)],
    [R.meta.period, period ? R.periodFixed(from, to) : R.periodFull(from, to)],
    [R.meta.focus, t.themes[theme].label],
    [
      R.meta.kind,
      `${R.kind(t.terrain[terrain].label, t.terrain[terrain].blurb)} ${R.kindBasis(withLevelUnits(fmt(climate.meanT, 1), '°C'), withLevelUnits(fmt(climate.precip, 0), 'mm/yr'), withLevelUnits(fmt(climate.snow, 1), 'cm'))}`,
    ],
    [R.meta.data, R.data(R.provenance[input.provenance] ?? input.provenance, t.common.day(data.fetchedAt.slice(0, 10)))],
    [R.meta.made, t.common.day(localDay(input.now))],
  ];

  const blocks: Block[] = [
    { kind: 'meta', rows: meta },
    { kind: 'heading', text: R.shortTitle },
    {
      kind: 'tally',
      items: [
        { value: counts.significant, label: t.verdict.label.significant, verdict: 'significant' },
        { value: counts.suggestive, label: t.verdict.label.suggestive, verdict: 'suggestive' },
        { value: counts.total - counts.significant - counts.suggestive, label: t.verdict.label['not-significant'], verdict: 'not-significant' },
      ],
    },
    { kind: 'paragraph', text: summary },
    ...(top.length ? ([{ kind: 'paragraph', text: R.strongest }, { kind: 'bullets', items: top }] as Block[]) : ([{ kind: 'paragraph', text: R.nothingClear }] as Block[])),
    { kind: 'heading', text: R.focusTitle(t.themes[theme].label) },
    { kind: 'paragraph', text: R.focusIntro(t.terrain[terrain].label, t.themes[theme].label) },
    ...findings.map((finding): Block => ({ kind: 'finding', finding })),
    { kind: 'heading', text: R.readTitle },
    { kind: 'bullets', items: [...R.read] },
    { kind: 'heading', text: R.tableTitle },
    { kind: 'paragraph', text: R.tableIntro, muted: true },
    { kind: 'table', head: [R.col.variable, R.col.perDecade, R.col.total, R.col.verdict], rows: table, notes: [...(table.some((r) => r.weaker) ? [R.weakerNote] : []), ...(table.some((r) => r.jump) ? [R.jumpNote] : []), R.verdictKey] },
    { kind: 'heading', text: R.sourcesTitle },
    { kind: 'link', label: R.reopen, url: input.appUrl },
    { kind: 'paragraph', text: t.footer.power, muted: true },
    { kind: 'link', label: R.request, url: data.url, display: data.url.replace(/parameters=[^&]*/, `parameters=${R.allVariables(rows.length)}`) },
  ];

  return {
    app: t.app.name,
    title: R.title,
    subtitle: R.subtitle(input.placeName),
    blocks,
    footer: R.footer,
    fileName: `sherlock-report-${slug(input.placeName) || 'place'}-${theme}.pdf`,
    summary,
    top,
    terrain,
    leads: findings.map((f, i) => ({ code: f.code, name: t.vars[f.code].name, reason: leads[i].reason, verdict: f.verdict, caution: f.cautions.length > 0 })),
    counts,
  };
}
