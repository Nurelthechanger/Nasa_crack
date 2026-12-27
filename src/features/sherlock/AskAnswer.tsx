import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadNetwork, type Topic } from '../../ai/model';
import { buildGazetteer, nameIn } from '../../ai/places';
import { SURE, understand, type Understood } from '../../ai/understand';
import { Icon } from '../../components/Icon';
import { loadCities } from '../../content/cities';
import { useT } from '../../content/i18n';
import { ASK } from '../../content/i18n/ask';
import { defaultStartYear, type VarCode } from '../../data/catalog';
import { END_YEAR, usePlaceData, usePointEntry } from '../../state/store';
import type { PlaceRef } from '../../state/url';
import type { ScanRow } from '../../workers/analysisCore';
import { analysisWorker } from '../../workers/client';
import { useModel } from '../analysis/AnalysisPanel';
import { Glance } from '../analysis/StepsCard';
import { PlaceSearch } from '../explore/PlacePicker';
import { placeLabel } from '../explore/ExploreView';
import { amount, answerTo, clearChanges } from './answer';

interface Ways {
  /** Show a variable on the page behind this window. */
  onOpen: (place: PlaceRef, code: VarCode, period: [number, number] | null) => void;
  onReport: (place: PlaceRef, code: VarCode) => void;
  onAsk: (question: string) => void;
}

/** Reads the question in the browser, then answers it from the data. */
export function AskAnswer({ question, here, ...ways }: Ways & { question: string; here: PlaceRef }) {
  const t = useT().ask;
  const [u, setU] = useState<Understood | 'failed' | null>(null);
  useEffect(() => {
    let gone = false;
    // without the list of towns the quick picks still have names
    Promise.all([loadNetwork(), loadCities().catch(() => [])])
      .then(([net, towns]) => !gone && setU(understand(question, net, buildGazetteer(towns), END_YEAR) ?? 'failed'))
      .catch(() => !gone && setU('failed'));
    return () => {
      gone = true;
    };
  }, [question]);
  if (!u) return <p className="text-ink-2">{t.thinking}</p>;
  if (u === 'failed')
    return (
      <p role="alert" className="flex max-w-[65ch] gap-2.5 text-ink-2">
        <Icon name="warning" className="mt-0.5 shrink-0 text-warn" /> {t.failed}
      </p>
    );
  return (
    <div lang={u.lang} data-testid="ask-answer">
      <Case u={u} here={here} {...ways} />
    </div>
  );
}

const headline = 'display text-[28px] leading-[1.2] sm:text-[34px]';

