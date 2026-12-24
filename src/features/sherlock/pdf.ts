/**
 * Draws a ReportDoc as a real, text-searchable A4 PDF with jsPDF (loaded on
 * demand) and embedded Inter, so every character of the dictionary (°, ≈, −,
 * non-Latin place names) prints as on screen. Charts are vector lines. Same
 * rules as the app: black, grey and white; colour only for the direction of a
 * change, line style for the strength of the evidence.
 */
import type { jsPDF as JsPdf } from 'jspdf';
import { VERDICT_DASH } from '../../components/VerdictLabel';
import type { Tone } from '../../lib/palette';
import type { Verdict } from '../../stats/analyze';
import type { Block, ChartData, Finding, ReportDoc, TableRow } from './report';

export interface PdfFonts {
  /** Base64 TTF files (Inter Regular / SemiBold). */
  regular: string;
  bold: string;
}

export interface PdfLabels {
  why: string;
  what: string;
  caution: string;
  weaker: string;
  jump: string;
  page: (i: number, n: number) => string;
}

type RGB = [number, number, number];
const INK: RGB = [10, 10, 10];
const INK2: RGB = [69, 69, 69];
const INK3: RGB = [104, 104, 104];
const LINE: RGB = [222, 222, 222];
const WARN: RGB = [138, 90, 0];
/** The --tone-* colours of the light theme (index.css). */
const TONE: Record<Tone, RGB> = {
  warm: [178, 24, 43],
  cool: [33, 102, 172],
  wet: [1, 102, 94],
  dry: [140, 81, 10],
  more: [84, 39, 136],
  less: [179, 88, 6],
  flat: INK2,
};

const W = 595.28;
const H = 841.89;
const M = 48;
const TOP = 56;
const BOTTOM = 58;
const CW = W - 2 * M;

interface Run {
  text: string;
  bold?: boolean;
}

