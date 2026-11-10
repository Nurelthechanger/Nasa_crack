import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { VERDICT_GLYPH } from '../../components/Stamp';
import { fmtLatLon, fmtPEq, fmtSigned, withUnits } from '../../lib/format';
import { reportNumbers, type ModelResult } from './model';

const VERDICT_COLOR = {
  significant: 'text-stamp-sig',
  suggestive: 'text-stamp-sug',
  'not-significant': 'text-stamp-ns',
  insufficient: 'text-ink-3',
} as const;

function Tile({ q, a, sub, testId, action }: { q: string; a: React.ReactNode; sub?: React.ReactNode; testId?: string; action?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface-2 px-3 py-2.5" data-testid={testId}>
      <dt className="text-[12px] leading-tight text-ink-3">{q}</dt>
      <dd className="mt-1 text-[16px] font-semibold leading-snug text-ink-1">{a}</dd>
      {sub && <dd className="mt-0.5 text-[12px] leading-snug text-ink-3">{sub}</dd>}
      {action && <dd className="mt-1 text-[12px]">{action}</dd>}
    </div>
  );
}

/**
 * The challenge's four questions — what is changing, where, by how much, is it
 * significant — answered in one row for the current place and variable.
 */
export function AnswerCard({ m, code, placeName, place, onChangeVar }: { m: ModelResult; code: VarCode; placeName: string; place: { lat: number; lon: number }; onChangeVar?: () => void }) {
  const t = useT();
  const meta = CATALOG[code];
  const tr = m.analysis.trend;
  const r = reportNumbers(m);
  const testable = tr.verdict !== 'insufficient' && !tr.warnings.includes('constant');
  const per = (x: number) => withUnits(fmtSigned(x), meta.annualUnits);
  const flat = Number(Math.abs(r.perDecade).toPrecision(2)) === 0;
  const km = meta.source === 'srb-ceres' ? 110 : 50;
  return (
    <section className="panel p-3 sm:p-4" aria-labelledby="answer-heading" data-tour="answer">
      <h3 id="answer-heading" className="eyebrow mb-2">
        {t.answer.title}
      </h3>
      <dl className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Tile
          q={t.answer.what}
          a={t.vars[code].name}
          sub={t.sources[meta.source].label}
          action={
            onChangeVar && (
              <button type="button" onClick={onChangeVar} className="text-accent hover:underline">
                {t.answer.changeVar}
              </button>
            )
          }
        />
        <Tile q={t.answer.where} a={<span className="line-clamp-2 break-words">{placeName}</span>} sub={t.answer.whereSub(fmtLatLon(place.lat, place.lon), km)} />
        <Tile
          q={t.answer.howMuch}
          testId="answer-how-much"
          a={
            testable ? (
              flat ? (
                t.answer.flat
              ) : (
                <>
                  {per(r.perDecade)} <span className="text-[13px] font-normal text-ink-2">{t.common.perDecade}</span>
                </>
              )
            ) : (
              t.common.unknown
            )
          }
          sub={testable ? t.answer.total(per(r.total), Math.round(tr.xStart), Math.round(tr.xEnd)) : undefined}
        />
        <Tile
          q={t.answer.significant}
          testId="answer-significant"
          a={
            <span className={VERDICT_COLOR[tr.verdict]}>
              <span aria-hidden="true" className="mr-1.5">
                {VERDICT_GLYPH[tr.verdict]}
              </span>
              {t.answer.sig[tr.verdict]}
            </span>
          }
          sub={testable ? t.answer.sigSub(fmtPEq(tr.p), tr.agreement === 'agree') : undefined}
        />
      </dl>
    </section>
  );
}