function Case({ u, here, onOpen, onReport, onAsk }: Ways & { u: Understood; here: PlaceRef }) {
  const T = ASK[u.lang];
  const [picked, setPicked] = useState<Topic | null>(null);
  const [moved, setMoved] = useState<PlaceRef | null>(null);
  const [moving, setMoving] = useState(false);
  const spot = u.place && 'spot' in u.place ? u.place.spot : null;
  const unknown = u.place && 'unknown' in u.place ? u.place.unknown : null;
  const place = useMemo<PlaceRef>(() => moved ?? (spot ? { lat: spot.lat, lon: spot.lon, name: spot.name } : here), [moved, spot, here]);
  const label = spot && !moved ? nameIn(u.lang, spot) : { name: placeLabel(place), area: '' };
  const nameOf = (topic: Topic) => (topic === 'ALL' || topic === 'NONE' ? T.everything : T.vars[topic].name);

  const topic = picked ?? (u.sure >= SURE || u.topic === 'NONE' ? u.topic : null);
  const choices = [u.topic, ...u.others].filter((x) => x !== 'NONE' && x !== topic).slice(0, 3);
  const choice = (x: Topic) => (
    <button key={x} type="button" className="choice" onClick={() => setPicked(x)}>
      {nameOf(x)}
    </button>
  );
  if (topic === null)
    return (
      <>
        <p className={headline}>{T.which}</p>
        <p className="mt-4 flex flex-wrap gap-2">{choices.map(choice)}</p>
      </>
    );
  if (topic === 'NONE')
    return (
      <>
        <p className={headline}>{T.none}</p>
        <p className="mb-3 mt-3 max-w-[65ch] text-ink-2">{T.noneHelp}</p>
        <p className="flex flex-wrap gap-2">
          {T.examples.map((q) => (
            <button key={q} type="button" className="choice" onClick={() => onAsk(q)}>
              {q}
            </button>
          ))}
        </p>
      </>
    );
  if (unknown && !moved)
    return (
      <>
        <p className={`${headline} mb-4`}>{T.unknown(unknown)}</p>
        <PlaceSearch onPick={setMoved} />
      </>
    );

  const start = u.period && (u.period[0] || (topic === 'ALL' ? 1981 : defaultStartYear(topic)));
  const before = [
    u.kind === 'forecast' && T.forecast,
    u.kind === 'cause' && T.cause,
    spot?.country && !moved && T.country(label.name),
    !spot && !moved && T.hereNow(label.name),
    u.season && T.season,
  ].filter((x) => typeof x === 'string');
  const typed = (of: (w: Understood['words'][number]) => boolean) => {
    const words = u.words.filter(of).map((w) => w.text);
    return words.length ? `, ${T.from(words.join(' '))}` : '';
  };
  const asked = u.period && start ? { from: start, to: u.period[1] } : null;
  const shared = { u, exact: !u.season && !(spot?.country && !moved), place, name: label.name, from: asked?.from, to: asked?.to, onOpen, onReport };
  const row = (title: string, children: ReactNode) => (
    <div className="grid gap-x-4 sm:grid-cols-[8rem_1fr]">
      <dt className="text-ink-3">{title}</dt>
      <dd>{children}</dd>
    </div>
  );
  return (
    <>
      {before.length > 0 && <p className="mb-4 max-w-[65ch] text-ink-2">{before.join(' ')}</p>}
      {topic === 'ALL' ? <Everything {...shared} /> : <OneVariable key={topic} {...shared} code={topic} />}

      <section className="mt-8 border-t border-line pt-5 text-[15px]" data-testid="ask-understood">
        <h3 className="mb-2 font-semibold">{T.understood}</h3>
        <dl className="space-y-1">
          {row(
            T.topic,
            <>
              {nameOf(topic)}
              {!picked && <span className="text-ink-3">{`${typed((w) => w.weight >= 0.35 && !w.place)} (${T.sure(Math.min(99, Math.round(u.sure * 100)))})`}</span>}
            </>,
          )}
          {row(
            T.place,
            <>
              {[label.name, label.area].filter(Boolean).join(', ')}
              {!moved && <span className="text-ink-3">{typed((w) => w.place)}</span>}{' '}
              <button type="button" className="link ml-2" aria-expanded={moving} onClick={() => setMoving(!moving)}>
                {T.otherPlace}
              </button>
            </>,
          )}
          {row(T.years, asked ? `${Math.max(asked.from, 1981)}–${asked.to}` : T.fullRecord)}
        </dl>
        {moving && (
          <div className="mt-3">
            <PlaceSearch
              onPick={(p) => {
                setMoved(p);
                setMoving(false);
              }}
            />
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-ink-2">{T.notThis}</span>
          {choices.map(choice)}
        </div>
        <p className="mt-5 max-w-[75ch] text-[14px] text-ink-3">{T.how}</p>
      </section>
    </>
  );
}

interface ResultProps extends Pick<Ways, 'onOpen' | 'onReport'> {
  u: Understood;
  exact: boolean;
  place: PlaceRef;
  name: string;
  from?: number;
  to?: number;
}

function usePeriod(from?: number, to?: number) {
  return useMemo<[number, number] | null>(() => (from && to ? [from, to] : null), [from, to]);
}

function Waiting({ u, name, failed }: { u: Understood; name: string; failed: boolean }) {
  const T = ASK[u.lang];
  if (failed)
    return (
      <p role="alert" className="flex max-w-[65ch] gap-2.5 text-ink-2">
        <Icon name="warning" className="mt-0.5 shrink-0 text-warn" /> {T.failed(name)}
      </p>
    );
  return (
    <div aria-busy="true">
      <p className="mb-3 text-ink-2">{T.loading(name)}</p>
      <div className="skeleton h-48" />
    </div>
  );
}

function Buttons({ u, place, code, period, onOpen, onReport }: Omit<ResultProps, 'name' | 'exact'> & { code: VarCode; period: [number, number] | null }) {
  const T = ASK[u.lang];
  return (
    <p className="mt-5 flex flex-wrap gap-2">
      <button type="button" className="btn-primary" onClick={() => onOpen(place, code, period)} data-testid="ask-open">
        {T.open}
      </button>
      <button type="button" className="btn" onClick={() => onReport(place, code)}>
        <Icon name="report" size={18} />
        {T.report}
      </button>
    </p>
  );
}

function OneVariable({ code, ...p }: ResultProps & { code: VarCode }) {
  const { u, place, name } = p;
  const T = ASK[u.lang];
  const period = usePeriod(p.from, p.to);
  const entry = usePointEntry(place);
  usePlaceData(place);
  const m = useModel(entry?.loaded, code, period, 'annual', false);
  if (!m) return <Waiting u={u} name={name} failed={entry?.status === 'error'} />;
  const a = answerTo({ ...u, exact: p.exact }, m, code, T);
  const [first, last] = [m.annualRecords[0]?.year, m.annualRecords.at(-1)?.year];
  return (
    <div>
      <p className="mb-1 text-[15px] text-ink-3">
        {name}
        {first && last ? `, ${first}–${last}` : ''}
      </p>
      <p className={headline} data-testid="ask-headline" data-settled={a.settled}>
        {a.headline}
      </p>
      {a.settled !== 'constant' && a.settled !== 'insufficient' && <Glance m={m} code={code} label={T.bars.label(T.vars[code].name)} words={{ note: T.bars.note, year: (y, dev) => T.bars.year(y, (dev < 0 ? '−' : '+') + amount(dev, code, T)) }} />}
      <p className="mt-3 max-w-[70ch] leading-relaxed text-ink-2">{[...a.details, p.from && first && p.from < first && T.recordStart(first)].filter(Boolean).join(' ')}</p>
      <Buttons {...p} code={code} period={period} />
    </div>
  );
}

/** "What has changed?": all 19 variables at once. */
function Everything(p: ResultProps) {
  const { u, place, name } = p;
  const T = ASK[u.lang];
  const period = usePeriod(p.from, p.to);
  const entry = usePointEntry(place);
  usePlaceData(place);
  const data = entry?.loaded?.data;
  const [done, setDone] = useState<{ rows: ScanRow[]; of: unknown } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!data) return;
    let gone = false;
    analysisWorker()
      .scan({ data, period })
      .then((rows) => !gone && setDone({ rows, of: data }))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [data, period]);
  if (!data || done?.of !== data) return <Waiting u={u} name={name} failed={failed || entry?.status === 'error'} />;
  const all = clearChanges(done.rows, T);
  return (
    <div>
      <p className="mb-1 text-[15px] text-ink-3">
        {name}, {period ? `${Math.max(1981, period[0])}–${period[1]}` : `1981–${data.end}`}
      </p>
      <p className={headline} data-testid="ask-headline" data-settled="many">
        {all.headline}
      </p>
      {all.clear.length > 0 && (
        <>
          <p className="mb-2 mt-4 font-semibold">{T.manyFirst}</p>
          <ul className="divide-y divide-line border-y border-line">
            {all.clear.slice(0, 5).map((x) => (
              <li key={x.code} className="flex items-center justify-between gap-4 py-2.5">
                <span>{x.sentence}</span>
                <button type="button" className="link shrink-0 text-[15px]" onClick={() => p.onOpen(place, x.code, period)}>
                  {T.see}
                  <span className="sr-only">: {T.vars[x.code].name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 max-w-[70ch] leading-relaxed text-ink-2">{all.clear.length > 0 ? T.manyNote(all.tested) : T.notTheSame}</p>
      <Buttons {...p} code={all.clear[0]?.code ?? 'T2M'} period={period} />
    </div>
  );
}