export async function renderPdf(report: ReportDoc, fonts: PdfFonts, labels: PdfLabels): Promise<{ bytes: ArrayBuffer; pages: number }> {
  const { jsPDF } = await import('jspdf');
  const doc: JsPdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  doc.addFileToVFS('Inter-Regular.ttf', fonts.regular);
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
  doc.addFileToVFS('Inter-SemiBold.ttf', fonts.bold);
  doc.addFont('Inter-SemiBold.ttf', 'Inter', 'bold');
  doc.setProperties({ title: `${report.title} — ${report.subtitle}`, subject: report.summary, author: report.app, creator: report.app });
  doc.setLanguage('en-US');

  let y = TOP;
  const font = (size: number, bold = false, color: RGB = INK) => {
    doc.setFont('Inter', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const room = () => H - BOTTOM - y;
  const ensure = (h: number) => {
    if (h > room()) {
      doc.addPage();
      y = TOP;
    }
  };

  /** Greedy word wrap of mixed regular/bold runs; returns lines of positioned words. */
  const wrap = (runs: Run[], size: number, width: number) => {
    const lines: { text: string; bold: boolean; x: number }[][] = [[]];
    let x = 0;
    doc.setFontSize(size);
    for (const run of runs) {
      doc.setFont('Inter', run.bold ? 'bold' : 'normal');
      const space = doc.getTextWidth(' ');
      for (const word of run.text.split(' ').filter(Boolean)) {
        const w = doc.getTextWidth(word);
        if (x > 0 && x + w > width) {
          lines.push([]);
          x = 0;
        }
        lines[lines.length - 1].push({ text: word, bold: !!run.bold, x });
        x += w + space;
      }
    }
    return lines.filter((l) => l.length);
  };

  /** Paragraph of runs at the cursor; breaks pages between lines. */
  const para = (runs: Run[] | string, o: { size?: number; color?: RGB; bold?: boolean; x?: number; width?: number; lead?: number; after?: number } = {}) => {
    const size = o.size ?? 10.5;
    const x0 = o.x ?? M;
    const lineH = size * (o.lead ?? 1.5);
    const list = typeof runs === 'string' ? [{ text: runs, bold: o.bold }] : runs;
    for (const line of wrap(list, size, o.width ?? CW - (x0 - M))) {
      ensure(lineH);
      y += lineH;
      for (const word of line) {
        font(size, word.bold, o.color ?? INK);
        doc.text(word.text, x0 + word.x, y - lineH * 0.28);
      }
    }
    y += o.after ?? 6;
  };
  const heightOf = (runs: Run[] | string, size: number, width: number, lead = 1.5, after = 6) => wrap(typeof runs === 'string' ? [{ text: runs }] : runs, size, width).length * size * lead + after;

  const bullets = (items: string[], size = 10.5, color: RGB = INK) => {
    for (const item of items) {
      // a bullet is never split between two pages
      ensure(heightOf(item, size, CW - 15, 1.5, 3));
      font(size, false, INK3);
      doc.text('•', M + 3, y + size * 1.5 * 0.72);
      para(item, { size, color, x: M + 15, after: 3 });
    }
    y += 4;
  };

  const hairline = (at: number) => {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.6);
    doc.line(M, at, M + CW, at);
  };

  /** A line in the style of its verdict: solid, dashed or dotted. */
  const styled = (verdict: Verdict, width: number, color: RGB, x0: number, y0: number, x1: number, y1: number) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(width);
    doc.setLineCap('round');
    const dash = VERDICT_DASH[verdict];
    // the screen pattern is made for 2.5 px lines
    doc.setLineDashPattern(dash ? dash.map((d) => (d * width) / 2.5) : [], 0);
    doc.line(x0, y0, x1, y1);
    doc.setLineDashPattern([], 0);
    doc.setLineCap('butt');
  };
  const sample = (verdict: Verdict, x: number, mid: number) => {
    if (verdict !== 'insufficient') styled(verdict, 1.8, INK, x + 1, mid, x + 17, mid);
  };

  const heading = (text: string) => {
    ensure(64);
    y += 14;
    hairline(y);
    font(15, true);
    doc.text(text, M, y + 22);
    y += 34;
  };

  const metaBlock = (rows: [string, string][]) => {
    const lx = 96;
    for (const [k, v] of rows) {
      const h = heightOf(v, 10, CW - lx, 1.45, 5);
      ensure(h);
      font(10, false, INK3);
      doc.text(k, M, y + 10 * 1.45 * 0.72);
      para(v, { size: 10, x: M + lx, lead: 1.45, after: 5 });
    }
    y += 4;
  };

  /** Three counters: how many variables got each verdict. */
  const tally = (items: { value: number; label: string; verdict: Verdict }[]) => {
    const w = CW / items.length;
    ensure(56);
    items.forEach((it, i) => {
      const x = M + i * w;
      font(27, true);
      doc.text(String(it.value), x, y + 24);
      sample(it.verdict, x, y + 38);
      font(9.5, false, INK2);
      doc.text(it.label, x + 24, y + 41.4);
    });
    y += 56;
  };

  const link = (label: string, url: string, display = url) => {
    ensure(46);
    para(label, { size: 10, color: INK2, after: 1 });
    font(9, false, INK);
    // URLs have no spaces: break them by measured width
    const lines: string[] = [];
    let cur = '';
    for (const ch of display) {
      if (doc.getTextWidth(cur + ch) > CW) {
        lines.push(cur);
        cur = '';
      }
      cur += ch;
    }
    if (cur) lines.push(cur);
    for (const l of lines.slice(0, 6)) {
      ensure(13);
      y += 13;
      doc.textWithLink(l, M, y - 3.5, { url });
      doc.setDrawColor(...INK3);
      doc.setLineWidth(0.4);
      doc.line(M, y - 1.8, M + doc.getTextWidth(l), y - 1.8);
    }
    y += 8;
  };

  const chart = (c: ChartData, note: string) => {
    const h = 84;
    const x0 = M + 44;
    const x1 = M + CW - 6;
    const top = y + 6;
    const bot = top + h;
    const ys = [...c.values, ...(c.trend ?? [])];
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
    lo -= pad;
    hi += pad;
    const first = c.years[0];
    const last = c.years[c.years.length - 1];
    const px = (yr: number) => x0 + ((yr - first) / (last - first || 1)) * (x1 - x0);
    const py = (v: number) => bot - ((v - lo) / (hi - lo)) * h;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.6);
    doc.line(x0, top, x1, top);
    doc.line(x0, bot, x1, bot);
    const dec = hi - lo >= 20 ? 0 : hi - lo >= 2 ? 1 : hi - lo >= 0.2 ? 2 : 3;
    font(7.6, false, INK3);
    doc.text(hi.toFixed(dec).replace('-', '−'), x0 - 5, top + 3, { align: 'right' });
    doc.text(lo.toFixed(dec).replace('-', '−'), x0 - 5, bot + 1, { align: 'right' });
    doc.text(String(first), x0, bot + 10);
    doc.text(String(last), x1, bot + 10, { align: 'right' });
    doc.setDrawColor(...INK3);
    doc.setLineWidth(0.8);
    doc.setLineJoin('round');
    for (let i = 1; i < c.years.length; i++) doc.line(px(c.years[i - 1]), py(c.values[i - 1]), px(c.years[i]), py(c.values[i]));
    doc.setFillColor(...INK3);
    c.years.forEach((yr, i) => doc.circle(px(yr), py(c.values[i]), 1.1, 'F'));
    if (c.trend) styled(c.verdict, 1.9, TONE[c.tone], px(first), py(c.trend[0]), px(last), py(c.trend[1]));
    font(7.6, false, INK3);
    doc.text(note, (x0 + x1) / 2, bot + 10, { align: 'center' });
    y = bot + 20;
  };

  const findingHeight = (f: Finding) =>
    34 +
    heightOf([{ text: `${labels.why}: `, bold: true }, { text: f.reason }], 9.8, CW, 1.45, 2) +
    heightOf([{ text: `${labels.what}: `, bold: true }, { text: f.definition }], 9.8, CW, 1.45, 8) +
    heightOf(f.headline, 11.5, CW, 1.4, 4) +
    (f.chance ? heightOf(f.chance, 10.2, CW, 1.45, 4) : 0) +
    (f.chart ? 110 : 0);

  const finding = (f: Finding) => {
    // keep title, headline and chart on one page
    ensure(Math.min(findingHeight(f), H - TOP - BOTTOM));
    hairline(y + 4);
    y += 12;
    // the verdict: its line and its word
    font(10, false);
    doc.text(f.verdictLabel, M + CW, y + 12.2, { align: 'right' });
    sample(f.verdict, M + CW - doc.getTextWidth(f.verdictLabel) - 24, y + 8.8);
    font(12.5, true);
    doc.text(f.title, M, y + 12.5);
    y += 22;
    para([{ text: `${labels.why}: `, bold: true }, { text: f.reason }], { size: 9.8, color: INK2, lead: 1.45, after: 2 });
    para([{ text: `${labels.what}: `, bold: true }, { text: f.definition }], { size: 9.8, color: INK2, lead: 1.45, after: 8 });
    para(f.headline, { size: 11.5, bold: true, lead: 1.4, after: 4 });
    if (f.chance) para(f.chance, { size: 10.2, color: INK2, lead: 1.45, after: 4 });
    if (f.chart) chart(f.chart, f.chartNote);
    if (f.facts.length) bullets(f.facts, 9.8, INK2);
    for (const c of f.cautions) {
      ensure(heightOf([{ text: `${labels.caution}: `, bold: true }, { text: c }], 9.8, CW - 18, 1.45, 8));
      doc.setDrawColor(...WARN);
      doc.setLineWidth(0.9);
      doc.setLineJoin('round');
      doc.triangle(M + 5.5, y + 3.2, M + 0.8, y + 11.6, M + 10.2, y + 11.6, 'S');
      doc.line(M + 5.5, y + 6, M + 5.5, y + 8.6);
      doc.line(M + 5.5, y + 9.9, M + 5.5, y + 10.2);
      para([{ text: `${labels.caution}: `, bold: true }, { text: c }], { size: 9.8, color: INK2, x: M + 18, lead: 1.45, after: 8 });
    }
    y += 4;
  };

  const table = (head: string[], rows: TableRow[], notes: string[]) => {
    const cols = [M, M + 186, M + 292, M + 380];
    const rowH = 17.5;
    const header = () => {
      ensure(rowH * 3);
      font(9, false, INK3);
      head.forEach((hText, i) => doc.text(hText, cols[i], y + 11));
      y += rowH;
      doc.setDrawColor(...INK3);
      doc.setLineWidth(0.7);
      doc.line(M, y - 2, M + CW, y - 2);
    };
    header();
    for (const r of rows) {
      if (rowH > room()) {
        doc.addPage();
        y = TOP;
        header();
      }
      font(9.6, r.verdict === 'significant' && !r.weaker && !r.jump);
      doc.text(r.name, cols[0], y + 11.5);
      font(9.6, false, INK2);
      doc.text(r.perDecade, cols[1], y + 11.5);
      doc.text(r.total, cols[2], y + 11.5);
      sample(r.verdict, cols[3], y + 8.3);
      font(9.6, false, INK);
      doc.text(`${r.verdictLabel}${r.weaker ? ` ${labels.weaker}` : ''}${r.jump ? ` ${labels.jump}` : ''}`, cols[3] + 23, y + 11.5);
      y += rowH;
      hairline(y - 2);
    }
    y += 6;
    for (const n of notes) para(n, { size: 8.6, color: INK3, lead: 1.45, after: 4 });
  };

  // ---- title
  font(10, false, INK3);
  doc.text(report.app, M, y);
  y += 14;
  font(28, true);
  doc.text(report.title, M, y + 24);
  y += 36;
  para(report.subtitle, { size: 14, color: INK2, lead: 1.35, after: 12 });
  hairline(y);
  y += 12;

  const draw: { [K in Block['kind']]: (b: Extract<Block, { kind: K }>) => void } = {
    heading: (b) => heading(b.text),
    paragraph: (b) => para(b.text, b.muted ? { size: 9.5, color: INK3, lead: 1.45 } : {}),
    bullets: (b) => bullets(b.items),
    meta: (b) => metaBlock(b.rows),
    tally: (b) => tally(b.items),
    finding: (b) => finding(b.finding),
    table: (b) => table(b.head, b.rows, b.notes),
    link: (b) => link(b.label, b.url, b.display),
  };
  const page = H - TOP - BOTTOM;
  report.blocks.forEach((b, i) => {
    // a heading stays with what it introduces: its first finding, the whole table, or the closing sections
    if (b.kind === 'heading') {
      const next = report.blocks.slice(i + 1, i + 4);
      const intro = next[0]?.kind === 'paragraph' ? heightOf(next[0].text, 10.5, CW) : 0;
      const f = next.find((n) => n.kind === 'finding');
      const tb = next.find((n) => n.kind === 'table');
      let need = 64;
      if (f?.kind === 'finding') need = 52 + intro + findingHeight(f.finding);
      else if (tb?.kind === 'table') need = 52 + intro + (tb.rows.length + 1) * 17.5 + tb.notes.reduce((sum, n) => sum + heightOf(n, 8.6, CW, 1.45, 4), 8);
      else if (next.some((n) => n.kind === 'link')) need = 190;
      ensure(Math.min(need, page));
    }
    (draw[b.kind] as (x: Block) => void)(b);
  });

  // ---- footers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    hairline(H - 40);
    font(7.6, false, INK3);
    doc.text(report.footer, M, H - 28);
    doc.text(labels.page(i, pages), M + CW, H - 28, { align: 'right' });
  }
  return { bytes: doc.output('arraybuffer'), pages };
}
